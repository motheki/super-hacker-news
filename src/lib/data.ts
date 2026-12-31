import type { KVNamespace } from "void/cloudflare";
import { loadFrontPage } from "~/lib/front-page";
import { type CachePolicy, getFeedCache, getPostCache, USER_CACHE } from "~/lib/cache";
import { fetchTopicItems } from "~/lib/hacker-news";
import { RequestBudget } from "~/lib/hacker-news/budget";
import { getOfficialUser } from "~/lib/hacker-news/official";
import { fetchPostTarget } from "~/lib/hacker-news/post-loader";
import type { AvailableTopic } from "~/lib/topic";

// Distinguish absent resources from temporary provider failures.
export class DataMissingError extends Error {}

function snapshot<T>(value: T, policy: CachePolicy) {
  return { value, policy, fetchedAt: Date.now() };
}

export async function getTopicItems(topic: AvailableTopic, page: number, kv?: KVNamespace) {
  const live = () => fetchTopicItems(topic.value, page);
  if (kv && topic.name === "top" && page === 1) return loadFrontPage(kv, live);
  const items = await live();
  if (!items?.length) {
    if (page > 1) throw new DataMissingError();
    throw new Error("Empty first page");
  }
  return snapshot(items, getFeedCache(topic.name, page));
}

export async function getPostTarget(itemId: number, mode: "initial" | "verified" = "verified") {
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
  const user = await getOfficialUser(userName, new RequestBudget());
  if (!user) throw new DataMissingError();
  return snapshot(user, USER_CACHE);
}
