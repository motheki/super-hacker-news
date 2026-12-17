import { SELF } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const ORIGIN = "https://superhn.org";
const EDGE_CACHE = "cloudflare-cdn-cache-control";

const get = (path: string, init?: RequestInit) =>
  SELF.fetch(`${ORIGIN}${path}`, { redirect: "manual", ...init });

/** Answer upstream API requests with `body`, and record which URLs were requested. */
function stubUpstream(body: unknown, status = 200) {
  const requested: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    requested.push(input instanceof Request ? input.url : String(input));

    return Promise.resolve(Response.json(body, { status }));
  });

  return requested;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("redirects", () => {
  it("sends the root to the top feed", async () => {
    const response = await get("/");

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/top");
  });

  it("removes trailing slashes and unused queries from cacheable paths", async () => {
    for (const [path, location] of [
      ["/top/", "/top"],
      ["/top?utm_source=x", "/top"],
      ["/top?page=3", "/top/3"],
      ["/top/1", "/top"],
      ["/search/?q=rust", "/search?q=rust"],
      ["/search/suggest/?q=rust", "/search/suggest?q=rust"],
      ["/post/8863?x=1", "/post/8863"],
    ] as const) {
      const response = await get(path);

      expect(response.status, path).toBe(308);
      expect(response.headers.get("location"), path).toBe(location);
      expect(response.headers.get("cache-control"), path).toBe("no-store");
      expect(response.headers.get(EDGE_CACHE), path).toBe("no-store");
    }
  });

  it("upgrades plain HTTP on the site host", async () => {
    const response = await SELF.fetch("http://superhn.org/top?x=1", { redirect: "manual" });

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://superhn.org/top?x=1");
  });

  it("moves the legacy workers.dev host to the site", async () => {
    const response = await SELF.fetch("https://super-hn.trevor-opiyo.workers.dev/ask", {
      redirect: "manual",
    });

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://superhn.org/ask");
  });
});

describe("errors", () => {
  it("renders an uncached 404 page for unknown paths", async () => {
    for (const path of ["/nope", "/post/abc", "/top/99", "/top/2/3", "/user/%E0%A4%A", "/a/b/c"]) {
      const response = await get(path);

      expect(response.status, path).toBe(404);
      expect(response.headers.get("content-type"), path).toBe("text/html; charset=utf-8");
      expect(response.headers.get("cache-control"), path).toBe("no-store");
      expect(response.headers.get(EDGE_CACHE), path).toBe("no-store");
      expect(await response.text(), path).toContain("<h1>404 — Not found</h1>");
    }
  });

  it("rejects methods other than GET and HEAD", async () => {
    const response = await get("/top", { method: "POST" });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });

  it("answers 503 with a retry hint when every provider is down", async () => {
    stubUpstream({ error: "down" }, 500);
    const response = await get("/top");

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get(EDGE_CACHE)).toBe("no-store");
    expect(await response.text()).toContain("<h1>Temporarily unavailable</h1>");
  });
});

describe("response policy", () => {
  it("sets security headers on every response", async () => {
    const response = await get("/nope");

    expect(response.headers.get("strict-transport-security")).toBe("max-age=300");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });
});

describe("static routes", () => {
  it("serves robots.txt", async () => {
    const response = await get("/robots.txt");
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(body).toContain("User-agent: *\nAllow: /\nDisallow: /cdn-cgi/\nDisallow: /user/\n");
    expect(body).toContain("User-agent: GPTBot\nDisallow: /");
    expect(body).toContain("Sitemap: https://superhn.org/sitemap.xml");
  });

  it("serves the web manifest with icon URLs", async () => {
    const response = await get("/manifest.webmanifest");
    const manifest = await response.json<{ icons: { src: string }[]; name: string }>();

    expect(response.headers.get("content-type")).toBe("application/manifest+json");
    expect(manifest.name).toBe("Super HN");
    expect(manifest.icons.map((icon) => icon.src)).toEqual([
      expect.stringMatching(/icon-192.*\.png$/u),
      expect.stringMatching(/icon-512.*\.png$/u),
    ]);
  });
});

describe("feeds", () => {
  const story = {
    comments_count: 12,
    domain: "example.com",
    id: 101,
    points: 34,
    time: 1_700_000_000,
    time_ago: "2 hours ago",
    title: "A <b>bold</b> claim",
    type: "link",
    url: "https://example.com/claim",
    user: "alice",
  };

  it("renders a feed page and lets the edge cache it", async () => {
    const requested = stubUpstream([story]);
    const response = await get("/new/2");
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(requested).toEqual(["https://api.hackerwebapp.com/newest?page=2.json"]);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=15");
    expect(response.headers.get(EDGE_CACHE)).toBe("public, max-age=60, stale-while-revalidate=300");
    expect(response.headers.get("server-timing")).toMatch(
      /^provider;dur=[\d.]+, render;dur=[\d.]+$/u,
    );
    expect(body).toContain("<title>New | Super HN</title>");
    expect(body).toContain('<link rel="canonical" href="https://superhn.org/new/2"');
    expect(body).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(body).not.toMatch(/<link[^>]+href="data:/u);
    expect(body).toContain('<span aria-hidden="true" class="feed-index">31</span>');
    expect(body).toContain("A &lt;b&gt;bold&lt;/b&gt; claim");
    expect(body).toContain('href="/new/3"');
  });

  it("returns 404 for a page past the end of a feed", async () => {
    stubUpstream([]);

    expect((await get("/top/5")).status).toBe(404);
  });
});

describe("search", () => {
  const hit = {
    _highlightResult: { title: { value: "Tabs <em><vs></em> spaces" } },
    author: "alice",
    created_at_i: 1_700_000_000,
    num_comments: 1,
    objectID: "42",
    points: 7,
    title: "Tabs <vs> spaces",
    url: "https://example.com/tabs",
  };

  it("renders the results page from its URL and loads its script", async () => {
    const requested = stubUpstream({ hits: [hit], nbHits: 1, nbPages: 1 });
    const response = await get("/search?q=tabs&sort=date");
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(requested).toHaveLength(1);
    expect(requested[0]).toContain("/search_by_date?query=tabs&");
    expect(requested[0]).toContain("hitsPerPage=30");
    expect(response.headers.get(EDGE_CACHE)).toBe("public, max-age=60, stale-while-revalidate=300");
    expect(body).toContain("<title>Search: tabs | Super HN</title>");
    expect(body).toContain("Tabs <mark>&lt;vs&gt;</mark> spaces");
    expect(body).toMatch(/<script src="[^"]*search[^"]*\.js" type="module"><\/script>/u);
  });

  it("answers the palette with a cacheable fragment of the first stories", async () => {
    const requested = stubUpstream({ hits: [hit], nbHits: 1234, nbPages: 155 });
    const response = await get("/search/suggest?q=tabs&range=week&sort=date&page=3");
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(requested).toHaveLength(1);
    // The palette always asks for the most relevant stories.
    expect(requested[0]).toContain("/search?query=tabs&");
    expect(requested[0]).toContain("hitsPerPage=8&page=0&");
    expect(requested[0]).toContain("numericFilters=created_at_i%3E");
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=60");
    expect(response.headers.get(EDGE_CACHE)).toBe("public, max-age=60, stale-while-revalidate=300");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(body.startsWith('<div data-status="1,234 results">')).toBe(true);
    expect(body).not.toContain("<html");
    expect(body).toContain(
      '<a class="palette-option" data-prefetch href="/post/42" id="palette-option-42" role="option" tabindex="-1">',
    );
    expect(body).toContain("Tabs <mark>&lt;vs&gt;</mark> spaces");
    expect(body).toContain('href="/search?q=tabs&amp;range=week" id="palette-option-all"');
    expect(body).toContain("<span>All 1,234 results</span>");
  });

  it("answers a query too short to search without asking upstream", async () => {
    const requested = stubUpstream({ error: "unexpected" }, 500);
    const response = await get("/search/suggest?q=t");

    expect(response.status).toBe(200);
    expect(requested).toEqual([]);
    expect(await response.text()).toMatch(/^<div data-status="No results">\s*<\/div>$/u);
  });

  it("answers 503 when the search provider is down", async () => {
    stubUpstream({ error: "down" }, 500);

    for (const path of ["/search?q=tabs", "/search/suggest?q=tabs"]) {
      const response = await get(path);

      expect(response.status, path).toBe(503);
      expect(response.headers.get("cache-control"), path).toBe("no-store");
      expect(response.headers.get(EDGE_CACHE), path).toBe("no-store");
    }
  });
});
