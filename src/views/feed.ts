import { MAX_FEED_PAGE } from "~/lib/route";
import { html } from "~/lib/template";
import type { AvailableTopic, TopicItem } from "~/lib/topic";
import { feedItem } from "~/views/story";

const ITEMS_PER_PAGE = 30;

export function feedContent(topic: AvailableTopic, page: number, items: readonly TopicItem[]) {
  return html`<section>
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
  </section>`;
}
