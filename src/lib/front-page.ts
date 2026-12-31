import type { KVNamespace } from "void/cloudflare";
import { getFeedCache } from "./cache";
import { getHackerWebTopics } from "./hacker-news/aggregated";
import { RequestBudget } from "./hacker-news/budget";
import { parseAggregatedTopics } from "./hacker-news/codec";
import { within } from "./timing";
import type { TopicItem } from "./topic";
import { SITE_URL } from "./site";

const KEY = "top:v1";
const TTL = 240;
const MAX_WARM_POSTS = 4;

// Only the scheduled handler writes. Two-minute intervals cost at most 720
// scheduled writes per day regardless of traffic or the number of edge locations.
export async function refreshFrontPage(kv: KVNamespace, warm: (url: string) => Promise<Response>) {
  const items = await getHackerWebTopics("news", 1, new RequestBudget());
  if (!items?.length) throw new Error("Missing Top stories");
  const save = kv.put(KEY, JSON.stringify({ items, fetchedAt: Date.now() }), {
    expirationTtl: TTL,
  });
  // Use the same renderer cache as normal navigation. Drain each response so
  // the cache fill completes without buffering several large documents in JS.
  const popular = items.filter((item) => item.comments_count > 0).slice(0, MAX_WARM_POSTS);
  const reads = popular.map(async ({ id }) => {
    const response = await warm(`${SITE_URL}/post/${id}`);
    await response.body?.pipeTo(new WritableStream());
    if (!response.ok) throw new Error(`Warm returned ${response.status}`);
  });
  const [write, ...results] = await Promise.allSettled([save, ...reads]);
  if (write.status === "rejected") throw write.reason;
  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed) console.warn(JSON.stringify({ event: "hn.warm_failed", failed }));
}

async function readFrontPage(kv: KVNamespace) {
  const entry = await kv.get<{ items: unknown; fetchedAt: number }>(KEY, {
    type: "json",
    cacheTtl: 30,
  });
  if (!entry || !Number.isSafeInteger(entry.fetchedAt)) return null;
  const fetchedAt = Date.now();
  if (entry.fetchedAt > fetchedAt) return null;
  const policy = getFeedCache("top", 1);
  const remaining = TTL - Math.floor((fetchedAt - entry.fetchedAt) / 1000);
  if (remaining <= 0) return null;
  const value = parseAggregatedTopics(entry.items);
  if (!value) return null;
  return { value, fetchedAt, policy: { ...policy, maxAge: Math.min(remaining, policy.maxAge) } };
}

// A cold KV location must not turn a cache miss into two serial network waits.
export async function loadFrontPage(kv: KVNamespace, live: () => Promise<TopicItem[] | null>) {
  // Start the API after 40 ms, but let a late KV hit rescue an API error
  // for at most 600 ms from the start of the lookup.
  const cached = within(
    readFrontPage(kv).catch(() => null),
    600,
  );
  const first = await within(cached, 40);
  if (first) return first;

  const api = live().then((value) => {
    if (!value?.length) throw new Error("Empty Top feed");
    return { value, fetchedAt: Date.now(), policy: getFeedCache("top", 1) };
  });
  if (first === null) return api;
  return Promise.any([
    cached.then((entry) => {
      if (!entry) throw new Error("Top cache miss");
      return entry;
    }),
    api,
  ]);
}
