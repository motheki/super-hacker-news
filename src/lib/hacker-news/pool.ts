import { DomUtils, parseDocument } from "htmlparser2";
import { isSafeExternalUrl } from "~/lib/link";
import { parsePostId } from "~/lib/route";
import type { TopicItem } from "~/lib/topic";
import { fetchHtml } from "./client";
import { getDomain } from "./format";

const POOL_URL = "https://news.ycombinator.com/pool";
const hasClass = (name: string) => (node: { attribs: Record<string, string> }) =>
  node.attribs.class?.split(/\s+/u).includes(name) ?? false;

// HN publishes Pool as HTML only. Each submission is followed by a separate metadata row.
function parsePool(html: string) {
  const { children } = parseDocument(html);
  const items: TopicItem[] = [];
  for (const row of DomUtils.findAll(hasClass("athing"), children)) {
    const id = parsePostId(row.attribs.id ?? "");
    const line = DomUtils.findOne(hasClass("titleline"), row.children);
    const link = line && DomUtils.findOne((node) => node.name === "a", line.children);
    const meta = DomUtils.nextElementSibling(row);
    if (id === null || !link || !meta) continue;

    const age = DomUtils.findOne(hasClass("age"), meta.children);
    const score = DomUtils.findOne(hasClass("score"), meta.children);
    const author = DomUtils.findOne(
      (node) => node.attribs.href?.startsWith("user?id=") ?? false,
      meta.children,
    );
    const comments = DomUtils.textContent(meta).match(/(\d+)\s+comments?\b/u);
    const url = link.attribs.href;
    if (!age?.attribs.title) continue;
    const time = Date.parse(`${age.attribs.title.split(" ")[0]}Z`);
    if (!Number.isFinite(time)) continue;

    items.push({
      id,
      title: DomUtils.textContent(link),
      type: "story",
      time: time / 1000,
      time_ago: DomUtils.textContent(age),
      user: author && DomUtils.textContent(author),
      points: score && Number.parseInt(DomUtils.textContent(score), 10),
      comments_count: Number(comments?.[1] ?? 0),
      ...(isSafeExternalUrl(url) ? { url, domain: getDomain(url) } : {}),
    });
  }
  if (items.length === 0) return null;

  const more = DomUtils.findOne(hasClass("morelink"), children);
  const href = more?.attribs.href;
  const nextId = href ? parsePostId(new URL(href, POOL_URL).searchParams.get("next") ?? "") : null;
  return { items, nextId };
}

export async function fetchPool(cursor: number | null, rank: number) {
  const url = cursor === null ? POOL_URL : `${POOL_URL}?next=${cursor}&n=${rank}`;
  const feed = await fetchHtml(url, parsePool, {
    cacheTtlSeconds: 60,
    operation: "pool",
    provider: "hacker-news",
  });
  if (!feed) throw new Error("No readable Pool stories");
  return feed;
}
