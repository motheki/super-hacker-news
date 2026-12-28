export const HITS_PER_PAGE = 30;
export const MAX_SEARCH_PAGE = Math.ceil(1_000 / HITS_PER_PAGE);
export const SUGGEST_MIN_LENGTH = 2;
export const MAX_QUERY_LENGTH = 200;

export const SEARCH_SORTS = ["relevance", "date"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/** `short` labels the range where space is tight, as in the search palette. */
export const SEARCH_RANGES = [
  { value: "all", label: "All time", short: "All", seconds: 0 },
  { value: "day", label: "Past 24 hours", short: "Day", seconds: 86_400 },
  { value: "week", label: "Past week", short: "Week", seconds: 7 * 86_400 },
  { value: "month", label: "Past month", short: "Month", seconds: 30 * 86_400 },
  { value: "year", label: "Past year", short: "Year", seconds: 365 * 86_400 },
] as const;
export type SearchRange = (typeof SEARCH_RANGES)[number]["value"];

export interface SearchParams {
  readonly query: string;
  readonly sort: SearchSort;
  readonly range: SearchRange;
  /** One-based page number. */
  readonly page: number;
}

const isSearchSort = (value: string): value is SearchSort =>
  (SEARCH_SORTS as readonly string[]).includes(value);

const isSearchRange = (value: string): value is SearchRange =>
  SEARCH_RANGES.some((range) => range.value === value);

/** Read search state from a URL, falling back to defaults for anything unknown. */
export function readSearchParams(params: URLSearchParams): SearchParams | null {
  const query = (params.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH);
  const sort = params.get("sort") ?? "";
  const range = params.get("range") ?? "";
  const pageValue = params.get("page");
  let page = 1;
  if (pageValue !== null && pageValue !== "") {
    if (!/^[1-9]\d{0,2}$/u.test(pageValue)) return null;
    page = Number(pageValue);
    if (page > MAX_SEARCH_PAGE) return null;
  }

  return {
    query,
    sort: isSearchSort(sort) ? sort : "relevance",
    range: isSearchRange(range) ? range : "all",
    page,
  };
}

/** Build a /search URL that omits default values, so equal searches share a cache entry. */
export function searchHref(
  params: Partial<SearchParams>,
  path: "/search" | "/search/suggest" = "/search",
) {
  const search = new URLSearchParams();
  if (params.query) search.set("q", params.query);
  if (path === "/search" && params.sort !== undefined && params.sort !== "relevance")
    search.set("sort", params.sort);
  if (params.range !== undefined && params.range !== "all") search.set("range", params.range);
  if (path === "/search" && params.page !== undefined && params.page > 1)
    search.set("page", String(params.page));
  const value = search.toString();

  return value.length > 0 ? `${path}?${value}` : path;
}
