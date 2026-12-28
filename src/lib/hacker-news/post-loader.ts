import { isRootItemType, resolveRootItemId } from "~/lib/item";
import type { Post } from "~/lib/post";
import { getHackerWebPost, getHnpwaPost } from "./aggregated";
import { RequestBudget, SubrequestBudgetError } from "./budget";
import { toOfficialPost, type OfficialItem } from "./codec";
import { readablePost } from "./discussion";
import { getOfficialItem, getOfficialPost, getOfficialPostSummary } from "./official";

const SHORTCUT_MS = 500;
const BULK_HEAD_START_MS = 250;
// In local replays a 103-reply race spent 122 extra reads to save only 7%.
// Reserve larger walks for actual bulk failures.
const MAX_RACED_REPLIES = 80;
const LARGE_THREAD_RETRY_MS = 24_000;
const MAX_REALTIME_READS = 500;
const MAX_MISSING_ROOTS = 4;
const ROOT_REPAIR_MS = 150;
const SNAPSHOT_GRACE_MS = 500;
const BACKGROUND_GRACE_MS = 2_000;

interface Selection {
  provider: "official" | "hackerwebapp" | "hnpwa" | "firebase-websocket";
  post: Post;
  snapshot?: Post;
}

// Firebase can list new top-level IDs before its count changes. Check a
// single batch of missing IDs without walking the entire discussion.
async function fillMissingRoots(root: OfficialItem, selected: Selection, budget: RequestBudget) {
  const { post, snapshot } = selected;
  if (!snapshot || !root.kids) return post;
  if (snapshot.comments.length === root.kids.length) return post;
  const comments = new Map(snapshot.comments.map((item) => [item.id, item]));
  const missing = root.kids.filter((id) => !comments.has(id));
  if (!missing.length || missing.length > MAX_MISSING_ROOTS || !budget.canTake(missing.length))
    return post;

  const signal = AbortSignal.timeout(ROOT_REPAIR_MS);
  const items = await Promise.all(
    missing.map((id) => getOfficialItem(id, budget, signal).catch(() => null)),
  );
  const additions = new Map<number, OfficialItem>();
  for (const item of items) {
    if (item?.type === "comment" && item.parent === root.id && !item.dead && !item.deleted)
      additions.set(item.id, item);
  }
  if (!additions.size) return post;
  const extra = toOfficialPost(root, additions, Math.floor(Date.now() / 1000));
  for (const item of extra?.comments ?? []) comments.set(item.id, item);
  const combined = readablePost({
    ...post,
    comments: root.kids.flatMap((id) => comments.get(id) ?? []),
  });
  if (!combined || combined.post.comments_count <= post.comments_count) return post;
  // The snapshot does not include the new replies' children. Refresh it soon.
  return { ...combined.post, commentsLagging: true };
}

// Only a verified result can win immediately. Allow a short window for a
// better snapshot when the first usable tree trails the official count.
async function bestSnapshot(
  a: Promise<Selection | null>,
  b: Promise<Selection | null>,
  graceMs: number,
) {
  const first = await Promise.race([a, b]);
  if (!first) {
    const [left, right] = await Promise.all([a, b]);
    return left ?? right;
  }
  if (!first.post.commentsLagging) return first;

  const deadline = Promise.withResolvers<null>();
  const timer = setTimeout(() => deadline.resolve(null), graceMs);
  try {
    const both = await Promise.race([Promise.all([a, b]), deadline.promise]);
    const other = both?.find((item) => item !== first);
    if (
      other &&
      (!other.post.commentsLagging || other.post.comments_count > first.post.comments_count)
    )
      return other;
    return first;
  } finally {
    clearTimeout(timer);
  }
}

async function selectDiscussion(
  bulk: Promise<Selection | null>,
  walk: () => Promise<Selection>,
  delayMs: number,
) {
  const delay = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => delay.resolve(undefined), delayMs);
  const first = await Promise.race([bulk, delay.promise]).finally(() => clearTimeout(timer));
  if (first !== undefined) return first ?? walk();

  // A slow bulk response can still win. Neither a failed walk nor an
  // unverified tree should discard the other provider's valid response.
  return Promise.any([
    bulk.then((result) => {
      if (!result) throw new Error("Unverified discussion");
      return result;
    }),
    walk(),
  ]);
}

export async function fetchPostTarget(
  postId: number,
  budget = new RequestBudget(),
  mode: "initial" | "verified" = "verified",
) {
  const start = performance.now();
  const controller = new AbortController();
  const { signal } = controller;
  // Share this request with the verified fallback if HNPWA misses its head start.
  // Always reserve a request for Firebase, including on a reduced budget.
  const hnpwa = budget.canTake(2)
    ? getHnpwaPost(postId, budget, signal)
        .then((candidate) => {
          if (signal.aborted || candidate?.id !== postId) return null;
          const tree = readablePost(candidate);
          return tree ? { candidate, tree } : null;
        })
        .catch(() => null)
    : Promise.resolve(null);
  if (mode === "initial") {
    const deadline = Promise.withResolvers<null>();
    const timer = setTimeout(() => deadline.resolve(null), SHORTCUT_MS);
    const first = await Promise.race([hnpwa, deadline.promise]).finally(() => clearTimeout(timer));
    if (
      first?.tree.post.comments_count &&
      first.candidate.title.trim() &&
      first.candidate.user.trim()
    ) {
      console.info(
        JSON.stringify({
          event: "hn.post_selection",
          postId,
          provider: "hnpwa-shortcut",
          durationMs: performance.now() - start,
          ...budget.snapshot(),
        }),
      );
      return { kind: "post", post: first.tree.post, needsVerification: true } as const;
    }
  }

  const rootRequest = getOfficialItem(postId, budget);
  const hackerWeb = budget.canTake(1)
    ? getHackerWebPost(postId, budget, signal).catch(() => undefined)
    : Promise.resolve(null);
  let provider = "official";
  let commentsLagging = false;
  try {
    const root = await rootRequest;
    if (!root) return null;
    if (!isRootItemType(root.type)) {
      controller.abort();
      const rootId = await resolveRootItemId(postId, (id) =>
        id === postId ? Promise.resolve(root) : getOfficialItem(id, budget),
      );
      return rootId === null ? null : ({ kind: "redirect", rootId } as const);
    }
    if (root.deleted || root.dead) return null;
    const summary = getOfficialPostSummary(root);
    if (!summary) throw new Error("Incomplete Firebase story");
    if (!root.descendants && !root.kids?.length) {
      return { kind: "post", post: summary } as const;
    }

    const size = Math.max(root.descendants ?? 0, root.kids?.length ?? 0);
    const canUseRest = budget.canTake(size);
    const canUseSocket = !canUseRest && size <= MAX_REALTIME_READS && budget.canTake(1);
    const verify = (
      candidate: Awaited<ReturnType<typeof getHackerWebPost>> | undefined,
      source: "hackerwebapp" | "hnpwa",
      prepared?: NonNullable<ReturnType<typeof readablePost>>,
    ): Selection | null => {
      if (signal.aborted) return null;
      if (root.descendants === undefined || candidate?.id !== postId) return null;
      const topLevel = new Set(root.kids);
      if (!candidate.comments.every((c) => topLevel.has(c.id))) return null;
      const tree = prepared ?? readablePost(candidate);
      if (!tree?.post.comments_count || tree.accountedCount > root.descendants) return null;
      // Providers cache whole trees while Firebase's count keeps advancing.
      // For an older snapshot, require every advertised node, including tombstones.
      const lagging = tree.accountedCount < root.descendants;
      if (lagging && candidate.reportedCount !== candidate.comments_count) return null;
      return {
        provider: source,
        snapshot: candidate,
        post: {
          ...summary,
          comments: tree.post.comments,
          comments_count: tree.post.comments_count,
          commentsLagging: lagging,
        },
      };
    };
    // When both trees arrived before Firebase, check HNPWA first and skip
    // sanitizing the second tree if we already have a complete discussion.
    let hnpwaVerified = false;
    const snapshot = bestSnapshot(
      hnpwa.then((result) => {
        if (!result) return null;
        const selection = verify(result.candidate, "hnpwa", result.tree);
        hnpwaVerified = selection !== null && !selection.post.commentsLagging;
        return selection;
      }),
      hackerWeb.then(async (candidate) => {
        if (hnpwaVerified) return null;
        // Retry only when there is no affordable Firebase fallback.
        if (candidate === undefined && !canUseRest && !canUseSocket && budget.canTake(1)) {
          candidate = await getHackerWebPost(postId, budget, signal, LARGE_THREAD_RETRY_MS).catch(
            () => null,
          );
        }
        return verify(candidate, "hackerwebapp");
      }),
      mode === "verified" ? BACKGROUND_GRACE_MS : SNAPSHOT_GRACE_MS,
    );
    const preferred = canUseRest
      ? snapshot.then((result) => (result?.post.commentsLagging ? null : result))
      : snapshot;

    const walk = async (): Promise<Selection> => {
      if (!canUseRest && !canUseSocket)
        throw new Error("The official comment tree exceeds the request budget");
      let tree: Post | null;
      try {
        if (canUseSocket) {
          provider = "firebase-websocket";
          const { getRealtimePost } = await import("./realtime");
          budget.take();
          tree = await getRealtimePost(root, MAX_REALTIME_READS);
        } else {
          tree = await getOfficialPost(root, budget, signal);
        }
      } catch (error) {
        // Retries and deleted items can exceed the initial estimate.
        if (!(error instanceof SubrequestBudgetError)) throw error;
        const fallback = await snapshot;
        if (!fallback) throw error;
        return fallback;
      }
      const post = tree && readablePost(tree)?.post;
      if (!post || (!post.comments_count && root.descendants)) {
        throw new Error("Missing official replies");
      }
      // A parent can lag the story count. Give a complete bulk tree priority,
      // but keep reachable replies if moderation or API lag prevents a match.
      if (post.comments_count < (root.descendants ?? 0)) {
        const complete = await preferred;
        if (
          complete &&
          (!complete.post.commentsLagging || complete.post.comments_count >= post.comments_count)
        )
          return complete;
      }
      return { provider: canUseSocket ? "firebase-websocket" : "official", post };
    };

    let selected =
      canUseRest && root.descendants !== undefined && size <= MAX_RACED_REPLIES
        ? await selectDiscussion(
            preferred,
            walk,
            Math.max(0, start + BULK_HEAD_START_MS - performance.now()),
          )
        : ((await preferred) ?? (await walk()));
    // A reader already has the quick page. Give a bounded live walk a chance
    // to recover nested replies when both bulk providers trail Firebase.
    if (mode === "verified" && canUseSocket && selected.post.commentsLagging) {
      const live = await walk().catch(() => null);
      if (live && live.post.comments_count > selected.post.comments_count) selected = live;
    }
    provider = selected.provider;
    controller.abort();
    const post = await fillMissingRoots(root, selected, budget);
    commentsLagging = post.commentsLagging ?? false;
    return { kind: "post", post } as const;
  } finally {
    controller.abort();
    console.info(
      JSON.stringify({
        event: "hn.post_selection",
        postId,
        provider,
        commentsLagging,
        durationMs: performance.now() - start,
        ...budget.snapshot(),
      }),
    );
  }
}
