import type { Post } from "~/lib/post";
import { html } from "~/lib/template";
import { isSafeExternalUrl } from "~/lib/link";
import { comments } from "~/views/comment";
import { richText } from "~/views/rich-text";
import { storySource, storyStats } from "~/views/story";

export function postContent(post: Post, needsVerification = post.commentsLagging) {
  const externalUrl = isSafeExternalUrl(post.url) ? post.url : null;
  return html`<article class="post-header">
      <h1>
        ${
          externalUrl === null
            ? post.title
            : html`<a class="story-link" href="${externalUrl}" rel="noreferrer noopener">
                ${post.title}
              </a>`
        }
      </h1>

      ${storySource(post, externalUrl)} ${storyStats(post, true)}
      ${richText(post.content, "post-body")}
    </article>

    <section aria-label="Comments" id="comments">
      <h2>
        ${!needsVerification && post.comments_count === 0 ? "No comments yet" : "Discussion"}
        ${needsVerification && html`<a class="text-link meta" href="https://news.ycombinator.com/item?id=${post.id}">Read on Hacker News</a>`}
      </h2>
      ${comments(post.comments)}
    </section>`;
}
