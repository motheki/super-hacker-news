import { isSafeExternalUrl } from "~/lib/link";
import type { TitleSegment } from "~/lib/search";
import { attrs, html } from "~/lib/template";
import type { TopicItem } from "~/lib/topic";

interface StoryMeta {
  readonly commentsCount: number;
  readonly commentsHref?: string;
  readonly points?: number | null;
  readonly timeAgo: string;
  readonly user?: string | null;
}

type FeedStory = TopicItem & { readonly titleSegments?: readonly TitleSegment[] };

/** The title, with any words a search matched marked. */
export const storyTitle = ({ title, titleSegments }: FeedStory) =>
  titleSegments === undefined
    ? title
    : titleSegments.map((segment) =>
        segment.match ? html`<mark>${segment.text}</mark>` : segment.text,
      );

export const storyDomain = (value: string | undefined) =>
  value !== undefined && value.length > 0 && html`<span class="faint domain"> (${value})</span>`;

export function storyMeta({ commentsCount, commentsHref, points, timeAgo, user }: StoryMeta) {
  return html`<div class="meta story-meta">
    <p class="story-stats">
      ${user != null && user.length > 0 && html`<span class="story-author">${user}</span>`}
      ${points != null && html`<span>${points} ${points === 1 ? "point" : "points"}</span>`}
      <span>${timeAgo}</span>
    </p>
    ${
      commentsHref !== undefined &&
      html`<a class="story-comments" data-prefetch href="${commentsHref}">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path
            d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"
          ></path>
        </svg>
        <span>${commentsCount} ${commentsCount === 1 ? "comment" : "comments"}</span>
      </a>`
    }
  </div>`;
}

export function feedItem(item: FeedStory, index: number) {
  const externalUrl = isSafeExternalUrl(item.url) ? item.url : null;
  const link = attrs({
    class: "story-link",
    "data-prefetch": externalUrl === null,
    href: externalUrl ?? `/post/${item.id}`,
    rel: externalUrl === null ? undefined : "noreferrer noopener",
  });
  return html`<article class="feed-item post-card">
    <span aria-hidden="true" class="feed-index">${index}</span>
    <h2><a${link}>${storyTitle(item)}${storyDomain(item.domain)}</a></h2>
    ${
      item.type === "job"
        ? html`<p class="meta">${item.time_ago}</p>`
        : storyMeta({
            commentsCount: item.comments_count,
            commentsHref: `/post/${item.id}`,
            points: item.points,
            timeAgo: item.time_ago,
            user: item.user,
          })
    }
  </article>`;
}
