import { type SearchParams, searchHref } from "~/lib/search-params";
import { type SearchItem, type SearchResults, formatResultCount } from "~/lib/search";
import { attrs, html } from "~/lib/template";
import { storyStats, storyTitle } from "~/views/story";

function paletteOption(item: SearchItem) {
  const { domain, id, user } = item;

  return html`<a${attrs({
    class: "palette-option",
    "data-prefetch": true,
    href: `/post/${id}`,
    id: `palette-option-${id}`,
    role: "option",
    tabindex: -1,
  })}>
    <span class="palette-option-title">${storyTitle(item)}</span>
    ${
      (domain || user) &&
      html`<span class="meta story-source">
        ${domain && html`<span class="domain">${domain}</span>`}
        ${user && html`<span>by ${user}</span>`}
      </span>`
    }
    ${storyStats(item)}
  </a>`;
}

/**
 * The palette's results, fetched by the palette: one option per story, then a link to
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
