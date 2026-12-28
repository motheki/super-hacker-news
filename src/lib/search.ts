import "server-only";
import { fetchJson } from "~/lib/hacker-news/client";
import { formatAge, getDomain } from "~/lib/hacker-news/format";
import { HITS_PER_PAGE, MAX_SEARCH_PAGE, SEARCH_RANGES, type SearchParams } from "./search-params";
import type { TopicItem } from "~/lib/topic";

const ALGOLIA_API = "https://hn.algolia.com/api/v1";
const SEARCH_TIMEOUT_MS = 4_000;
export const SUGGEST_HITS = 8;

/** A piece of a result title; `match` marks the words Algolia matched. */
export interface TitleSegment {
  readonly text: string;
  readonly match: boolean;
}

export interface SearchItem extends TopicItem {
  readonly titleSegments?: readonly TitleSegment[];
}

export interface SearchResults {
  readonly items: readonly SearchItem[];
  readonly totalHits: number;
  readonly totalPages: number;
}

interface ParsedQuery {
  readonly query: string;
  readonly tags: readonly string[];
  readonly numericFilters: readonly string[];
}

/** "1 result", "12,345 results". */
export const formatResultCount = (total: number) =>
  `${total.toLocaleString("en-US")} ${total === 1 ? "result" : "results"}`;

/**
 * Advanced syntax from hn.algolia.com/help:
 *   author:NAME or by:NAME          -> author_NAME tag
 *   story:ID                        -> story_ID tag
 *   points>N, comments>N, date>N    -> numeric filters (also <, <=, >=, =)
 * Quoted phrases and unrecognized tokens stay in the text query.
 */
const ADVANCED_TOKEN_REGEXP =
  /^(author|by|story|points|comments|date)(:|<=|>=|<|>|=)([A-Za-z0-9_-]+)$/iu;
const NUMERIC_FIELDS = {
  comments: "num_comments",
  date: "created_at_i",
  points: "points",
} as const;

export function parseAdvancedQuery(raw: string): ParsedQuery {
  const tags: string[] = [];
  const numericFilters: string[] = [];
  const words: string[] = [];

  for (const token of raw.match(/"[^"]*"|\S+/gu) ?? []) {
    const match = token.startsWith('"') ? null : ADVANCED_TOKEN_REGEXP.exec(token);
    const [, rawKey = "", operator = "", value = ""] = match ?? [];
    const key = rawKey.toLowerCase();

    if ((key === "author" || key === "by") && operator === ":") {
      tags.push(`author_${value}`);
    } else if (key === "story" && operator === ":" && /^\d+$/u.test(value)) {
      tags.push(`story_${value}`);
    } else if (
      (key === "points" || key === "comments" || key === "date") &&
      operator !== ":" &&
      /^\d+$/u.test(value)
    ) {
      numericFilters.push(`${NUMERIC_FIELDS[key]}${operator}${value}`);
    } else {
      words.push(token);
    }
  }

  return { query: words.join(" "), tags, numericFilters };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const HIGHLIGHT_TAG_REGEXP = /<\/?em>/gu;

/** Split Algolia's `<em>` markup into text segments, or give up if it doesn't match the title. */
export function toTitleSegments(title: string, highlighted: unknown) {
  if (typeof highlighted !== "string" || !highlighted.includes("<em>")) return undefined;
  if (highlighted.replaceAll(HIGHLIGHT_TAG_REGEXP, "") !== title) return undefined;

  const segments: TitleSegment[] = [];
  let match = false;
  for (const part of highlighted.split(/(<\/?em>)/u)) {
    if (part === "<em>") match = true;
    else if (part === "</em>") match = false;
    else if (part.length > 0) segments.push({ text: part, match });
  }

  return segments;
}

function parseHit(value: unknown, now: number): SearchItem | null {
  if (!isRecord(value) || typeof value.objectID !== "string") return null;
  const id = Number(value.objectID);
  if (!Number.isSafeInteger(id) || id <= 0) return null;

  const title = typeof value.title === "string" && value.title.length > 0 ? value.title : null;
  if (title === null) return null;
  const time = typeof value.created_at_i === "number" ? value.created_at_i : now;
  const url = typeof value.url === "string" && value.url.length > 0 ? value.url : undefined;
  const domain = getDomain(url);
  const highlight = isRecord(value._highlightResult) ? value._highlightResult.title : undefined;
  const titleSegments = toTitleSegments(title, isRecord(highlight) ? highlight.value : undefined);

  return {
    id,
    title,
    points: typeof value.points === "number" ? value.points : null,
    user: typeof value.author === "string" ? value.author : null,
    time,
    time_ago: formatAge(time, now),
    comments_count: typeof value.num_comments === "number" ? value.num_comments : 0,
    type: "story",
    ...(url === undefined ? {} : { url }),
    ...(domain === undefined ? {} : { domain }),
    ...(titleSegments === undefined ? {} : { titleSegments }),
  };
}

export function parseSearchResponse(value: unknown, now: number): SearchResults | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.hits) ||
    typeof value.nbHits !== "number" ||
    typeof value.nbPages !== "number"
  ) {
    return null;
  }

  const items: SearchItem[] = [];
  for (const hit of value.hits) {
    const item = parseHit(hit, now);
    if (item !== null) items.push(item);
  }

  return {
    items,
    totalHits: value.nbHits,
    totalPages: Math.min(value.nbPages, MAX_SEARCH_PAGE),
  };
}

/** Build the Algolia request from the selected time range and query. */
export function buildSearchUrl(params: SearchParams, now: number, hitsPerPage = HITS_PER_PAGE) {
  const parsed = parseAdvancedQuery(params.query);
  const endpoint = params.sort === "date" ? "search_by_date" : "search";
  const search = new URLSearchParams({
    query: parsed.query,
    tags: ["story", ...parsed.tags].join(","),
    hitsPerPage: String(hitsPerPage),
    page: String(params.page - 1),
    // Hits otherwise carry every comment id; we only render these fields.
    attributesToRetrieve: "title,url,author,points,num_comments,created_at_i",
    attributesToHighlight: "title",
  });

  const filters = [...parsed.numericFilters];
  const range = SEARCH_RANGES.find((item) => item.value === params.range);
  if (range !== undefined && range.seconds > 0) {
    const since = now - range.seconds;
    filters.unshift(`created_at_i>${since}`);
  }
  if (filters.length > 0) search.set("numericFilters", filters.join(","));

  return `${ALGOLIA_API}/${endpoint}?${search.toString()}`;
}

export function searchStories(params: SearchParams, hitsPerPage = HITS_PER_PAGE) {
  const now = Math.floor(Date.now() / 1_000);
  const url = buildSearchUrl(params, now, hitsPerPage);

  return fetchJson(url, (value) => parseSearchResponse(value, now), {
    operation: "search",
    provider: "algolia",
    timeoutMs: SEARCH_TIMEOUT_MS,
  });
}
