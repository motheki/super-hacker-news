import { remainingCache, SITEMAP_CACHE, STATIC_CACHE } from "~/lib/cache";
import { cacheLife } from "next/cache";
import { RequestBudget } from "~/lib/hacker-news/budget";
import { getOfficialBestStoryIds } from "~/lib/hacker-news/official";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "~/lib/site";
import { TOPICS } from "~/lib/topic";
import { cachedResponse, unavailable } from "~/routes/respond";

const BLOCKED_CRAWLERS = [
  "AI2Bot",
  "Amazonbot",
  "anthropic-ai",
  "Applebot-Extended",
  "BacklinksExtendedBot",
  "Bytespider",
  "CCBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "cohere-ai",
  "DeepSeekBot",
  "Diffbot",
  "Epochal-Search",
  "ExaSearchBot",
  "FacebookBot",
  "Google-Extended",
  "GPTBot",
  "meta-externalagent",
  "meta-webindexer",
  "OAI-SearchBot",
  "PerplexityBot",
  "Perplexity-User",
] as const;

/**
 * Profiles are left out of the sitemap and closed to crawlers. Crawlers walked them one
 * name at a time, each a provider request and a render, and they were most of the
 * Worker's requests. They stay open to readers who follow a link to one.
 */
const ROBOTS = `User-agent: *\nAllow: /\nDisallow: /cdn-cgi/\nDisallow: /user/\n\n${BLOCKED_CRAWLERS.map(
  (crawler) => `User-agent: ${crawler}\nDisallow: /`,
).join("\n\n")}\n\nSitemap: ${SITE_URL}/sitemap.xml\nHost: ${SITE_URL}\n`;

const MANIFEST = JSON.stringify({
  background_color: "#fffdf9",
  description: SITE_DESCRIPTION,
  display: "standalone",
  icons: [
    {
      sizes: "192x192",
      src: "/icon-192.png",
      type: "image/png",
    },
    {
      purpose: "any maskable",
      sizes: "512x512",
      src: "/icon-512.png",
      type: "image/png",
    },
  ],
  name: SITE_NAME,
  orientation: "portrait",
  short_name: SITE_NAME,
  start_url: "/top",
  theme_color: "#fffdf9",
});

export const robotsRoute = () => cachedResponse(ROBOTS, "text/plain; charset=utf-8", STATIC_CACHE);

export const manifestRoute = () =>
  cachedResponse(MANIFEST, "application/manifest+json", STATIC_CACHE);

async function getBestStoryIds() {
  "use cache: remote";
  const ids = await getOfficialBestStoryIds(new RequestBudget());
  if (!ids?.length) throw new Error("Missing best stories");
  cacheLife({
    stale: 0,
    revalidate: Math.floor(SITEMAP_CACHE.maxAge * 0.8),
    expire: SITEMAP_CACHE.maxAge,
  });
  return { value: ids, policy: SITEMAP_CACHE, fetchedAt: Date.now() };
}

export async function sitemapRoute() {
  // A partial 200 would replace the last complete sitemap during a provider outage.
  const data = await getBestStoryIds().catch(() => null);
  if (!data) return unavailable();

  const urls = [
    ...TOPICS.map((topic) => `${SITE_URL}/${topic.name}`),
    ...data.value.map((id) => `${SITE_URL}/post/${id}`),
  ];
  const entries = urls
    .map((url) => `<url><loc>${url}</loc><changefreq>hourly</changefreq></url>`)
    .join("");
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`;

  return cachedResponse(body, "application/xml; charset=utf-8", remainingCache(data));
}
