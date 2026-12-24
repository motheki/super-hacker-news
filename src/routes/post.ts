import discussionScript from "~/client/discussion.js?url";
import { NO_STORE, getPostCache } from "~/lib/cache";
import { DataUnavailableError, getPostTarget } from "~/lib/data";
import { isSafeExternalUrl } from "~/lib/link";
import { parsePostId } from "~/lib/route";
import { SITE_URL } from "~/lib/site";
import { html, rawTextElement } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { htmlResponse, notFound, redirect, unavailable } from "~/routes/respond";
import { comments } from "~/views/comment";
import { layout } from "~/views/layout";
import { richText } from "~/views/rich-text";
import { storyDomain, storyMeta } from "~/views/story";

const DISCUSSION_SCRIPT = rawTextElement("script", "", { src: discussionScript, type: "module" });

/** `/post/:postId`. Comment ids redirect to their story, anchored at the comment. */
export async function postRoute(url: URL, postIdParam: string) {
  const postId = parsePostId(postIdParam);
  if (postId === null) return notFound();

  const headers = new Headers();
  let target: Awaited<ReturnType<typeof getPostTarget>>;
  const providerStart = performance.now();
  try {
    target = await getPostTarget(postId);
  } catch (error) {
    if (error instanceof DataUnavailableError) return unavailable();
    throw error;
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (target.kind === "redirect") return redirect(`/post/${target.rootId}#comment-${postId}`, 302);
  if (target.kind === "missing") return notFound(headers);
  const { post } = target;

  // Do not extend last-known-good data's lifetime through the HTML cache.
  if (post.stale === true) headers.set("cache-control", NO_STORE);
  const cache =
    post.stale === true ? undefined : getPostCache(post.time, Math.floor(Date.now() / 1_000));

  const externalUrl = isSafeExternalUrl(post.url) ? post.url : null;
  const canonical = `/post/${post.id}`;
  const heading = html`${post.title}${storyDomain(post.domain)}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    author: {
      "@type": "Person",
      name: post.user,
      url: `${SITE_URL}/user/${post.user}`,
    },
    headline: post.title,
    interactionStatistic: {
      "@type": "InteractionCounter",
      interactionType: "https://schema.org/CommentAction",
      userInteractionCount: post.comments_count,
    },
    url: `${SITE_URL}${canonical}`,
  };

  const body = layout(
    {
      canonical,
      description: `${post.points} points and ${post.comments_count} comments on Hacker News.`,
      head: DISCUSSION_SCRIPT,
      openGraphType: "article",
      path: url.pathname,
      structuredData,
      title: post.title,
    },
    html`<article class="post-header">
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
      </section>`,
  );

  return htmlResponse(body, { cache, headers });
}
