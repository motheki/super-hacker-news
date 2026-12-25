import {
  SUGGEST_HITS,
  SUGGEST_MIN_LENGTH,
  type SearchResults,
  readSearchParams,
  searchStories,
} from "~/lib/search";
import { addServerTiming } from "~/lib/timing";
import { jsonResponse, notFound, unavailable } from "~/routes/respond";

const NO_RESULTS: SearchResults = { items: [], totalHits: 0, totalPages: 0 };

export async function suggestRoute(url: URL) {
  const params = readSearchParams(url);
  if (params === null) return notFound();
  const search = { ...params, page: 1, sort: "relevance" } as const;

  // Repeated queries can reuse the browser response for one minute.
  const headers = new Headers({
    "cache-control": "private, max-age=60",
    "x-robots-tag": "noindex",
  });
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

  return jsonResponse(results, { headers });
}
