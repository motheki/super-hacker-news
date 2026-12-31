import { ok, strictEqual } from "node:assert";
import { test } from "node:test";
import {
  EDGE_CACHE_HEADER,
  getFeedCache,
  getPostCache,
  remainingCache,
  SEARCH_CACHE,
  setCacheHeaders,
} from "../src/lib/cache";
import { canonicalRoute } from "../src/lib/route";

void test("feed lifetimes follow the rate of change", () => {
  const top = getFeedCache("top", 1).maxAge;
  ok(getFeedCache("new", 1).maxAge < top && top < getFeedCache("top", 2).maxAge);
});

void test("a KV hit caps both browser and edge freshness at the original expiry", () => {
  const data = { policy: getFeedCache("top", 1), fetchedAt: 1_000 };
  const headers = new Headers();
  setCacheHeaders(headers, remainingCache(data, 59_000), 15);
  strictEqual(headers.get("cache-control"), "public, max-age=2");
  strictEqual(
    headers.get(EDGE_CACHE_HEADER),
    "public, max-age=2, stale-while-revalidate=120, stale-if-error=300",
  );
  strictEqual(remainingCache(data, 65_000).maxAge, 0);
});

void test("discussion freshness changes at one and thirty days", () => {
  const day = 86_400;
  strictEqual(getPostCache(0, day - 1).maxAge, 120);
  strictEqual(getPostCache(0, day).maxAge, 300);
  strictEqual(getPostCache(0, 30 * day).maxAge, 3600);
  strictEqual(getPostCache(0, 30 * day, true).maxAge, 90);
});

void test("search documents and fragments share edge freshness but differ in the browser", () => {
  const headers = new Headers();
  setCacheHeaders(headers, SEARCH_CACHE, 15);
  strictEqual(headers.get("cache-control"), "public, max-age=15");
  const edge = headers.get(EDGE_CACHE_HEADER);
  strictEqual(edge, "public, max-age=60, stale-while-revalidate=30, stale-if-error=300");
  setCacheHeaders(headers, SEARCH_CACHE);
  strictEqual(headers.get("cache-control"), "public, max-age=60");
  strictEqual(headers.get(EDGE_CACHE_HEADER), edge);
});

void test("search keys keep meaningful filters and leave invalid pages for the route to reject", () => {
  const canonical = (path: string) => canonicalRoute(new URL(path, "https://superhn.org"));
  strictEqual(
    canonical("/search?range=all&q=%20new%20york%20&sort=relevance&page=1"),
    "/search?q=new+york",
  );
  strictEqual(
    canonical("/search?range=day&page=2&sort=date&q=js"),
    "/search?q=js&sort=date&range=day&page=2",
  );
  strictEqual(
    canonical("/search/suggest?q=js&sort=date&page=2&range=day"),
    "/search/suggest?q=js&range=day",
  );
  strictEqual(canonical("/search?q=js&sort=date&range=day&page=2"), null);
  strictEqual(canonical("/search?q=js&page=0"), null);
});

void test("a browser can reuse feed and discussion HTML during background refresh", () => {
  const headers = new Headers();
  for (const [policy, refresh] of [
    [getFeedCache("top", 1), 30],
    [getFeedCache("ask", 1), 60],
    [getPostCache(0, 0, true), 60],
    [getPostCache(0, 0), 90],
  ] as const) {
    setCacheHeaders(headers, policy, 30);
    strictEqual(
      headers.get("cache-control"),
      `public, max-age=30, stale-while-revalidate=${refresh}`,
    );
  }
  setCacheHeaders(headers, getFeedCache("new", 1), 30);
  strictEqual(headers.get("cache-control"), "public, max-age=20");
});
