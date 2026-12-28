import { isRootItemType, resolveRootItemId } from "~/lib/item";
import type { Post } from "~/lib/post";
import { getHackerWebPost } from "./aggregated";
import { RequestBudget, SubrequestBudgetError } from "./budget";
import { readablePost } from "./discussion";
import { getOfficialItem, getOfficialPost, getOfficialPostSummary } from "./official";

const BULK_HEAD_START_MS = 250;
// In local replays a 103-reply race spent 122 extra reads to save only 7%.
// Reserve larger walks for actual bulk failures.
const MAX_RACED_REPLIES = 80;
const LARGE_THREAD_RETRY_MS = 24_000;
const MAX_REALTIME_READS = 500;

interface Selection {
  provider: "official" | "hackerwebapp" | "firebase-websocket";
  post: Post;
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
      if (!result) throw new Error("Unverified HackerWeb discussion");
      return result;
    }),
    walk(),
  ]);
}

export async function fetchPostTarget(postId: number, budget = new RequestBudget()) {
  const start = performance.now();
  const controller = new AbortController();
  const { signal } = controller;
  // Handle a fast rejection even while the Firebase request is pending.
  const bulk = getHackerWebPost(postId, budget, signal).catch(() => undefined);
  let provider = "official";
  let commentsLagging = false;
  try {
    const root = await getOfficialItem(postId, budget);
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
    const snapshot = bulk.then(async (candidate): Promise<Selection | null> => {
      // Retry only when there is no affordable Firebase fallback.
      if (candidate === undefined && !canUseRest && !canUseSocket && budget.canTake(1)) {
        candidate = await getHackerWebPost(postId, budget, signal, LARGE_THREAD_RETRY_MS);
      }
      if (root.descendants === undefined || candidate?.id !== postId) return null;
      const topLevel = new Set(root.kids);
      if (!candidate.comments.every((c) => topLevel.has(c.id))) return null;
      const tree = readablePost(candidate);
      if (!tree?.post.comments_count || tree.accountedCount > root.descendants) return null;
      // HackerWeb caches a whole tree while Firebase's count keeps advancing.
      // For an older snapshot, require every advertised node, including tombstones.
      const lagging = tree.accountedCount < root.descendants;
      if (lagging && candidate.reportedCount !== candidate.comments_count) return null;
      return {
        provider: "hackerwebapp",
        post: {
          ...summary,
          comments: tree.post.comments,
          comments_count: tree.post.comments_count,
          commentsLagging: lagging,
        },
      };
    });
    const preferred = canUseRest
      ? snapshot.then((result) => (result?.post.commentsLagging ? null : result))
      : snapshot;

    const walk = async (): Promise<Selection> => {
      if (!canUseRest && !canUseSocket)
        throw new Error("The official comment tree exceeds the request budget");
      let tree: Post | null;
      try {
        if (canUseSocket) {
          // Pay the socket setup cost only if there is no usable HackerWeb snapshot.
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
        if (complete) return complete;
      }
      return { provider: canUseSocket ? "firebase-websocket" : "official", post };
    };

    const selected =
      canUseRest && root.descendants !== undefined && size <= MAX_RACED_REPLIES
        ? await selectDiscussion(
            preferred,
            walk,
            Math.max(0, start + BULK_HEAD_START_MS - performance.now()),
          )
        : ((await preferred) ?? (await walk()));
    provider = selected.provider;
    commentsLagging = selected.post.commentsLagging ?? false;
    return { kind: "post", post: selected.post } as const;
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
