import { env, waitUntil } from "cloudflare:workers";
import { aggregatedProvider } from "./aggregated";
import { getAlgoliaPost } from "./algolia";
import { RequestBudget } from "./budget";
import { preferPrimary } from "./client";
import { fetchFrontPage, readFrontPage } from "./front-page";
import {
  getOfficialBestStoryIds,
  getOfficialItemReference,
  getOfficialPost,
  getOfficialPostRoot,
  getOfficialPostSummary,
  officialProvider,
} from "./official";
import { fetchPool } from "./pool";
import { loadPost, type PostSelectionMetric } from "./post-loader";
import { withPostCache } from "./post-cache";

function reportPostSelection(metric: PostSelectionMetric) {
  console.info(JSON.stringify({ event: "hn.post_selection", ...metric }));
}

export async function fetchTopicItems(topic: string, page: number, budget = new RequestBudget()) {
  const start = performance.now();
  let provider = topic === "pool" ? "hnrss" : "hackerwebapp";
  try {
    if (topic === "pool") return page === 1 ? await fetchPool(budget) : null;
    const loadFeed = () =>
      preferPrimary(
        "feed",
        () => {
          provider = "hackerwebapp";
          return aggregatedProvider.getTopics(topic, page, budget);
        },
        () => {
          provider = "official";
          return officialProvider.getTopics(topic, page, budget);
        },
      );
    if (topic !== "news" || page !== 1) return await loadFeed();
    const snapshot = await readFrontPage(env.FRONT_PAGE);
    if (snapshot) {
      provider = "kv";
      return snapshot;
    }
    provider = "hn";
    return await preferPrimary("front-page", () => fetchFrontPage(budget), loadFeed);
  } finally {
    console.info(
      JSON.stringify({
        event: "hn.feed_load",
        topic,
        page,
        provider,
        durationMs: performance.now() - start,
        ...budget.snapshot(),
      }),
    );
  }
}

export async function fetchPost(postId: number, budget = new RequestBudget()) {
  return withPostCache(
    postId,
    () =>
      loadPost(postId, {
        canLoadOfficial: (root) => {
          const descendants = root.descendants;
          return descendants === undefined || budget.canTake(descendants, 1);
        },
        getAggregated: (signal) => aggregatedProvider.getPost(postId, budget, signal),
        getBudget: () => budget.snapshot(),
        getOfficialPost: (root) => getOfficialPost(root, budget),
        getOfficialRoot: (signal) => getOfficialPostRoot(postId, budget, signal),
        getOfficialSummary: getOfficialPostSummary,
        getSecondary: (signal) => getAlgoliaPost(postId, budget, signal),
        report: reportPostSelection,
      }),
    { waitUntil },
  );
}

export async function fetchItemReference(itemId: number, budget = new RequestBudget()) {
  return getOfficialItemReference(itemId, budget);
}

export async function fetchUser(userName: string, budget = new RequestBudget()) {
  return preferPrimary(
    "user",
    () => aggregatedProvider.getUser(userName, budget),
    () => officialProvider.getUser(userName, budget),
  );
}

export async function fetchBestStoryIds(budget = new RequestBudget()) {
  return getOfficialBestStoryIds(budget);
}
