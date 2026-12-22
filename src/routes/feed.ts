import { FEED_CACHE } from "~/lib/cache";
import { DataUnavailableError, getTopicPage } from "~/lib/data";
import { MAX_FEED_PAGE, parsePage, parsePostId } from "~/lib/route";
import { html } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { TOPICS } from "~/lib/topic";
import { htmlResponse, notFound, redirect, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";
import { feedItem } from "~/views/story";

function feedPath(name: string, page: number, cursor: number | null) {
  const path = page === 1 ? `/${name}` : `/${name}/${page}`;
  return cursor === null ? path : `${path}?next=${cursor}`;
}

/** `/:topicName` and `/:topicName/:page`. `pageParam` is the path after the topic, if any. */
export async function feedRoute(url: URL, topicName: string, pageParam: string | undefined) {
  const topic = TOPICS.find((item) => item.name === topicName);
  const page = parsePage(pageParam);
  if (topic === undefined || page === null) return notFound();
  if (pageParam !== undefined && page === 1) return redirect(`/${topic.name}`, 308);

  const isPool = topic.name === "pool";
  const cursor = isPool && page > 1 ? parsePostId(url.searchParams.get("next") ?? "") : null;
  if (isPool && page > 1 && cursor === null) return notFound();
  const headers = new Headers();
  let feed: Awaited<ReturnType<typeof getTopicPage>>;
  const providerStart = performance.now();
  try {
    feed = await getTopicPage(topic.value, page, cursor);
  } catch (error) {
    if (error instanceof DataUnavailableError) return unavailable();
    throw error;
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (feed === null || (page > 1 && feed.items.length === 0)) return notFound(headers);
  const { rank, items, nextId } = feed;
  const nextPage = feedPath(topic.name, page + 1, nextId);

  const body = layout(
    {
      canonical: feedPath(topic.name, page, cursor),
      path: url.pathname,
      ...(topic.name === "top" ? {} : { title: topic.title }),
    },
    html`<section>
      <h1 class="visually-hidden">${topic.title}</h1>
      <div class="feed">${items.map((item, index) => feedItem(item, index + rank))}</div>
      ${
        items.length > 0 &&
        page < MAX_FEED_PAGE &&
        (!isPool || nextId !== null) &&
        html`<a class="more-link text-link" data-prefetch href="${nextPage}"> More… </a>`
      }
    </section>`,
  );

  return htmlResponse(body, { cache: FEED_CACHE, headers });
}
