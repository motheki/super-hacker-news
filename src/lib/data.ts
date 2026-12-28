import "server-only";
import { cacheLife } from "next/cache";
import {
  type CachePolicy,
  getFeedCache,
  getPostCache,
  SITEMAP_CACHE,
  USER_CACHE,
} from "~/lib/cache";
import { fetchTopicItems } from "~/lib/hacker-news";
import { RequestBudget } from "~/lib/hacker-news/budget";
import { getOfficialBestStoryIds, getOfficialUser } from "~/lib/hacker-news/official";
import { fetchPostTarget } from "~/lib/hacker-news/post-loader";
import type { AvailableTopic } from "~/lib/topic";

// Throw misses so the shared data cache never stores a negative lookup.
export class DataMissingError extends Error {}

function snapshot<T>(value: T, policy: CachePolicy) {
  // Refresh near the end of the fresh window. Only the response cache can
  // serve stale documents beyond it, including during an upstream outage.
  cacheLife({ stale: 0, revalidate: Math.floor(policy.maxAge * 0.8), expire: policy.maxAge });
  return { value, policy, fetchedAt: Date.now() };
}

export async function getTopicItems(topic: AvailableTopic, page: number) {
  "use cache: remote";
  const items = await fetchTopicItems(topic.value, page);
  if (!items?.length) {
    if (page > 1) throw new DataMissingError();
    throw new Error("Empty first page");
  }
  return snapshot(items, getFeedCache(topic.name, page));
}

// Include the loading mode in the remote key. A shortcut must never verify itself.
export async function getPostTarget(itemId: number, mode: "initial" | "verified" = "verified") {
  "use cache: remote";
  const target = await fetchPostTarget(itemId, new RequestBudget(), mode);
  if (!target) throw new DataMissingError();
  const policy =
    target.kind === "post"
      ? getPostCache(
          target.post.time,
          Math.floor(Date.now() / 1_000),
          "needsVerification" in target || target.post.commentsLagging,
        )
      : USER_CACHE;
  return snapshot(target, policy);
}

export async function getUser(userName: string) {
  "use cache: remote";
  const user = await getOfficialUser(userName, new RequestBudget());
  if (!user) throw new DataMissingError();
  return snapshot(user, USER_CACHE);
}

export async function getBestStoryIds() {
  "use cache: remote";
  const ids = await getOfficialBestStoryIds(new RequestBudget());
  if (!ids?.length) throw new Error("Missing best stories");
  return snapshot(ids, SITEMAP_CACHE);
}
