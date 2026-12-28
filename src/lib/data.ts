import "server-only";
import {
  fetchBestStoryIds,
  fetchItemReference,
  fetchPost,
  fetchTopicItems,
  fetchUser,
} from "~/lib/hacker-news";
import { RequestBudget } from "~/lib/hacker-news/budget";
import { officialProvider } from "~/lib/hacker-news/official";
import { PostUnavailableError } from "~/lib/hacker-news/post-loader";
import { resolvePostTarget } from "~/lib/post-target";

export class DataUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DataUnavailableError";
  }
}

function durationSince(start: number) {
  return Math.round((performance.now() - start) * 10) / 10;
}

function logPostLoad(postId: number, providerDurationMs: number, commentsCount: number | null) {
  console.info(
    JSON.stringify({
      commentsCount,
      event: "hn.post_load",
      postId,
      providerDurationMs,
      source: "providers",
    }),
  );
}

export async function getTopicItems(topic: string, page: number, scheduled = false) {
  try {
    if (scheduled) {
      const items = await officialProvider.getTopics(topic, page, new RequestBudget());
      if (!items?.length) throw new Error("No stories in official feed");
      return items;
    }
    return await fetchTopicItems(topic, page);
  } catch (error) {
    throw new DataUnavailableError("The feed providers are unavailable", {
      cause: error,
    });
  }
}

export async function getPostTarget(itemId: number, scheduled = false) {
  const start = performance.now();
  const budget = new RequestBudget();
  const loadItem = async (currentId: number) => {
    try {
      return await fetchItemReference(currentId, budget);
    } catch (error) {
      // Parent walks use the official API, so a failed lookup is an outage.
      throw new DataUnavailableError("The item provider is unavailable", {
        cause: error,
      });
    }
  };

  try {
    const target = await resolvePostTarget(itemId, loadItem, (currentId) =>
      fetchPost(currentId, budget, scheduled),
    );
    logPostLoad(
      target.kind === "post" ? target.post.id : target.kind === "redirect" ? target.rootId : itemId,
      durationSince(start),
      target.kind === "post" ? target.post.comments_count : null,
    );

    return target;
  } catch (error) {
    logPostLoad(itemId, durationSince(start), null);
    if (error instanceof PostUnavailableError) {
      throw new DataUnavailableError("The post providers are unavailable", {
        cause: error,
      });
    }

    throw error;
  }
}

export async function getUser(userName: string) {
  try {
    return await fetchUser(userName);
  } catch (error) {
    throw new DataUnavailableError("The user providers are unavailable", {
      cause: error,
    });
  }
}

export function getBestStoryIds() {
  return fetchBestStoryIds();
}
