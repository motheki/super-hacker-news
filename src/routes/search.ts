import searchScript from "~/client/search.js?url";
import { SEARCH_CACHE } from "~/lib/cache";
import { readSearchParams, searchStories } from "~/lib/search";
import { rawTextElement } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { htmlResponse, notFound, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";
import { searchContent } from "~/views/search";

const SEARCH_SCRIPT = rawTextElement("script", "", { src: searchScript, type: "module" });

/** `/search`. The page renders from its URL, so it works without JavaScript. */
export async function searchRoute(url: URL) {
  const params = readSearchParams(url);
  if (params === null) return notFound();

  const headers = new Headers();
  let results: Awaited<ReturnType<typeof searchStories>>;
  const providerStart = performance.now();
  try {
    results = await searchStories(params);
  } catch {
    return unavailable();
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (results === null) return unavailable();

  const { query } = params;
  const body = layout(
    {
      canonical: "/search",
      description: "Search Hacker News stories.",
      head: SEARCH_SCRIPT,
      noindex: url.search.length > 0,
      path: url.pathname,
      title: query.length > 0 ? `Search: ${query}` : "Search",
    },
    searchContent(params, results),
  );

  return htmlResponse(body, { cache: SEARCH_CACHE, headers });
}
