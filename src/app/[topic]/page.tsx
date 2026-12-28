import { Feed } from "~/views/feed";

export default async function TopicPage({ params }: PageProps<"/[topic]">) {
  return <Feed name={(await params).topic} />;
}
