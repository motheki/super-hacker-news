import { notFound, redirect } from "next/navigation";
import { DiscussionPosition } from "~/client/discussion";
import { remainingCache } from "~/lib/cache";
import { getPostTarget } from "~/lib/data";
import { cachePage, loadPageData } from "~/lib/page-response";
import { parsePostId } from "~/lib/route";
import { SITE_URL } from "~/lib/site";
import { Content, Page } from "~/views/page";
import { postContent } from "~/views/post";
import { Unavailable } from "~/views/unavailable";

export default async function PostPage({ params }: PageProps<"/post/[postId]">) {
  const postId = parsePostId((await params).postId);
  if (postId === null) notFound();

  const data = await loadPageData(() => getPostTarget(postId, "initial"));
  if (data === undefined) return <Unavailable />;
  const target = data.value;
  if (target.kind === "redirect") redirect(`/post/${target.rootId}#comment-${postId}`);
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

  cachePage(remainingCache(data));
  return (
    <Page
      canonical={canonical}
      title={post.title}
      description={`${post.points} points and ${post.comments_count} comments on Hacker News.`}
      openGraphType="article"
      structuredData={structuredData}
    >
      <Content markup={postContent(post)} />
      <DiscussionPosition verifyPostId={"needsVerification" in target ? post.id : undefined} />
    </Page>
  );
}
