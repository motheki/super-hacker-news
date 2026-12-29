import searchScript from "~/client/search.js?worker&url";
import { SEARCH_CACHE } from "~/lib/cache";
import { searchStories } from "~/lib/search";
import { readSearchParams } from "~/lib/search-params";
import { html } from "~/lib/template";
import { documentResponse } from "~/routes/document";
import { notFound } from "~/routes/respond";
import { layout } from "~/views/layout";
import { searchContent } from "~/views/search";

export function searchRoute(url: URL) {
  const params = readSearchParams(url.searchParams);
  if (!params) return notFound();
  return documentResponse(
    async () => {
      const value = await searchStories(params);
      if (!value) throw new Error("Search unavailable");
      return { value, policy: SEARCH_CACHE, fetchedAt: Date.now() };
    },
    (results) =>
      layout(
        {
          path: "/search",
          title: params.query ? `Search: ${params.query}` : "Search",
          description: "Search Hacker News stories.",
          noindex: url.search.length > 0,
          head: html`<script type="module" src="${searchScript}"></script>`,
        },
        searchContent(params, results),
      ),
  );
}
