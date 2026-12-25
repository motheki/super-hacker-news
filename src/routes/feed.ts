import { DataUnavailableError, getTopicItems } from "~/lib/data";
import { parsePage } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { TOPICS } from "~/lib/topic";
import { jsonResponse, notFound, unavailable } from "~/routes/respond";

/** `/api/:topicName` and `/api/:topicName/:page`. `pageParam` is the path after the topic, if any. */
export async function feedRoute(topicName: string, pageParam: string | undefined) {
  const topic = TOPICS.find((item) => item.name === topicName);
  const page = parsePage(pageParam);
  if (topic === undefined || page === null) return notFound();

  const headers = new Headers();
  let items: Awaited<ReturnType<typeof getTopicItems>>;
  const providerStart = performance.now();
  try {
    items = await getTopicItems(topic.value, page);
  } catch (error) {
    if (error instanceof DataUnavailableError) return unavailable();
    throw error;
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (items === null || (page > 1 && items.length === 0)) return notFound(headers);

  return jsonResponse({ topic, page, items }, { headers });
}
