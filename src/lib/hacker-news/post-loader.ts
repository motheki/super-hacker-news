import { within } from "~/lib/timing";
import { isRootItemType, resolveRootItemId } from "~/lib/item";
import type { Post } from "~/lib/post";
import { getHackerWebPost, getHnpwaPost } from "./aggregated";
import { RequestBudget } from "./budget";
import { toOfficialPost, type OfficialItem } from "./codec";
import { readablePost } from "./discussion";
import { getOfficialItem, getOfficialPost, getOfficialPostSummary } from "./official";

// The fast HNPWA path took ~36 ms in replay. Hedge slower requests while
// keeping the common case to one fetch. Reuse every request in the race.
const SHORTCUT_MS = 60;
const PREVIEW_AFTER_MS = 180;
const BULK_HEAD_START_MS = 250;
// In local replays a 103-reply race spent 122 extra reads to save only 7%.
// Reserve larger walks for actual bulk failures.
const MAX_RACED_REPLIES = 80;
const LARGE_THREAD_RETRY_MS = 24_000;
const MAX_REALTIME_READS = 500;
const MAX_MISSING_ROOTS = 4;
// Firebase reads took 282 ms at the sampled median and 570 ms at p95.
const ROOT_BATCH_MS = 600;
const BACKGROUND_GRACE_MS = 2_000;

interface Selection {
  provider: "official" | "hackerwebapp" | "hnpwa" | "firebase-websocket";
  post: Post;
  snapshot?: Post;
  removed?: number[];
}

async function firstAvailable<T>(a: Promise<T | null>, b: Promise<T | null>) {
  const first = await Promise.race([a, b]);
  if (first !== null) return first;
  const [left, right] = await Promise.all([a, b]);
  return left ?? right;
}

// A batch contains only siblings. Ignore child links here, including any
// malformed links that point back into this batch.
async function readRoots(
  root: OfficialItem,
  ids: readonly number[],
  budget: RequestBudget,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(ROOT_BATCH_MS);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const unique = [...new Set(ids)].filter(
    (id) => Number.isSafeInteger(id) && id > 0 && id !== root.id,
  );
  const items = await Promise.all(
    unique.map((id) => getOfficialItem(id, budget, deadline, 0).catch(() => null)),
  );
  const roots = new Map<number, OfficialItem>();
  for (const item of items) {
    if (item?.type === "comment" && item.parent === root.id && !item.dead && !item.deleted)
      roots.set(item.id, { ...item, kids: undefined });
  }
  return { roots, hasChildren: items.some((item) => item?.kids?.length) };
}

// A slow bulk provider should never put a full tree walk on the initial
// page's critical path. Fetch one ranked batch and let /replies fill gaps.
async function previewRoots(
  root: OfficialItem,
  summary: Post,
  budget: RequestBudget,
  signal: AbortSignal,
): Promise<Selection> {
  const ids =
    root.kids?.slice(0, Math.min(MAX_MISSING_ROOTS, budget.snapshot().subrequestsRemaining)) ?? [];
  const { roots, hasChildren } = await readRoots(root, ids, budget, signal);
  const tree = toOfficialPost(root, roots, Math.floor(Date.now() / 1000));
  const post = (tree && readablePost(tree)?.post) ?? summary;
  const complete =
    post.comments_count === root.descendants &&
    post.comments_count === root.kids?.length &&
    !hasChildren;
  return { provider: "official", post: { ...post, commentsLagging: !complete } };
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

  const { roots: additions } = await readRoots(root, missing, budget);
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
async function bestSnapshot(a: Promise<Selection | null>, b: Promise<Selection | null>) {
  const first = await firstAvailable(a, b);
  if (!first?.post.commentsLagging) return first;
  const both = await within(Promise.all([a, b]), BACKGROUND_GRACE_MS);
  const other = both?.find((item) => item !== first);
  if (
    other &&
    (!other.post.commentsLagging || other.post.comments_count > first.post.comments_count)
  )
    return other;
  return first;
}

async function selectDiscussion(
  bulk: Promise<Selection | null>,
  walk: () => Promise<Selection>,
  delayMs: number,
) {
  const first = await within(bulk, delayMs);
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
  let provider = "official";
  let commentsLagging = false;
  const prepare = (
    candidate: Awaited<ReturnType<typeof getHackerWebPost>> | undefined,
    source: "hackerwebapp" | "hnpwa",
  ) => {
    if (signal.aborted || candidate?.id !== postId) return null;
    if (mode === "initial" && (!candidate.title.trim() || !candidate.user.trim())) return null;
    const tree = readablePost(candidate);
    return tree?.post.comments_count ? { candidate, source, tree } : null;
  };
  type Snapshot = NonNullable<ReturnType<typeof prepare>>;
  const shortcut = ({ source, tree }: Snapshot) => {
    provider = source + "-shortcut";
    return { kind: "post", post: tree.post, needsVerification: true } as const;
  };
  try {
    // Reserve one request for Firebase even with a reduced budget.
    const hnpwa = budget.canTake(2)
      ? getHnpwaPost(postId, budget, signal)
          .then((candidate) => prepare(candidate, "hnpwa"))
          .catch(() => null)
      : Promise.resolve(null);
    if (mode === "initial") {
      const first = await within(hnpwa, SHORTCUT_MS);
      if (first) return shortcut(first);
    }

    const rootRequest =
      mode === "initial"
        ? getOfficialItem(postId, budget, AbortSignal.any([signal, AbortSignal.timeout(900)]))
        : getOfficialItem(postId, budget, signal);
    const hackerWeb = budget.canTake(1)
      ? getHackerWebPost(postId, budget, signal).catch(() => undefined)
      : Promise.resolve(null);
    let root: OfficialItem | null;
    try {
      if (mode === "initial") {
        const first = await Promise.race([rootRequest.then(() => null), hnpwa]);
        if (first) return shortcut(first);
      }
      root = await rootRequest;
    } catch (error) {
      // A failed Firebase lookup differs from an explicit deletion or 404.
      if (mode === "initial") {
        const fallback = await within(
          firstAvailable(
            hnpwa,
            hackerWeb.then((c) => prepare(c, "hackerwebapp")),
          ),
          PREVIEW_AFTER_MS,
        );
        if (fallback) return shortcut(fallback);
      }
      throw error;
    }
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

    const topLevel = new Set(root.kids);
    const verify = (snapshot: Snapshot | null): Selection | null => {
      if (signal.aborted || !snapshot) return null;
      const { candidate, source, tree } = snapshot;
      if (!candidate.comments.every((c) => topLevel.has(c.id))) return null;
      if (root.descendants !== undefined && tree.accountedCount > root.descendants) return null;
      let lagging = tree.accountedCount !== root.descendants;
      if (mode === "initial") {
        // Initial pages may show partial trees. Check for missing roots even
        // when the provider and Firebase happen to agree on a reply count.
        lagging ||= candidate.comments.length !== topLevel.size;
      } else {
        if (root.descendants === undefined) return null;
        // For a verified older snapshot, require every advertised node.
        if (lagging && candidate.reportedCount !== candidate.comments_count) return null;
      }
      return {
        provider: source,
        snapshot: candidate,
        removed: tree.removed,
        post: {
          ...summary,
          comments: tree.post.comments,
          comments_count: tree.post.comments_count,
          commentsLagging: lagging,
        },
      };
    };
    if (mode === "initial") {
      const hackerWebPreview = hackerWeb
        .then((candidate) => prepare(candidate, "hackerwebapp"))
        .catch(() => null);
      const selected = await selectDiscussion(
        firstAvailable(hnpwa.then(verify), hackerWebPreview.then(verify)),
        () => previewRoots(root, summary, budget, signal),
        start + PREVIEW_AFTER_MS - performance.now(),
      );
      provider = selected.provider;
      commentsLagging = selected.post.commentsLagging ?? false;
      return commentsLagging
        ? ({ kind: "post", post: selected.post, needsVerification: true } as const)
        : ({ kind: "post", post: selected.post } as const);
    }

    const size = Math.max(root.descendants ?? 0, root.kids?.length ?? 0);
    const canUseRest = budget.canTake(size);
    const canUseSocket = !canUseRest && size <= MAX_REALTIME_READS && budget.canTake(1);
    // When both trees arrived before Firebase, check HNPWA first and skip
    // sanitizing the second tree if we already have a complete discussion.
    let hnpwaVerified = false;
    const snapshot = bestSnapshot(
      hnpwa.then((result) => {
        if (!result) return null;
        const selection = verify(result);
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
        return verify(prepare(candidate, "hackerwebapp"));
      }),
    );
    const preferred =
      canUseRest || canUseSocket
        ? snapshot.then((result) => (result?.post.commentsLagging ? null : result))
        : snapshot;

    // A slower sibling must not erase a deletion already confirmed by
    // Firebase when the bulk result wins or an individual read fails.
    const removed = new Set<number>();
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
          tree = await getOfficialPost(root, budget, signal, removed);
        }
      } catch (error) {
        // A missing child or a failed read need not discard verified replies
        // that were absent from the initial preview.
        const fallback = await snapshot;
        if (!fallback) throw error;
        return fallback;
      }
      const live = tree && readablePost(tree);
      if (!live) throw new Error("Missing official replies");
      // A lagging parent can omit children. Explicit Firebase removals,
      // however, take precedence over a snapshot with a matching count.
      if (!live.removed.length && live.post.comments_count < (root.descendants ?? 0)) {
        const complete = await preferred;
        if (complete) return complete;
      }
      return {
        provider: canUseSocket ? "firebase-websocket" : "official",
        post: { ...live.post, commentsLagging: live.accountedCount !== root.descendants },
        removed: live.removed,
      };
    };

    const selected =
      canUseRest && root.descendants !== undefined && size <= MAX_RACED_REPLIES
        ? await selectDiscussion(preferred, walk, start + BULK_HEAD_START_MS - performance.now())
        : ((await preferred) ?? (await walk()));
    provider = selected.provider;
    controller.abort();
    const post = await fillMissingRoots(root, selected, budget);
    commentsLagging = post.commentsLagging ?? false;
    for (const id of selected.removed ?? []) removed.add(id);
    return { kind: "post", post, removed } as const;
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
