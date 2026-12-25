import { postContent } from "~/views/post";
import discussionScript from "~/client/discussion.js?url";
import { NO_STORE, getPostCache } from "~/lib/cache";
import { DataUnavailableError, getPostTarget } from "~/lib/data";
import { parsePostId } from "~/lib/route";
import { SITE_URL } from "~/lib/site";
import { rawTextElement } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { htmlResponse, notFound, redirect, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";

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

  const canonical = `/post/${post.id}`;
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
    postContent(post),
  );

  return htmlResponse(body, { cache, headers });
}
