import { notFound } from "next/navigation";
import { getFeedCache } from "~/lib/cache";
import { getTopicItems } from "~/lib/data";
import { cachePage, loadPageData } from "~/lib/page-response";
import { MAX_FEED_PAGE, parsePage } from "~/lib/route";
import { TOPICS } from "~/lib/topic";
import { Page } from "./page";
import { StoryList } from "./story-list";
import { Unavailable } from "./unavailable";

const ITEMS_PER_PAGE = 30;

export async function Feed({ name, pageParam }: { name: string; pageParam?: string }) {
  const topic = TOPICS.find((item) => item.name === name);
  const page = parsePage(pageParam);
  if (!topic || page === null) notFound();

  const items = await loadPageData(() => getTopicItems(topic.value, page));
  if (items === undefined || (page === 1 && !items?.length)) return <Unavailable />;
  if (!items?.length) notFound();

  cachePage(getFeedCache(topic.name, page));
  return (
    <Page
      canonical={`/${topic.name}${page > 1 ? `/${page}` : ""}`}
      title={topic.name === "top" ? undefined : topic.title}
    >
      <main id="content">
        <section>
          <h1 className="visually-hidden">{topic.title}</h1>
          <StoryList items={items} offset={ITEMS_PER_PAGE * (page - 1)} />
          {topic.name !== "pool" && page < MAX_FEED_PAGE && (
            <a className="more-link text-link" data-prefetch="" href={`/${topic.name}/${page + 1}`}>
              Next page →
            </a>
          )}
        </section>
      </main>
    </Page>
  );
}
