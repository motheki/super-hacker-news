import { fetchJson } from "./client";
import { parseAggregatedPost, parseAggregatedTopics, parseAggregatedUser } from "./codec";
import type { ContentProvider } from "./provider";
import type { RequestBudget } from "./budget";

const HACKER_WEB_APP = "https://api.hackerwebapp.com";
const HNPWA = "https://api.hnpwa.com/v0";
const POST_TIMEOUT_MS = 3_000;

function getTopics(topic: string, page: number, budget: RequestBudget) {
  return fetchJson(`${HACKER_WEB_APP}/${topic}?page=${page}.json`, parseAggregatedTopics, {
    budget,
    operation: "feed",
    // Switch to the official feed instead of waiting through a second slow attempt.
    timeoutMs: 2_000,
    retryCount: 0,
    provider: "hackerwebapp",
  });
}

function getPost(postId: number, budget: RequestBudget, signal?: AbortSignal) {
  return fetchJson(`${HACKER_WEB_APP}/item/${postId}`, parseAggregatedPost, {
    budget,
    operation: "post",
    provider: "hackerwebapp",
    retryCount: 0,
    timeoutMs: POST_TIMEOUT_MS,
    signal,
  });
}

function getUser(userName: string, budget: RequestBudget) {
  return fetchJson(`${HNPWA}/user/${encodeURIComponent(userName)}.json`, parseAggregatedUser, {
    budget,
    operation: "user",
    provider: "hnpwa",
  });
}

export const aggregatedProvider = {
  getPost,
  getTopics,
  getUser,
} satisfies ContentProvider;
