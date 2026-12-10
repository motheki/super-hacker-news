import {
  MAX_QUERY_LENGTH,
  SEARCH_RANGES,
  SUGGEST_MIN_LENGTH,
  type SearchItem,
  type SearchParams,
  type SearchResults,
  formatResultCount,
  searchHref,
} from "~/lib/search";
import { attrs, html } from "~/lib/template";
import { storyDomain, storyTitle } from "~/views/story";

export const searchIcon = (size: number) =>
  html`<svg
    aria-hidden="true"
    class="icon-stroke"
    height="${size}"
    viewBox="0 0 24 24"
    width="${size}"
  >
    <circle cx="10.5" cy="10.5" r="6.5"></circle>
    <path d="m15.5 15.5 5 5"></path>
  </svg>`;

/**
 * The search palette: a modal dialog that floats above every page. It is opened and filled by
 * src/client/palette.js; without JavaScript the header's search link opens /search instead.
 */
export function palette() {
  return html`<dialog${attrs({
    "aria-label": "Search Hacker News",
    class: "palette",
    "data-min-length": SUGGEST_MIN_LENGTH,
  })}>
    <div class="palette-panel">
      <form action="/search" role="search">
        <div class="palette-field">
          ${searchIcon(20)}
          <input${attrs({
            "aria-autocomplete": "list",
            "aria-controls": "palette-list",
            "aria-expanded": "true",
            "aria-label": "Search Hacker News",
            autocapitalize: "off",
            autocomplete: "off",
            autocorrect: "off",
            autofocus: true,
            class: "palette-input",
            enterkeyhint: "search",
            maxlength: MAX_QUERY_LENGTH,
            name: "q",
            placeholder: "Search Hacker News…",
            role: "combobox",
            spellcheck: "false",
            type: "text",
          })}>
          <button aria-label="Close search" class="palette-close" type="button">
            <kbd>esc</kbd><span>Close</span>
          </button>
        </div>
        <div class="palette-bar">
          <fieldset class="segmented">
            <legend class="visually-hidden">Time range</legend>
            ${SEARCH_RANGES.map(
              ({ short, value }) =>
                html`<label class="segmented-item">
                  <input${attrs({ checked: value === "all", name: "range", type: "radio", value })}>
                  <span>${short}</span>
                </label>`,
            )}
          </fieldset>
          <p class="palette-status" role="status"></p>
        </div>
      </form>
      <p class="palette-hint">
        Narrow a search with <code>author:pg</code>, <code>points&gt;100</code>, or
        <code>"an exact phrase"</code>.
      </p>
      <div aria-label="Stories" class="palette-list" id="palette-list" role="listbox"></div>
    </div>
  </dialog>`;
}

function paletteOption(item: SearchItem) {
  const { comments_count: comments, id, points, user } = item;

  return html`<a${attrs({
    class: "palette-option",
    "data-prefetch": true,
    href: `/post/${id}`,
    id: `palette-option-${id}`,
    role: "option",
    tabindex: -1,
  })}>
    <span class="palette-option-title">${storyTitle(item)}${storyDomain(item.domain)}</span>
    <span class="meta palette-option-meta">
      ${user != null && user.length > 0 && html`<span>${user}</span>`}
      ${points != null && html`<span>${points} ${points === 1 ? "point" : "points"}</span>`}
      <span>${comments} ${comments === 1 ? "comment" : "comments"}</span>
      <span>${item.time_ago}</span>
    </span>
  </a>`;
}

/**
 * The palette's results, fetched by src/client/palette.js: one option per story, then a link to
 * every result when there are more. `data-status` is the line shown beside the time range.
 */
export function paletteResults(params: SearchParams, { items, totalHits }: SearchResults) {
  const count = formatResultCount(totalHits);

  return html`<div data-status="${totalHits === 0 ? "No results" : count}">
    ${items.map(paletteOption)}
    ${
      totalHits > items.length &&
      html`<a${attrs({
        class: "palette-option",
        "data-prefetch": true,
        href: searchHref({ query: params.query, range: params.range }),
        id: "palette-option-all",
        role: "option",
        tabindex: -1,
      })}>
        <span>All ${count}</span>
      </a>`
    }
  </div>`.value;
}
