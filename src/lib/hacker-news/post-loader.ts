import { isRootItemType, resolveRootItemId } from "~/lib/item";
import { getHackerWebPost } from "./aggregated";
import { RequestBudget } from "./budget";
import { readablePost } from "./discussion";
import { getOfficialItem, getOfficialPost, getOfficialPostSummary } from "./official";

const SMALL_THREAD_LIMIT = 30;
const SMALL_THREAD_WAIT_MS = 750;
const LARGE_THREAD_RETRY_MS = 24_000;

export async function fetchPostTarget(postId: number, budget = new RequestBudget()) {
  const start = performance.now();
  const controller = new AbortController();
  // Handle a fast rejection even while the Firebase request is pending.
  const bulk = getHackerWebPost(postId, budget, controller.signal).catch(() => undefined);
  let provider = "official";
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

    const canWalk = budget.canTake(root.descendants ?? 0);
    // Cheap Firebase walks needn't wait for a cold bulk response.
    const deadline =
      canWalk && root.descendants !== undefined && root.descendants <= SMALL_THREAD_LIMIT
        ? setTimeout(() => controller.abort(), SMALL_THREAD_WAIT_MS)
        : undefined;
    let candidate = await bulk;
    clearTimeout(deadline);
    // A cold HackerWeb tree can outlast the first request. Retry failures once
    // only when the Firebase walk would exceed our subrequest budget.
    if (candidate === undefined && !canWalk && budget.canTake(1)) {
      candidate = await getHackerWebPost(postId, budget, controller.signal, LARGE_THREAD_RETRY_MS);
    }
    const topLevel = new Set(root.kids);
    if (
      root.descendants !== undefined &&
      candidate?.id === postId &&
      candidate.comments.every((c) => topLevel.has(c.id))
    ) {
      const tree = readablePost(candidate, root.descendants);
      if (tree?.comments_count) {
        provider = "hackerwebapp";
        return {
          kind: "post",
          post: { ...summary, comments: tree.comments, comments_count: tree.comments_count },
        } as const;
      }
    }

    if (!canWalk) {
      throw new Error("The official comment tree exceeds the request budget");
    }
    const tree = await getOfficialPost(root, budget);
    const post = tree && readablePost(tree);
    if (!post || (!post.comments_count && root.descendants)) {
      throw new Error("Missing official replies");
    }
    return { kind: "post", post } as const;
  } finally {
    controller.abort();
    console.info(
      JSON.stringify({
        event: "hn.post_selection",
        postId,
        provider,
        durationMs: performance.now() - start,
        ...budget.snapshot(),
      }),
    );
  }
}
