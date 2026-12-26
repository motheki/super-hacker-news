import { DomUtils, parseDocument } from "htmlparser2";
import { isSafeExternalUrl } from "~/lib/link";
import { parsePostId } from "~/lib/route";
import type { TopicItem } from "~/lib/topic";
import type { RequestBudget } from "./budget";
import { fetchXml } from "./client";
import { fetchFrontPage } from "./front-page";
import { formatAge, getDomain } from "./format";

// HN's API omits Pool. HNRSS publishes the current selection as a single RSS feed.
function parsePool(xml: string) {
  const { children } = parseDocument(xml, { xmlMode: true });
  const now = Math.floor(Date.now() / 1000);
  const items: TopicItem[] = [];
  for (const entry of DomUtils.getElementsByTagName("item", children)) {
    const field = (name: string) => {
      const element = DomUtils.findOne((node) => node.name === name, entry.children, false);
      return element ? DomUtils.textContent(element).trim() : "";
    };
    const comments = field("comments");
    const id = parsePostId(
      comments.match(/^https:\/\/news\.ycombinator\.com\/item\?id=(\d+)$/u)?.[1] ?? "",
    );
    const title = field("title");
    const time = Date.parse(field("pubDate")) / 1000;
    if (id === null || !title || !Number.isFinite(time)) continue;

    const url = field("link");
    // Only read the stats appended by HNRSS. Never render the supplied description.
    const stats = field("description").match(/<p>Points: (\d+)<\/p>\s*<p># Comments: (\d+)<\/p>$/u);
    items.push({
      id,
      title,
      time,
      type: "story",
      time_ago: formatAge(time, now),
      user: field("dc:creator"),
      points: stats ? Number(stats[1]) : null,
      comments_count: Number(stats?.[2] ?? 0),
      ...(url !== comments && isSafeExternalUrl(url) ? { url, domain: getDomain(url) } : {}),
    });
  }
  return items.length > 0 ? items : null;
}

async function fetchPoolRss(budget: RequestBudget, signal: AbortSignal) {
  const items = await fetchXml("https://hnrss.org/pool", parsePool, {
    budget,
    operation: "pool",
    signal,
    retryCount: 0,
    provider: "hnrss",
  });
  if (!items) throw new Error("No readable Pool stories");
  return items;
}

// Pool has no official API fallback. Keep the public page in flight while
// HNRSS is loading instead of aborting it at the first sign of latency.
export async function fetchPool(budget: RequestBudget) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;
  const delay = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 800);
  });
  const page = fetchFrontPage("pool", budget, signal).then((items) => {
    if (!items) throw new Error("Incomplete Pool page");
    return { items, provider: "hn" };
  });
  try {
    const first = await Promise.race([page.catch(() => null), delay]);
    if (first) return first;
    return await Promise.any([
      page,
      fetchPoolRss(budget, signal).then((items) => ({ items, provider: "hnrss" })),
    ]);
  } finally {
    clearTimeout(timer!);
    controller.abort();
  }
}
