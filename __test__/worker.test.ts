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
  it("removes trailing slashes and unused queries from cacheable paths", async () => {
    for (const [path, location] of [
      ["/top/", "/top"],
      ["/top?utm_source=x", "/top"],
      ["/top?page=3", "/top/3"],
      ["/top/1", "/top"],
      ["/pool/?x=1", "/pool"],
      ["/search/?q=rust", "/search?q=rust"],
      ["/search/suggest/?q=rust", "/search/suggest?q=rust"],
      ["/post/8863?x=1", "/post/8863"],
      ["/user/pg/?x=1", "/user/pg"],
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

  it("does not replace a complete sitemap with a partial one during an outage", async () => {
    stubUpstream(null, 503);
    const response = await get("/sitemap.xml");
    expect(response.status).toBe(503);
    expect(response.headers.get(EDGE_CACHE)).toBe("no-store");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("serves the web manifest with icon URLs", async () => {
    const response = await get("/manifest.webmanifest");
    const manifest = await response.json<{ icons: { src: string }[]; name: string }>();

    expect(response.headers.get("content-type")).toBe("application/manifest+json");
    expect(manifest.name).toBe("Super HN");
    expect(manifest.icons.map((icon) => icon.src)).toEqual(["/icon-192.png", "/icon-512.png"]);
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
    expect(response.headers.get(EDGE_CACHE)).toBe(
      "public, max-age=15, stale-while-revalidate=5, stale-if-error=300",
    );
    expect(response.headers.get("server-timing")).toMatch(
      /^provider;dur=[\d.]+, render;dur=[\d.]+$/u,
    );
    expect(body).toContain("<title>New | Super HN</title>");
    expect(body).toContain('<link rel="canonical" href="https://superhn.org/new/2"');
    expect(body).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(body).not.toMatch(/<link[^>]+href="data:/u);
    expect(body.match(/@font-face/gu)).toHaveLength(2);
    expect(body).toContain("/fonts/GeistSerif-Regular.woff2");
    expect(body).toContain("/fonts/GeistMono-Regular.woff2");
    expect(body).toContain('<span aria-hidden="true" class="feed-index">31</span>');
    expect(body).toContain("A &lt;b&gt;bold&lt;/b&gt; claim");
    expect(body).toContain('href="/new/3"');
  });

  const frontPage = Array.from({ length: 30 }, (_, index) => {
    const id = 500 - index;
    const href = index === 0 ? "https://example.com/news" : `item?id=${id}`;
    const age = `<span class="age" title="2026-12-23T19:17:45"><a href="item?id=${id}">12 hours ago</a></span>`;
    const stats = `<span class="score">47 points</span> by <a href="user?id=alice">alice</a>
      ${age} | <a href="item?id=${id}">${index ? "discuss" : "1&nbsp;comment"}</a>`;
    return `<tr class="athing submission" id="${id}"><td><span class="titleline">
      <a href="${href}">Story &amp; ${id}</a></span></td></tr>
      <tr><td class="subtext">${index === 2 ? age : stats}</td></tr>`;
  });

  it.each([
    ["/", "", 20, 10],
    ["/top", "", 20, 10],
    ["/new", "newest", 15, 5],
    ["/ask", "ask", 60, 30],
    ["/show", "show", 60, 30],
    ["/pool", "pool", 60, 30],
  ] as const)("renders %s in HN order with one live request", async (path, source, ttl, swr) => {
    const upstream = vi.fn(() => new Response(frontPage.join("")));
    vi.stubGlobal("fetch", upstream);
    const response = await get(path);
    const body = await response.text();
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledWith(
      `https://news.ycombinator.com/${source}`,
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(response.status).toBe(200);
    expect(body).toContain(
      `rel="canonical" href="https://superhn.org${path === "/" ? "/top" : path}"`,
    );
    expect(body).not.toContain("Loading");
    expect(response.headers.get(EDGE_CACHE)).toBe(
      `public, max-age=${ttl}, stale-while-revalidate=${swr}, stale-if-error=300`,
    );
    const rows = body.split('<article class="feed-item">').slice(1);
    expect(rows).toHaveLength(30);
    expect(rows[0]).toContain('href="https://example.com/news"');
    expect(rows[0]).toContain("Story &amp; 500");
    expect(rows[0]).toContain("47 points");
    expect(rows[0]).toContain('href="/user/alice"');
    expect(rows[0]).toContain("12 hours ago");
    expect(rows[0]).toContain("1 comment");
    expect(rows[1]).toContain('href="/post/499">Story');
    expect(rows[1]).toContain("0 comments");
    expect(rows[2]).not.toContain("points");
    expect(rows[2]).toContain('href="/post/498"');
  });

  it("discards a truncated front page and falls back to HackerWeb", async () => {
    const upstream = vi
      .fn()
      .mockImplementationOnce(() => new Response(frontPage.slice(0, 29).join("")))
      .mockImplementationOnce(() => Response.json([story]));
    vi.stubGlobal("fetch", upstream);
    const response = await get("/top");
    expect(await response.text()).toContain("A &lt;b&gt;bold&lt;/b&gt; claim");
    expect(upstream.mock.calls[1]?.[0]).toBe("https://api.hackerwebapp.com/news?page=1.json");
  });

  it("keeps a longer cache on later Top pages", async () => {
    const requests = stubUpstream([story]);
    const response = await get("/top/2");
    expect(requests).toEqual(["https://api.hackerwebapp.com/news?page=2.json"]);
    expect(response.headers.get(EDGE_CACHE)).toBe(
      "public, max-age=60, stale-while-revalidate=30, stale-if-error=300",
    );
  });

  it("falls back to the official API without retrying either feed", async () => {
    const upstream = vi
      .fn()
      .mockImplementationOnce(() => new Response(null, { status: 503 }))
      .mockImplementationOnce(() => new Response(null, { status: 503 }))
      .mockImplementationOnce(() => Response.json([101]))
      .mockImplementationOnce(() =>
        Response.json({ id: 101, type: "story", by: "alice", time: story.time, title: "Fallback" }),
      );
    vi.stubGlobal("fetch", upstream);
    const response = await get("/top");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Fallback");
    expect(upstream).toHaveBeenCalledTimes(4);
    expect(upstream.mock.calls[2]?.[0]).toBe(
      "https://hacker-news.firebaseio.com/v0/topstories.json",
    );
  });

  it("falls back to RSS in feed order and keeps Pool discussions on Super HN", async () => {
    const row = (id: number, href: string) => `<item>
      <title><![CDATA[A & B]]></title><link>${href}</link>
      <description><![CDATA[<p>Private body</p><p>Points: 7</p>
        <p># Comments: 1</p>]]></description>
      <pubDate>Tue, 22 Dec 2026 16:57:38 +0000</pubDate>
      <dc:creator>alice</dc:creator><comments>https://news.ycombinator.com/item?id=${id}</comments>
    </item>`;
    const upstream = vi.fn(
      () =>
        new Response(`<rss><channel>
      ${row(303, "https://example.com/")}
      ${row(101, "https://news.ycombinator.com/item?id=101")}
      ${row(202, "javascript:alert(1)")}
    </channel></rss>`),
    );
    upstream.mockImplementationOnce(() => new Response("Incomplete"));
    vi.stubGlobal("fetch", upstream);
    const response = await get("/pool");
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get(EDGE_CACHE)).toBe(
      "public, max-age=60, stale-while-revalidate=30, stale-if-error=300",
    );
    expect(upstream).toHaveBeenCalledWith("https://hnrss.org/pool", expect.anything());
    expect(body).toContain(
      '<a aria-current="page" class="nav-link selected" data-prefetch href="/pool">Pool</a>',
    );
    expect(body).toContain('href="https://example.com/"');
    expect(body).toContain('A &amp; B<span class="faint domain"> (example.com)</span>');
    expect(body).toContain('class="story-link" data-prefetch href="/post/101"');
    expect(body).toContain('class="story-author" data-prefetch href="/user/alice">alice</a>');
    expect(body).toContain("7 points");
    expect(body).toContain("1 comment");
    expect(body).toContain('href="/post/303"');
    expect(body.indexOf("/post/303")).toBeLessThan(body.indexOf("/post/101"));
    expect(body).not.toContain("javascript:alert");
    expect(body).not.toContain("Private body");
    expect(body).not.toContain('class="more-link');
    expect((await get("/pool/2")).status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("keeps readers on the site when both Pool sources fail", async () => {
    vi.stubGlobal("fetch", () => new Response("Sorry."));
    const response = await get("/pool");
    expect(response.status).toBe(503);
    expect(response.headers.has("location")).toBe(false);
    expect(response.headers.get(EDGE_CACHE)).toBe("no-store");
  });

  it("returns 404 for a page past the end of a feed", async () => {
    stubUpstream([]);

    expect((await get("/top/5")).status).toBe(404);
  });
});

it("routes a discussion to the requested post and serves escaped code without token markup", async () => {
  const requested = stubUpstream({
    id: 8863,
    title: "Example",
    user: "alice",
    points: 5,
    time: 1_700_000_000,
    time_ago: "3 years ago",
    comments: [
      {
        id: 8864,
        user: "bob",
        content: "<pre><code>  if (a &lt; b) return;</code></pre>",
        comments: [],
      },
    ],
  });
  const response = await get("/post/8863");
  const body = await response.text();

  expect(response.status).toBe(200);
  expect(requested).toEqual(["https://api.hnpwa.com/v0/item/8863.json"]);
  expect(response.headers.get(EDGE_CACHE)).toBe(
    "public, max-age=3600, stale-while-revalidate=600, stale-if-error=300",
  );
  expect(body).toContain("<title>Example | Super HN</title>");
  expect(body).toContain('<link rel="canonical" href="https://superhn.org/post/8863"');
  expect(body).toContain('"@type":"DiscussionForumPosting"');
  expect(body).toMatch(/discussion[.\w-]+\.js/u);
  expect(body).toContain("content-visibility:auto");
  expect(body).toContain('<article class="comment" id="comment-8864">');
  expect(body).toContain("<pre><code>if (a &lt; b) return;</code></pre>");
});

it("redirects comment permalinks to their story without caching the redirect", async () => {
  vi.stubGlobal("fetch", (input: string) => {
    if (input.endsWith("/item/101.json") && input.includes("firebaseio.com"))
      return Response.json({ type: "comment", id: 101, parent: 100 });
    if (input.endsWith("/item/100.json")) return Response.json({ type: "story", id: 100 });
    return Response.json(null, { status: 404 });
  });
  const response = await get("/post/101");
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/post/100#comment-101");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get(EDGE_CACHE)).toBe("no-store");
});

it("serves the profile and its metadata in the initial HTML", async () => {
  const requested = stubUpstream({
    id: "pg",
    created: "10 years ago",
    created_time: 1_400_000_000,
    karma: 1234,
    about: "Profile text",
  });
  const response = await get("/user/pg");
  const body = await response.text();

  expect(response.status).toBe(200);
  expect(requested).toEqual(["https://api.hnpwa.com/v0/user/pg.json"]);
  expect(response.headers.get(EDGE_CACHE)).toBe(
    "public, max-age=300, stale-while-revalidate=60, stale-if-error=300",
  );
  expect(body).toContain("<title>pg | Super HN</title>");
  expect(body).toContain('<link rel="canonical" href="https://superhn.org/user/pg"');
  expect(body).toContain('<meta property="og:type" content="profile"');
  expect(body).toContain("<h1>pg</h1>");
  expect(body).toContain("<dd>1234</dd>");
  expect(body).toContain("Profile text");
});

it("returns an uncached 404 when the profile is missing", async () => {
  stubUpstream(null, 404);
  const response = await get("/user/missing");

  expect(response.status).toBe(404);
  expect(response.headers.get(EDGE_CACHE)).toBe("no-store");
  expect(await response.text()).toContain("<h1>404 — Not found</h1>");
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
    expect(response.headers.get(EDGE_CACHE)).toBe(
      "public, max-age=60, stale-while-revalidate=30, stale-if-error=300",
    );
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
    expect(response.headers.get(EDGE_CACHE)).toBe(
      "public, max-age=60, stale-while-revalidate=30, stale-if-error=300",
    );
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
