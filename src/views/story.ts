import { isSafeExternalUrl } from "~/lib/link";
import type { SearchItem } from "~/lib/search";
import { attrs, html } from "~/lib/template";
import type { TopicItem } from "~/lib/topic";

/** The title, with any words a search matched marked. */
export const storyTitle = ({ title, titleSegments }: SearchItem) =>
  titleSegments === undefined
    ? title
    : titleSegments.map((segment) =>
        segment.match ? html`<mark>${segment.text}</mark>` : segment.text,
      );

type Story = Pick<TopicItem, "domain" | "user" | "points" | "comments_count" | "time_ago">;

export function storySource({ domain, user }: Story, externalUrl: string | null) {
  const website = externalUrl && domain;
  if (!website && !user) return null;

  return html`<p class="meta story-source">
    ${website && html`<a class="domain" href="${externalUrl}" rel="noreferrer noopener">${domain}</a>`}
    ${user && html`<span>by <a class="story-author" data-prefetch href="/user/${encodeURIComponent(user)}">${user}</a></span>`}
  </p>`;
}

const commentCount = (count: number) => `${count} ${count === 1 ? "comment" : "comments"}`;

export function storyStats(
  { points, comments_count, time_ago, commentsLagging }: Story & { commentsLagging?: boolean },
  linkToComments = false,
) {
  const count = commentsLagging && !comments_count ? "Discussion" : commentCount(comments_count);
  return html`<span class="meta story-stats">
    <span>${time_ago}</span>
    ${points != null && html`<span>${points} ${points === 1 ? "point" : "points"}</span>`}
    ${linkToComments ? html`<a class="comment-count" href="#comments">${count}</a>` : html`<span class="comment-count">${count}</span>`}
  </span>`;
}

function discussionLink({ id, comments_count, title }: TopicItem) {
  return html`<a
    class="story-comments"
    data-prefetch
    href="/post/${id}"
    aria-label="${commentCount(comments_count)} on ${title}"
  >
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
      <path
        d="M8 18H6a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-5l-5 4Z"
      ></path>
    </svg>
  </a>`;
}

export function feedItem(item: SearchItem, index: number) {
  const externalUrl = isSafeExternalUrl(item.url) ? item.url : null;
  const link = attrs({
    class: "story-link",
    "data-prefetch": externalUrl === null,
    href: externalUrl ?? `/post/${item.id}`,
    rel: externalUrl === null ? undefined : "noreferrer noopener",
  });
  const job = item.type === "job";
  return html`<article class="feed-item">
    <span aria-hidden="true" class="feed-index">${index}</span>
    <h2><a${link}>${storyTitle(item)}</a></h2>
    ${storySource(item, externalUrl)}
    ${job ? html`<p class="meta">${item.time_ago}</p>` : storyStats(item)}
    ${discussionLink(item)}
  </article>`;
}
