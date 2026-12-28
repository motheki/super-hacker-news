import { Feed } from "~/views/feed";

export default async function FeedPage({ params }: PageProps<"/[topic]/[page]">) {
  const { topic, page } = await params;
  return <Feed name={topic} pageParam={page} />;
}
