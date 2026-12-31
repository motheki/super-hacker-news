import { parseHnHtml } from "~/lib/html";
import type { Comment, Post } from "~/lib/post";

// Do this before selecting a provider. A tree full of tombstones isn't evidence
// of a populated discussion. Keep readable descendants in their original order.
export function readablePost(post: Post) {
  const seen = new Set([post.id]);
  const removed: number[] = [];
  let count = 0;
  let flagged = 0;
  function visit(items: readonly Comment[], output: Comment[]): boolean {
    for (const item of items) {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      if (item.deleted || item.dead) removed.push(item.id);
      const segments = item.dead || item.deleted || !item.content ? [] : parseHnHtml(item.content);
      const text =
        segments.length === 1 && segments[0]?.kind === "html"
          ? segments[0].html.replaceAll(/<[^>]*>/gu, "").trim()
          : segments
              .map((s) => (s.kind === "code" ? s.code : s.html.replaceAll(/<[^>]*>/gu, "")))
              .join("")
              .trim();
      if (!text || /^\[(?:dead|deleted|delayed|flagged)\]$/iu.test(text)) {
        // Firebase counts live comments that HackerWeb replaces with this marker.
        // Dead and deleted items have no segments and cannot satisfy the count.
        if (text === "[flagged]") flagged++;
        if (!visit(item.comments, output)) return false;
        continue;
      }
      const comments: Comment[] = [];
      const before = count;
      if (!visit(item.comments, comments)) return false;
      // Discard the original body once it has been sanitized.
      output.push({
        id: item.id,
        user: item.user,
        time: item.time,
        time_ago: item.time_ago,
        segments,
        comments,
        comments_count: count - before,
      });
      count++;
    }
    return true;
  }
  const comments: Comment[] = [];
  if (!visit(post.comments, comments)) return null;
  return {
    post: { ...post, comments, comments_count: count },
    accountedCount: count + flagged,
    removed,
  };
}
