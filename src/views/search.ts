import {
  HITS_PER_PAGE,
  MAX_QUERY_LENGTH,
  SEARCH_RANGES,
  searchHref,
  type SearchParams,
} from "~/lib/search-params";
import { formatResultCount, type SearchResults } from "~/lib/search";
import { attrs, html } from "~/lib/template";
import { feedItem } from "~/views/story";

export function searchContent(params: SearchParams, results: SearchResults) {
  const { query, sort, range, page } = params;
  const hasPrevious = page > 1;
  const hasNext = page < results.totalPages;

  return html`<section class="search">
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
                ${formatResultCount(results.totalHits)}${page > 1 && html` · page ${page}`}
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
    </section>`;
}
