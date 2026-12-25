const ACTIVE_POST_SECONDS = 86_400;
const ARCHIVED_POST_SECONDS = 30 * ACTIVE_POST_SECONDS;
const BROWSER_MAX_AGE_SECONDS = 15;

/** Edge cache lifetime in seconds: fresh for `maxAge`, then served stale for `swr` while revalidating. */
export interface CachePolicy {
  readonly maxAge: number;
  readonly swr: number;
}

/**
 * Cloudflare's Worker cache reads this header in preference to Cache-Control,
 * so the edge and browsers can keep different lifetimes.
 */
export const EDGE_CACHE_HEADER = "cloudflare-cdn-cache-control";
export const NO_STORE = "no-store";

/** New moves quickly. Pool already uses a five-minute upstream cache. */
export function getFeedCache(topic: string, page: number): CachePolicy {
  if (topic === "top" && page === 1) return { maxAge: 15, swr: 15 };
  if (topic === "new") return { maxAge: 60, swr: 300 };
  if (topic === "pool") return { maxAge: 300, swr: 300 };
  return { maxAge: 120, swr: 300 };
}

export const SEARCH_CACHE: CachePolicy = { maxAge: 60, swr: 300 };
export const USER_CACHE: CachePolicy = { maxAge: 900, swr: 3_600 };
export const SITEMAP_CACHE: CachePolicy = { maxAge: 3_600, swr: 86_400 };
/** For responses that only change with a deploy. Cached entries are not reused across Worker versions. */
export const STATIC_CACHE: CachePolicy = { maxAge: 86_400, swr: 86_400 };

const ACTIVE_POST_CACHE: CachePolicy = { maxAge: 60, swr: 240 };
const SETTLED_POST_CACHE: CachePolicy = { maxAge: 300, swr: 3_600 };
const ARCHIVED_POST_CACHE: CachePolicy = { maxAge: 3_600, swr: 86_400 };

export const HTML_CACHE_CONTROL = `public, max-age=${BROWSER_MAX_AGE_SECONDS}` as const;

export const edgeCacheControl = ({ maxAge, swr }: CachePolicy) =>
  `public, max-age=${maxAge}, stale-while-revalidate=${swr}`;

export function getPostCache(postTime: number, now: number): CachePolicy {
  const age = Math.max(0, now - postTime);
  if (age < ACTIVE_POST_SECONDS) return ACTIVE_POST_CACHE;
  if (age < ARCHIVED_POST_SECONDS) return SETTLED_POST_CACHE;

  return ARCHIVED_POST_CACHE;
}
