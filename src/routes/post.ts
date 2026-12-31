import discussionScript from "~/client/discussion.ts?worker&url";
import { getPostTarget } from "~/lib/data";
import { parsePostId } from "~/lib/route";
import { SITE_URL } from "~/lib/site";
import { attrs, html } from "~/lib/template";
import { documentResponse } from "~/routes/document";
import { notFound, redirect } from "~/routes/respond";
import { layout } from "~/views/layout";
import { postContent } from "~/views/post";

export function postRoute(id: string) {
  const postId = parsePostId(id);
  if (postId === null) return notFound();
  return documentResponse(
    () => getPostTarget(postId, "initial"),
    (target) => {
      if (target.kind === "redirect")
        return redirect(`/post/${target.rootId}#comment-${postId}`, 302);
      const { post } = target;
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
      return layout(
        {
          path: canonical,
          title: post.title,
          description:
            post.commentsLagging && !post.comments_count
              ? `${post.points} points on Hacker News.`
              : `${post.points} points and ${post.comments_count} comments on Hacker News.`,
          openGraphType: "article",
          structuredData,
          head: html`<script
            type="module"
            src="${discussionScript}"
            ${attrs({ "data-verify-post": "needsVerification" in target ? post.id : undefined })}
          ></script>`,
        },
        postContent(post, "needsVerification" in target),
      );
    },
  );
}
