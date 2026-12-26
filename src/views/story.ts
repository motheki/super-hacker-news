import { isSafeExternalUrl } from "~/lib/link";
import type { TitleSegment } from "~/lib/search";
import { attrs, html } from "~/lib/template";
import type { TopicItem } from "~/lib/topic";

interface StoryMeta {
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

export function storyMeta({ points, timeAgo, user }: StoryMeta) {
  return html`<p class="meta story-stats">
    ${
      points != null &&
      html`<span${attrs({ class: "score", "data-compact": points >= 10000 })}>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
          <path d="M6 1.5 11.5 10H.5Z" fill="currentColor"></path>
        </svg>
        <span>${points} ${points === 1 ? "point" : "points"}</span>
      </span>`
    }
    ${
      user != null &&
      user.length > 0 &&
      html`<a${attrs({
        class: "story-author",
        "data-compact": user.length > 12,
        "data-prefetch": true,
        href: `/user/${encodeURIComponent(user)}`,
      })}>${user}</a>`
    }
    <span class="story-age">${timeAgo}</span>
  </p>`;
}

function discussionLink({ id, comments_count: count }: FeedStory) {
  return html`<a class="story-comments" data-prefetch href="/post/${id}">
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
      <path
        d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"
      ></path>
    </svg>
    <span${attrs({ "aria-hidden": "true", "data-compact": count >= 1000 })}>${count}</span>
    <span class="visually-hidden">${count} ${count === 1 ? "comment" : "comments"}</span>
  </a>`;
}

export function feedItem(item: FeedStory, index: number) {
  const externalUrl = isSafeExternalUrl(item.url) ? item.url : null;
  const headingLength = item.title.length + (item.domain ? item.domain.length + 3 : 0);
  const link = attrs({
    class: "story-link",
    "data-prefetch": externalUrl === null,
    href: externalUrl ?? `/post/${item.id}`,
    rel: externalUrl === null ? undefined : "noreferrer noopener",
  });
  return html`<article class="feed-item">
    <span aria-hidden="true" class="feed-index">${index}</span>
    <h2${attrs({ "data-compact": headingLength > 55 })}>
      <a${link}>${storyTitle(item)}${storyDomain(item.domain)}</a>
    </h2>
    ${
      item.type === "job"
        ? html`<p class="meta">${item.time_ago}</p>`
        : storyMeta({ points: item.points, timeAgo: item.time_ago, user: item.user })
    }
    ${discussionLink(item)}
  </article>`;
}
