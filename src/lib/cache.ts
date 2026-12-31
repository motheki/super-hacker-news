const ACTIVE_POST_SECONDS = 86_400;
const ARCHIVED_POST_SECONDS = 30 * ACTIVE_POST_SECONDS;

/** Edge cache lifetime in seconds: fresh for `maxAge`, then served stale for `swr` while revalidating. */
export interface CachePolicy {
  readonly maxAge: number;
  readonly swr: number;
  readonly browserSwr?: number;
  readonly browserMaxAge?: number;
}

/**
 * Cloudflare's Worker cache reads this header in preference to Cache-Control,
 * so the edge and browsers can keep different lifetimes.
 */
export const EDGE_CACHE_HEADER = "cloudflare-cdn-cache-control";
export const NO_STORE = "no-store";

/** New changes most frequently. */
export function getFeedCache(topic: string, page: number): CachePolicy {
  if (topic === "top" && page === 1) return { maxAge: 60, swr: 120, browserSwr: 30 };
  if (topic === "new") return { maxAge: 20, swr: 40 };
  return { maxAge: 90, swr: 120, browserSwr: 60 };
}

export const SEARCH_CACHE: CachePolicy = { maxAge: 60, swr: 30, browserMaxAge: 15 };
export const USER_CACHE: CachePolicy = { maxAge: 300, swr: 60, browserMaxAge: 15 };
export const SITEMAP_CACHE: CachePolicy = { maxAge: 3_600, swr: 86_400 };
/** For responses that only change with a deploy. Cached entries are not reused across Worker versions. */
export const STATIC_CACHE: CachePolicy = { maxAge: 86_400, swr: 86_400 };

const ACTIVE_POST_CACHE: CachePolicy = { maxAge: 120, swr: 180, browserSwr: 90 };
const SETTLED_POST_CACHE: CachePolicy = { maxAge: 300, swr: 600, browserSwr: 240 };
const ARCHIVED_POST_CACHE: CachePolicy = { maxAge: 3_600, swr: 3_600, browserSwr: 600 };

/** A KV hit must not restart the freshness window at the edge. */
export function remainingCache(
  { policy, fetchedAt }: { policy: CachePolicy; fetchedAt: number },
  now = Date.now(),
): CachePolicy {
  const age = Math.max(0, Math.floor((now - fetchedAt) / 1000));
  return { ...policy, maxAge: Math.max(0, policy.maxAge - age) };
}

/** Documents use a short browser lifetime. Fragments and metadata can use the full TTL. */
export function setCacheHeaders(
  headers: Headers,
  { maxAge, swr, browserSwr = 0 }: CachePolicy,
  browserMaxAge = maxAge,
) {
  const fresh = Math.min(browserMaxAge, maxAge);
  // A browser can refresh a page in the background only while the
  // underlying snapshot is still fresh. Leave stale data to Workers Cache.
  const refresh = Math.min(browserSwr, maxAge - fresh);
  headers.set(
    "cache-control",
    `public, max-age=${fresh}` + (refresh > 0 ? `, stale-while-revalidate=${refresh}` : ""),
  );
  headers.set(
    EDGE_CACHE_HEADER,
    `public, max-age=${maxAge}, stale-while-revalidate=${swr}, stale-if-error=300`,
  );
}

export function getPostCache(postTime: number, now: number, commentsLagging = false): CachePolicy {
  if (commentsLagging) return { maxAge: 90, swr: 120, browserSwr: 60 };
  const age = Math.max(0, now - postTime);
  if (age < ACTIVE_POST_SECONDS) return ACTIVE_POST_CACHE;
  if (age < ARCHIVED_POST_SECONDS) return SETTLED_POST_CACHE;

  return ARCHIVED_POST_CACHE;
}
