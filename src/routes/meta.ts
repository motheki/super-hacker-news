import icon192 from "~/assets/icon-192.png?url";
import icon512 from "~/assets/icon-512.png?url";
import { SITEMAP_CACHE, STATIC_CACHE } from "~/lib/cache";
import { getBestStoryIds } from "~/lib/data";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "~/lib/site";
import { TOPICS } from "~/lib/topic";
import { textResponse } from "~/routes/respond";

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
const ROBOTS = `User-agent: *\nAllow: /\nDisallow: /cdn-cgi/\nDisallow: /user/\nDisallow: /render\n\n${BLOCKED_AI_CRAWLERS.map(
  (crawler) => `User-agent: ${crawler}\nDisallow: /`,
).join("\n\n")}\n\nSitemap: ${SITE_URL}/sitemap.xml\nHost: ${SITE_URL}\n`;

const MANIFEST = JSON.stringify({
  background_color: "#FFF8E7",
  description: SITE_DESCRIPTION,
  display: "standalone",
  icons: [
    {
      sizes: "192x192",
      src: icon192,
      type: "image/png",
    },
    {
      purpose: "any maskable",
      sizes: "512x512",
      src: icon512,
      type: "image/png",
    },
  ],
  name: SITE_NAME,
  orientation: "portrait",
  short_name: SITE_NAME,
  start_url: "/top",
  theme_color: "#FFF8E7",
});

export const robotsRoute = () => textResponse(ROBOTS, "text/plain; charset=utf-8", STATIC_OPTIONS);

export const manifestRoute = () =>
  textResponse(MANIFEST, "application/manifest+json", STATIC_OPTIONS);

export async function sitemapRoute() {
  let ids: number[] = [];
  try {
    ids = (await getBestStoryIds()) ?? [];
  } catch (error) {
    console.error("Unable to include story URLs in the sitemap", error);
  }

  const urls = [
    ...TOPICS.map((topic) => `${SITE_URL}/${topic.name}`),
    ...ids.map((id) => `${SITE_URL}/post/${id}`),
  ];
  const entries = urls
    .map((url) => `<url><loc>${url}</loc><changefreq>hourly</changefreq></url>`)
    .join("");
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`;

  return textResponse(body, "application/xml; charset=utf-8", { cache: SITEMAP_CACHE });
}
