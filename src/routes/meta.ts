import { SITEMAP_CACHE, STATIC_CACHE } from "~/lib/cache";
import { getBestStoryIds } from "~/lib/data";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "~/lib/site";
import { TOPICS } from "~/lib/topic";
import { textResponse, unavailable } from "~/routes/respond";

const BLOCKED_AI_CRAWLERS = [
  "AI2Bot",
  "Amazonbot",
  "anthropic-ai",
  "Applebot-Extended",
  "Bytespider",
  "CCBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "cohere-ai",
  "DeepSeekBot",
  "Diffbot",
  "FacebookBot",
  "Google-Extended",
  "GPTBot",
  "meta-externalagent",
  "OAI-SearchBot",
  "PerplexityBot",
  "Perplexity-User",
] as const;

/** These only change with a deploy, so browsers may keep them for a day too. */
const STATIC_OPTIONS = {
  cache: STATIC_CACHE,
  headers: { "cache-control": `public, max-age=${STATIC_CACHE.maxAge}` },
};

/**
 * Profiles are left out of the sitemap and closed to crawlers. Crawlers walked them one
 * name at a time, each a provider request and a render, and they were most of the
 * Worker's requests. They stay open to readers who follow a link to one.
 */
const ROBOTS = `User-agent: *\nAllow: /\nDisallow: /cdn-cgi/\nDisallow: /user/\n\n${BLOCKED_AI_CRAWLERS.map(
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

export const robotsRoute = () => textResponse(ROBOTS, "text/plain; charset=utf-8", STATIC_OPTIONS);

export const manifestRoute = () =>
  textResponse(MANIFEST, "application/manifest+json", STATIC_OPTIONS);

export async function sitemapRoute() {
  // A partial 200 would replace the last complete sitemap during a provider outage.
  const ids = await getBestStoryIds().catch(() => null);
  if (!ids?.length) return unavailable();

  const urls = [
    ...TOPICS.map((topic) => `${SITE_URL}/${topic.name}`),
    ...ids.map((id) => `${SITE_URL}/post/${id}`),
  ];
  const entries = urls
    .map((url) => `<url><loc>${url}</loc><changefreq>hourly</changefreq></url>`)
    .join("");
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`;

  return textResponse(body, "application/xml; charset=utf-8", {
    cache: SITEMAP_CACHE,
    headers: { "cache-control": `public, max-age=${SITEMAP_CACHE.maxAge}` },
  });
}
