import searchScript from "~/client/search.js?raw";
import { SEARCH_CACHE } from "~/lib/cache";
import {
  HITS_PER_PAGE,
  MAX_QUERY_LENGTH,
  SEARCH_RANGES,
  readSearchParams,
  searchHref,
  searchStories,
} from "~/lib/search";
import { attrs, html, rawTextElement } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { htmlResponse, notFound, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";
import { feedItem } from "~/views/story";

const SEARCH_SCRIPT = rawTextElement("script", searchScript, { type: "module" });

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

  const { query, sort, range, page } = params;
  const hasPrevious = page > 1;
  const hasNext = page < results.totalPages;
  const resultLabel = `${results.totalHits.toLocaleString("en-US")} ${
    results.totalHits === 1 ? "result" : "results"
  }`;

  const body = layout(
    {
      canonical: "/search",
      description: "Search Hacker News stories.",
      head: SEARCH_SCRIPT,
      noindex: url.search.length > 0,
      path: url.pathname,
      title: query.length > 0 ? `Search: ${query}` : "Search",
    },
    html`<section class="search">
      <h1 class="visually-hidden">Search Hacker News</h1>
      <form action="/search" class="search-form" data-search-form method="get" role="search">
        <input${attrs({
          "aria-label": "Search Hacker News",
          autocapitalize: "off",
          autocomplete: "off",
          autofocus: query.length === 0,
          class: "search-input",
          enterkeyhint: "search",
          maxlength: MAX_QUERY_LENGTH,
          name: "q",
          placeholder: "Search Hacker News…",
          spellcheck: "false",
          type: "search",
          value: query,
        })}>
        <select aria-label="Time range" class="search-select" name="range">
          ${SEARCH_RANGES.map(
            (option) =>
              html`<option${attrs({ selected: option.value === range, value: option.value })}>
                ${option.label}
              </option>`,
          )}
        </select>
        <select aria-label="Sort by" class="search-select" name="sort">
          <option${attrs({ selected: sort === "relevance", value: "relevance" })}>Relevance</option>
          <option${attrs({ selected: sort === "date", value: "date" })}>Date</option>
        </select>
        <noscript><button class="search-submit" type="submit">Search</button></noscript>
      </form>

      ${
        results.items.length === 0
          ? html`<div class="search-empty">
              <p>No results${query.length > 0 && html` for “${query}”`}.</p>
              <p class="meta">
                Try <code>author:pg</code>, <code>points&gt;100</code>, <code>comments&gt;10</code>,
                <code>story:8863</code>, or <code>"an exact phrase"</code>.
              </p>
            </div>`
          : html`<p aria-live="polite" class="meta search-summary">
                ${resultLabel}${page > 1 && html` · page ${page}`}
              </p>
              <div class="feed">
                ${results.items.map((item, index) =>
                  feedItem(item, index + 1 + HITS_PER_PAGE * (page - 1)),
                )}
              </div>`
      }
      ${
        (hasPrevious || hasNext) &&
        html`<nav aria-label="Search pages" class="search-pages">
          ${
            hasPrevious &&
            html`<a class="more-link text-link" href="${searchHref({ ...params, page: page - 1 })}">
              ← Previous
            </a>`
          }
          ${
            hasNext &&
            html`<a class="more-link text-link" href="${searchHref({ ...params, page: page + 1 })}">
              More…
            </a>`
          }
        </nav>`
      }
    </section>`,
  );

  return htmlResponse(body, { cache: SEARCH_CACHE, headers });
}
