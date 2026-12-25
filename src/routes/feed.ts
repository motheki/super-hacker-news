import { getFeedCache } from "~/lib/cache";
import { DataUnavailableError, getTopicItems } from "~/lib/data";
import { MAX_FEED_PAGE, parsePage } from "~/lib/route";
import { html } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { TOPICS } from "~/lib/topic";
import { htmlResponse, notFound, redirect, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";
import { feedItem } from "~/views/story";

const ITEMS_PER_PAGE = 30;

/** `/:topicName` and `/:topicName/:page`. `pageParam` is the path after the topic, if any. */
export async function feedRoute(url: URL, topicName: string, pageParam: string | undefined) {
  const topic = TOPICS.find((item) => item.name === topicName);
  const page = parsePage(pageParam);
  if (topic === undefined || page === null) return notFound();
  if (pageParam !== undefined && page === 1) return redirect(`/${topic.name}`, 308);

  const headers = new Headers();
  let items: Awaited<ReturnType<typeof getTopicItems>>;
  const providerStart = performance.now();
  try {
    items = await getTopicItems(topic.value, page);
  } catch (error) {
    if (error instanceof DataUnavailableError) {
      if (topic.name === "pool") return redirect("https://news.ycombinator.com/pool", 302);
      return unavailable();
    }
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
    html`<section>
      <h1 class="visually-hidden">${topic.title}</h1>
      <div class="feed">
        ${items.map((item, index) => feedItem(item, index + 1 + ITEMS_PER_PAGE * (page - 1)))}
      </div>
      ${
        topic.name !== "pool" &&
        items.length > 0 &&
        page < MAX_FEED_PAGE &&
        html`<a class="more-link text-link" data-prefetch href="/${topic.name}/${page + 1}">
          Next page →
        </a>`
      }
    </section>`,
  );

  return htmlResponse(body, { cache: getFeedCache(topic.name, page), headers });
}
