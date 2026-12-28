import { type SearchParams, searchHref, HITS_PER_PAGE } from "~/lib/search-params";
import { formatResultCount, type SearchResults as Results } from "~/lib/search";
import { StoryList } from "./story-list";

export function SearchResults({ params, results }: { params: SearchParams; results: Results }) {
  const { query, page } = params;
  const hasPrevious = page > 1;
  const hasNext = page < results.totalPages;

  return (
    <>
      {results.items.length === 0 ? (
        <div className="search-empty">
          <p>No results{query && ` for “${query}”`}.</p>
          <p className="meta">
            Try <code>author:pg</code>, <code>points&gt;100</code>, <code>comments&gt;10</code>,{" "}
            <code>story:8863</code>, or <code>"an exact phrase"</code>.
          </p>
        </div>
      ) : (
        <>
          <p aria-live="polite" className="meta search-summary">
            {formatResultCount(results.totalHits)}
            {page > 1 && ` · page ${page}`}
          </p>
          <StoryList items={results.items} offset={HITS_PER_PAGE * (page - 1)} />
        </>
      )}
      {(hasPrevious || hasNext) && (
        <nav aria-label="Search pages" className="search-pages">
          {hasPrevious && (
            <a className="more-link text-link" href={searchHref({ ...params, page: page - 1 })}>
              ← Previous
            </a>
          )}
          {hasNext && (
            <a className="more-link text-link" href={searchHref({ ...params, page: page + 1 })}>
              More…
            </a>
          )}
        </nav>
      )}
    </>
  );
}
