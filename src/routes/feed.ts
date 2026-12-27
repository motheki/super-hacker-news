import { getFeedCache } from "~/lib/cache";
import { DataUnavailableError, getTopicItems } from "~/lib/data";
import { parsePage } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { TOPICS } from "~/lib/topic";
import { htmlResponse, notFound, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";
import { feedContent } from "~/views/feed";

/** `/:topicName` and `/:topicName/:page`. `pageParam` is the path after the topic, if any. */
export async function feedRoute(
  url: URL,
  topicName: string,
  pageParam: string | undefined,
  scheduled = false,
) {
  const topic = TOPICS.find((item) => item.name === topicName);
  const page = parsePage(pageParam);
  if (topic === undefined || page === null) return notFound();

  const headers = new Headers();
  let items: Awaited<ReturnType<typeof getTopicItems>>;
  const providerStart = performance.now();
  try {
    items = await getTopicItems(topic.value, page, scheduled);
  } catch (error) {
    if (error instanceof DataUnavailableError) return unavailable();
    throw error;
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (items === null || (page > 1 && items.length === 0)) return notFound(headers);

  const body = layout(
    {
      canonical: `/${topic.name}${page > 1 ? `/${page}` : ""}`,
      path: url.pathname,
      ...(topic.name === "top" ? {} : { title: topic.title }),
    },
    feedContent(topic, page, items),
  );

  return htmlResponse(body, { cache: getFeedCache(topic.name, page), headers });
}
