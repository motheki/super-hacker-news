import { DomHandler, DomUtils, Parser } from "htmlparser2";
import { parseHnHtml } from "~/lib/html";
import type { Comment, Post } from "~/lib/post";
import { parsePostId } from "~/lib/route";
import type { RequestBudget } from "./budget";
import { fetchHtml } from "./client";
import { hasClass, parseSubmission } from "./front-page";

// Do this before selecting a provider. A tree full of tombstones isn't evidence
// of a populated discussion. Keep readable descendants in their original order.
export function readablePost(post: Post): Post | null {
  const seen = new Set([post.id]);
  let count = 0;
  function visit(items: readonly Comment[], output: Comment[]): boolean {
    for (const item of items) {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      const segments = item.dead || item.deleted || !item.content ? [] : parseHnHtml(item.content);
      const text = segments
        .map((s) => (s.kind === "code" ? s.code : s.html.replaceAll(/<[^>]*>/gu, "")))
        .join("")
        .trim();
      if (!text || /^\[(?:dead|deleted|flagged)\]$/iu.test(text)) {
        if (!visit(item.comments, output)) return false;
        continue;
      }
      const comments: Comment[] = [];
      const before = count;
      if (!visit(item.comments, comments)) return false;
      output.push({ ...item, segments, comments, comments_count: count - before });
      count++;
    }
    return true;
  }
  const comments: Comment[] = [];
  return visit(post.comments, comments) ? { ...post, comments, comments_count: count } : null;
}

type Branch = Comment & { comments: Comment[] };

// The public item page contains the ranked, moderated discussion in one response.
// Reject partial pages, including pagination, and let the API loaders handle them.
export function parseDiscussion(html: string, postId: number): Post | null {
  const comments: Comment[] = [];
  const stack: Branch[] = [];
  let hidden = 0;
  let valid = true;
  const isComment = hasClass("comtr");
  const isTree = hasClass("comment-tree");
  // Retaining thousands of rows of voting controls can exhaust Worker memory.
  // Only keep the comment data and the small page shell for validation.
  const handler = new DomHandler(undefined, {}, (entry) => {
    if (entry.name !== "tr" || !isComment(entry)) return;
    if (valid) valid = entry.parent?.type === "tag" && isTree(entry.parent) && append(entry);
    DomUtils.removeElement(entry);
  });
  new Parser(handler).end(html);
  const doc = handler.root;
  const row = DomUtils.findOne(hasClass("submission"), doc);
  const tree = DomUtils.findOne(isTree, doc);
  if (!valid || !row || !tree || DomUtils.findOne(hasClass("morelink"), doc)) return null;
  const story = parseSubmission(row);
  if (story?.id !== postId || !story.user || story.points == null) return null;
  const body = DomUtils.findOne(hasClass("toptext"), doc);

  function append(entry: ReturnType<typeof DomUtils.findAll>[number]) {
    const id = parsePostId(entry.attribs.id ?? "");
    const depth = Number(DomUtils.findOne(hasClass("ind"), entry)?.attribs.indent);
    if (!id || !Number.isInteger(depth) || depth < 0 || depth > stack.length) return false;
    const head = DomUtils.findOne(hasClass("comhead"), entry);
    const age = head && DomUtils.findOne(hasClass("age"), head);
    const author =
      head && DomUtils.findOne((node) => node.attribs.href?.startsWith("user?id=") ?? false, head);
    const text = DomUtils.findOne(hasClass("commtext"), entry);
    if (!age || (text && !author)) return false;
    if (!text) {
      const marker = DomUtils.findOne(hasClass("comment"), entry);
      if (!marker || !/^\[(?:flagged|dead|deleted)\]/iu.test(DomUtils.textContent(marker).trim()))
        return false;
      hidden++;
    }
    const branch: Branch = {
      id,
      comments: [],
      time_ago: DomUtils.textContent(age).trim(),
      ...(author && text
        ? { user: DomUtils.textContent(author), content: DomUtils.getInnerHTML(text) }
        : { deleted: true }),
    };
    stack.length = depth;
    (stack.at(-1)?.comments ?? comments).push(branch);
    stack.push(branch);
    return true;
  }
  const post = readablePost({
    ...story,
    user: story.user,
    points: story.points,
    comments,
    ...(body ? { content: DomUtils.getInnerHTML(body) } : {}),
  });
  if (!post || post.comments_count === story.comments_count) return post;
  // HN sometimes includes flagged rows in its total. Only allow a shortfall
  // explained by actual moderation markers on a complete, populated page.
  const gap = story.comments_count - post.comments_count;
  return post.comments_count > 0 && gap > 0 && gap <= hidden && html.trimEnd().endsWith("</html>")
    ? post
    : null;
}

export function fetchDiscussion(postId: number, budget: RequestBudget, signal: AbortSignal) {
  return fetchHtml(
    `https://news.ycombinator.com/item?id=${postId}`,
    (html) => parseDiscussion(html, postId),
    {
      budget,
      operation: "post",
      provider: "hn",
      retryCount: 0,
      timeoutMs: 8_000,
      signal,
    },
  );
}
