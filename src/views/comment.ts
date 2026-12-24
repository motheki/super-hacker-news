import type { Comment } from "~/lib/post";
import { type Markup, html } from "~/lib/template";
import { richText } from "~/views/rich-text";

interface CommentLinks {
  readonly nextId?: number | undefined;
  readonly parentId?: number | undefined;
  readonly prevId?: number | undefined;
  readonly rootId: number;
}

const jump = (id: number, label: string) =>
  html`<a class="text-link" href="#comment-${id}">${label}</a>`;

export function comment(item: Comment, { nextId, parentId, prevId, rootId }: CommentLinks): Markup {
  const commentCount = item.comments_count ?? 0;

  return html`<article class="comment" id="comment-${item.id}">
    <details open>
      <summary class="comment-info" id="comment-info-${item.id}">
        ${
          item.user !== undefined &&
          item.user.length > 0 &&
          html`<a class="text-link" data-prefetch href="/user/${encodeURIComponent(item.user)}"
            >${item.user}</a
          >`
        }
        <a class="text-link" href="#comment-${item.id}">${item.time_ago}</a>
        ${rootId !== item.id && jump(rootId, "root")}
        ${parentId !== undefined && jump(parentId, "parent")}
        ${prevId !== undefined && jump(prevId, "prev")}
        ${nextId !== undefined && jump(nextId, "next")}
        <span class="closed-label">[${commentCount + 1} more]</span>
        <span class="open-label" aria-hidden="true">−</span>
      </summary>

      <div class="comment-content">
        ${richText(item.content)} ${item.dead === true && html`<div>dead</div>`}
        ${item.deleted === true && html`<div>deleted</div>`}
      </div>

      ${
        item.comments.length > 0 &&
        html`<div class="replies">${comments(item.comments, { parentId: item.id, rootId })}</div>`
      }
    </details>
  </article>`;
}

/** Render sibling comments, linking each to its neighbors. Top-level comments are their own root. */
export function comments(
  items: readonly Comment[],
  thread?: { readonly parentId: number; readonly rootId: number },
) {
  return items.map((item, index) =>
    comment(item, {
      nextId: items[index + 1]?.id,
      parentId: thread?.parentId,
      prevId: items[index - 1]?.id,
      rootId: thread?.rootId ?? item.id,
    }),
  );
}
