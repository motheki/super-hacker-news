import { notFound } from "next/navigation";
import { remainingCache } from "~/lib/cache";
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

  const data = await loadPageData(() => getTopicItems(topic, page));
  if (data === undefined) return <Unavailable />;
  const items = data.value;
  cachePage(remainingCache(data));
  return (
    <Page
      canonical={`/${topic.name}${page > 1 ? `/${page}` : ""}`}
      title={topic.name === "top" ? undefined : topic.title}
    >
      <main id="content">
        <section>
          <h1 className="visually-hidden">{topic.title}</h1>
          <StoryList items={items} offset={ITEMS_PER_PAGE * (page - 1)} />
          {page < MAX_FEED_PAGE && (
            <a className="more-link text-link" data-prefetch="" href={`/${topic.name}/${page + 1}`}>
              Next page →
            </a>
          )}
        </section>
      </main>
    </Page>
  );
}
