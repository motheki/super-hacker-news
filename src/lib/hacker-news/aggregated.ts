import { fetchJson } from "./client";
import { parseAggregatedPost, parseAggregatedTopics } from "./codec";
import type { RequestBudget } from "./budget";

const HACKER_WEB_APP = "https://api.hackerwebapp.com";
// Large archived threads can take several seconds and exceed the Firebase walk budget.
const POST_TIMEOUT_MS = 8_000;

export function getHackerWebTopics(topic: string, page: number, budget: RequestBudget) {
  return fetchJson(`${HACKER_WEB_APP}/${topic}?page=${page}`, parseAggregatedTopics, {
    budget,
    operation: "feed",
    // Switch to the official feed instead of waiting through a second slow attempt.
    timeoutMs: 2_000,
    retryCount: 0,
    provider: "hackerwebapp",
  });
}

export function getHackerWebPost(
  postId: number,
  budget: RequestBudget,
  signal: AbortSignal,
  timeoutMs = POST_TIMEOUT_MS,
) {
  return fetchJson(`${HACKER_WEB_APP}/item/${postId}`, parseAggregatedPost, {
    budget,
    operation: "post",
    provider: "hackerwebapp",
    retryCount: 0,
    timeoutMs,
    signal,
  });
}

export function getHnpwaPost(postId: number, budget: RequestBudget, signal: AbortSignal) {
  return fetchJson(`https://api.hnpwa.com/v0/item/${postId}.json`, parseAggregatedPost, {
    budget,
    operation: "post",
    provider: "hnpwa",
    retryCount: 0,
    timeoutMs: 1_500,
    signal,
  });
}
