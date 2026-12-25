import type { Post } from "~/lib/post";
import { html } from "~/lib/template";
import { isSafeExternalUrl } from "~/lib/link";
import { comments } from "~/views/comment";
import { richText } from "~/views/rich-text";
import { storyDomain, storyMeta } from "~/views/story";

export function postContent(post: Post) {
  const externalUrl = isSafeExternalUrl(post.url) ? post.url : null;
  const heading = html`${post.title}${storyDomain(post.domain)}`;
  return html`<article class="post-header">
      <h1 class="post-title">
        ${
          externalUrl === null
            ? heading
            : html`<a class="story-link" href="${externalUrl}" rel="noreferrer noopener">
                ${heading}
              </a>`
        }
      </h1>

      ${storyMeta({
        points: post.points,
        timeAgo: post.time_ago,
        user: post.user,
      })}
      ${richText(post.content, "post-body")}
    </article>

    <section aria-label="Comments" id="comments">
      <h2>${post.comments_count} ${post.comments_count === 1 ? "comment" : "comments"}</h2>
      ${comments(post.comments)}
    </section>`;
}
