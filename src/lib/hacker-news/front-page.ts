import { DomUtils, parseDocument } from "htmlparser2";
import { isSafeExternalUrl } from "~/lib/link";
import { parsePostId } from "~/lib/route";
import type { TopicItem } from "~/lib/topic";
import type { RequestBudget } from "./budget";
import { fetchHtml } from "./client";
import { getDomain } from "./format";

const PAGE_SIZE = 30;

export const hasClass = (name: string) => (node: { attribs: Record<string, string> }) =>
  node.attribs.class === name || (node.attribs.class?.split(/\s+/u).includes(name) ?? false);

// HN renders each headline and its metadata in consecutive rows. Use its displayed
// age too: second-chance stories can be ranked much later than their timestamp.
function parseFrontPage(html: string): TopicItem[] | null {
  const rows = DomUtils.findAll(hasClass("athing"), parseDocument(html));
  // Never replace a full feed with a partial page or a rate-limit response.
  if (rows.length !== PAGE_SIZE) return null;

  const items: TopicItem[] = [];
  for (const row of rows) {
    const item = parseSubmission(row);
    if (!item) return null;
    items.push(item);
  }

  return items;
}

type Row = ReturnType<typeof DomUtils.findAll>[number];

export function parseSubmission(row: Row): TopicItem | null {
  const id = parsePostId(row.attribs.id ?? "");
  const line = DomUtils.findOne(hasClass("titleline"), row);
  const link = line && DomUtils.findOne((node) => node.name === "a", line);
  const meta = DomUtils.nextElementSibling(row);
  if (id === null || !link || !meta) return null;

  const title = DomUtils.textContent(link).trim();
  const age = DomUtils.findOne(hasClass("age"), meta);
  if (!title || !age?.attribs.title) return null;
  const time = Date.parse(age.attribs.title.split(" ")[0] + "Z") / 1000;
  const timeAgo = DomUtils.textContent(age).trim();
  if (!timeAgo || !Number.isFinite(time)) return null;

  const score = DomUtils.findOne(hasClass("score"), meta);
  const author = DomUtils.findOne(
    (node) => node.attribs.href?.startsWith("user?id=") ?? false,
    meta,
  );
  const stats = DomUtils.textContent(meta);
  const comments = stats.match(/(\d+)\s+comments?\b/u);
  const points = score && Number.parseInt(DomUtils.textContent(score), 10);
  // Jobs have an age but no score, author or discussion count.
  if (score === null && (author || comments)) return null;
  if (score && (!author || !Number.isFinite(points) || (!comments && !stats.includes("discuss")))) {
    return null;
  }

  const url = link.attribs.href;
  return {
    id,
    title,
    time,
    time_ago: timeAgo,
    type: score ? "story" : "job",
    points,
    user: author && DomUtils.textContent(author),
    comments_count: Number(comments?.[1] ?? 0),
    ...(isSafeExternalUrl(url) ? { url, domain: getDomain(url) } : {}),
  };
}

export function fetchFrontPage(topic: string, budget: RequestBudget, signal?: AbortSignal) {
  const path = topic === "news" ? "" : topic;
  return fetchHtml(`https://news.ycombinator.com/${path}`, parseFrontPage, {
    budget,
    operation: "feed",
    provider: "hn",
    retryCount: 0,
    timeoutMs: topic === "pool" ? 3_800 : 800,
    signal,
  });
}
