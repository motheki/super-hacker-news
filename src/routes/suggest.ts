import { SUGGEST_MIN_LENGTH, readSearchParams } from "~/lib/search-params";
import { SEARCH_CACHE } from "~/lib/cache";
import { SUGGEST_HITS, type SearchResults, searchStories } from "~/lib/search";
import { addServerTiming } from "~/lib/timing";
import { cachedResponse, notFound, unavailable } from "~/routes/respond";
import { paletteResults } from "~/views/palette";

const NO_RESULTS: SearchResults = { items: [], totalHits: 0, totalPages: 0 };

/**
 * `/search/suggest`: the first few stories for a query, as the HTML fragment the search palette
 * lists. Only `q` and `range` are read; the palette has no sort or pages.
 */
export async function suggestRoute(url: URL) {
  const params = readSearchParams(url.searchParams);
  if (params === null) return notFound();
  const search = { ...params, page: 1, sort: "relevance" } as const;

  const headers = new Headers({ "x-robots-tag": "noindex" });
  let results: SearchResults | null = NO_RESULTS;
  if (search.query.length >= SUGGEST_MIN_LENGTH) {
    const providerStart = performance.now();
    try {
      results = await searchStories(search, SUGGEST_HITS);
    } catch {
      return unavailable();
    } finally {
      addServerTiming(headers, "provider", performance.now() - providerStart);
    }
    if (results === null) return unavailable();
  }

  return cachedResponse(
    paletteResults(search, results),
    "text/html; charset=utf-8",
    SEARCH_CACHE,
    headers,
  );
}
