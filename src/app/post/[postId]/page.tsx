import { notFound, redirect } from "next/navigation";
import { DiscussionPosition } from "~/client/discussion";
import { getPostCache } from "~/lib/cache";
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

  const target = await loadPageData((scheduled) => getPostTarget(postId, scheduled));
  if (target === undefined) return <Unavailable />;
  if (target.kind === "missing") notFound();
  if (target.kind === "redirect") redirect(`/post/${target.rootId}#comment-${postId}`);
  const { post } = target;

  const cache = getPostCache(post.time, Math.floor(Date.now() / 1_000));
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

  cachePage(cache);
  return (
    <Page
      canonical={canonical}
      title={post.title}
      description={`${post.points} points and ${post.comments_count} comments on Hacker News.`}
      openGraphType="article"
      structuredData={structuredData}
    >
      <Content markup={postContent(post)} />
      <DiscussionPosition />
    </Page>
  );
}
