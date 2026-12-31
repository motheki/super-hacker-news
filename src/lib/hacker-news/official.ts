import type { Post } from "~/lib/post";
import type { TopicItem } from "~/lib/topic";
import type { User } from "~/lib/user";
import { fetchJson } from "./client";
import {
  parseNumberArray,
  parseOfficialItem,
  parseOfficialUser,
  toOfficialPost,
  toOfficialTopic,
  toOfficialUser,
  type OfficialItem,
} from "./codec";
import type { RequestBudget } from "./budget";
import { loadDescendants } from "./tree";

const OFFICIAL_API = "https://hacker-news.firebaseio.com/v0";
const ITEMS_PER_PAGE = 30;
const ITEM_BATCH_SIZE = 30;

const FEED_NAMES: Readonly<Record<string, string>> = {
  ask: "askstories",
  newest: "newstories",
  news: "topstories",
  show: "showstories",
};

function nowSeconds() {
  return Math.floor(Date.now() / 1_000);
}

export async function getOfficialItem(
  itemId: number,
  budget: RequestBudget,
  signal?: AbortSignal,
  retryCount?: number,
) {
  return fetchJson(
    `${OFFICIAL_API}/item/${itemId}.json`,
    (value) => {
      if (value === null) return null;
      const item = parseOfficialItem(value);
      if (item?.id !== itemId) throw new Error("Invalid Firebase item");
      return item;
    },
    {
      budget,
      operation: "item",
      signal,
      retryCount,
      provider: "official",
    },
  );
}

async function getOfficialFeedIds(topic: string, budget: RequestBudget) {
  const feed = FEED_NAMES[topic];
  if (feed === undefined) return null;

  return fetchJson(`${OFFICIAL_API}/${feed}.json`, parseNumberArray, {
    budget,
    operation: "feed-ids",
    provider: "official",
  });
}

async function getOfficialItems(ids: readonly number[], budget: RequestBudget) {
  const items: OfficialItem[] = [];

  for (let start = 0; start < ids.length; start += ITEM_BATCH_SIZE) {
    const batch = ids.slice(start, start + ITEM_BATCH_SIZE);
    const loaded = await Promise.all(batch.map((itemId) => getOfficialItem(itemId, budget)));

    for (const item of loaded) {
      if (item === null) throw new Error("Incomplete Firebase feed");
      items.push(item);
    }
  }

  return items;
}

export async function getOfficialTopics(
  topic: string,
  page: number,
  budget: RequestBudget,
): Promise<TopicItem[]> {
  const ids = await getOfficialFeedIds(topic, budget);
  if (!ids?.length) throw new Error("Invalid Firebase feed");

  const start = ITEMS_PER_PAGE * (page - 1);
  const pageIds = ids.slice(start, start + ITEMS_PER_PAGE);
  const items = await getOfficialItems(pageIds, budget);
  const now = nowSeconds();

  const topics: TopicItem[] = [];
  for (const item of items) {
    if (item.deleted || item.dead) continue;
    const topicItem = toOfficialTopic(item, now);
    if (!topicItem) throw new Error("Invalid Firebase story");
    topics.push(topicItem);
  }

  return topics;
}

export async function getOfficialPost(
  root: OfficialItem,
  budget: RequestBudget,
  signal: AbortSignal,
  removed: Set<number>,
): Promise<Post | null> {
  const items = await loadDescendants(root, async (id) => {
    const item = await getOfficialItem(id, budget, signal);
    if (item?.dead || item?.deleted) removed.add(id);
    return item;
  });
  return toOfficialPost(root, items, nowSeconds());
}

export function getOfficialPostSummary(root: OfficialItem) {
  return toOfficialPost(root, new Map(), nowSeconds());
}

export async function getOfficialUser(
  userName: string,
  budget: RequestBudget,
): Promise<User | null> {
  const user = await fetchJson(
    `${OFFICIAL_API}/user/${encodeURIComponent(userName)}.json`,
    (value) => {
      if (value === null) return null;
      const user = parseOfficialUser(value);
      if (user?.id !== userName) throw new Error("Invalid Firebase profile");
      return user;
    },
    {
      budget,
      operation: "user",
      provider: "official",
    },
  );

  return user === null ? null : toOfficialUser(user, nowSeconds());
}

export function getOfficialBestStoryIds(budget: RequestBudget) {
  return fetchJson(`${OFFICIAL_API}/beststories.json`, parseNumberArray, {
    budget,
    operation: "best-story-ids",
    provider: "official",
  });
}
