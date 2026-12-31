import type { KVNamespace } from "void/cloudflare";
import { getTopicItems } from "~/lib/data";
import { parsePage } from "~/lib/route";
import { TOPICS } from "~/lib/topic";
import { documentResponse } from "~/routes/document";
import { notFound } from "~/routes/respond";
import { feedContent } from "~/views/feed";
import { layout } from "~/views/layout";

export function feedRoute(topicName: string, pageParam?: string, kv?: KVNamespace) {
  const topic = TOPICS.find(({ name }) => name === topicName);
  const page = parsePage(pageParam);
  if (!topic || page === null) return notFound();
  const path = `/${topic.name}${page > 1 ? "/" + page : ""}`;
  return documentResponse(
    () => getTopicItems(topic, page, kv),
    (items) =>
      layout(
        { path, title: topic.name === "top" ? undefined : topic.title },
        feedContent(topic, page, items),
      ),
  );
}
