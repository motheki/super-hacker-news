import type { ExecutionContext, KVNamespace } from "void/cloudflare";
import { remainingCache, STATIC_CACHE } from "~/lib/cache";
import { getBestStoryIds } from "~/lib/sitemap";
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

export async function sitemapRoute(kv: KVNamespace | undefined, ctx: ExecutionContext) {
  // A partial 200 would replace the last complete sitemap during a provider outage.
  const data = await getBestStoryIds(kv, ctx).catch(() => null);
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
