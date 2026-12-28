import { notFound } from "next/navigation";
import { SearchForm } from "~/client/search";
import { SEARCH_CACHE } from "~/lib/cache";
import { cachePage, loadPageData, markUnavailable } from "~/lib/page-response";
import { searchStories } from "~/lib/search";
import { readSearchParams } from "~/lib/search-params";
import { Page } from "~/views/page";
import { SearchResults } from "~/views/search";

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined && key !== "_rsc") search.set(key, first);
  }
  const params = readSearchParams(search);
  if (!params) notFound();
  const results = await loadPageData(() => searchStories(params).catch(() => null));
  if (!results) markUnavailable();
  else cachePage(SEARCH_CACHE);

  const { query, range, sort } = params;
  return (
    <Page
      canonical="/search"
      title={query ? `Search: ${query}` : "Search"}
      description="Search Hacker News stories."
      noindex={search.size > 0}
    >
      <main id="content">
        <section className="search">
          <h1 className="visually-hidden">Search Hacker News</h1>
          <SearchForm query={query} range={range} sort={sort}>
            {results ? (
              <SearchResults params={params} results={results} />
            ) : (
              <p role="alert">Search is unavailable. Press Enter to retry.</p>
            )}
          </SearchForm>
        </section>
      </main>
    </Page>
  );
}
