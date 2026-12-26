import { describe, expect, it } from "vite-plus/test";
import type { Comment } from "~/lib/post";
import { comments } from "~/views/comment";
import { layout } from "~/views/layout";
import { paletteResults } from "~/views/palette";
import { richText } from "~/views/rich-text";
import { feedItem } from "~/views/story";

const render = (value: ReturnType<typeof richText>) => value?.value ?? "";

describe("richText", () => {
  it("renders nothing for missing or empty markup", () => {
    expect(richText(undefined)).toBeNull();
    expect(richText("   ")).toBeNull();
  });

  it("removes unsafe markup", () => {
    const output = render(richText('<p onclick="x()">hi<script>alert(1)</script></p>'));

    expect(output).toBe('<div class="rich-text"> <p>hi</p> </div>');
  });

  it("rewrites Hacker News item links to local posts", () => {
    const output = render(
      richText('<a href="https://news.ycombinator.com/item?id=8863">thread</a>', "post-body"),
    );

    expect(output).toContain('<div class="rich-text post-body">');
    expect(output).toContain('<a href="/post/8863">thread</a>');
  });

  it("marks external links as noreferrer", () => {
    expect(render(richText('<a href="https://example.com/">site</a>'))).toContain(
      '<a href="https://example.com/" rel="noreferrer noopener">site</a>',
    );
  });

  it("keeps code as plain text with relative indentation and blank lines intact", () => {
    const source =
      "<pre><code>  fn main() {\n  \tlet mut total = 0;\n\n      total += 1;\n  }\n</code></pre>";
    const output = render(richText(source));

    expect(output).toContain(
      "<pre><code>fn main() {\n\tlet mut total = 0;\n\n    total += 1;\n}</code></pre>",
    );
  });

  it("escapes code exactly once, including attempts to close the block", () => {
    const code = "&lt;/code&gt;&lt;/pre&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &amp;lt;";

    expect(render(richText(`<pre><code>${code}</code></pre>`))).toContain(
      `<pre><code>${code}</code></pre>`,
    );
  });

  it("keeps long commands scrollable", () => {
    for (const command of [
      "git clone https://github.com/cloudflare/cloudflare-docs",
      "npm install typescript eslint prettier webpack rollup esbuild",
    ]) {
      const block = `<pre><code>${command}</code></pre>`;
      expect(render(richText(block))).toContain(block);
    }
  });

  it("wraps long quotes and preserves column alignment in tables", () => {
    const quote = "This is a long quotation that should wrap on small screens.";
    const table = "name          description          last updated";
    const source = `<pre><code>${quote}</code></pre><pre><code>${table}</code></pre>`;
    const output = render(richText(source));

    expect(output).toContain(`<pre class="wrap"><code>${quote}</code></pre>`);
    expect(output).toContain(`<pre><code>${table}</code></pre>`);
  });
});

describe("comments", () => {
  const reply: Comment = { comments: [], content: "<p>reply</p>", id: 3, user: "bob" };
  const thread: readonly Comment[] = [
    { comments: [reply], comments_count: 1, content: "<p>first</p>", id: 1, user: "alice" },
    { comments: [], deleted: true, id: 2 },
  ];
  const output = comments(thread)
    .map((item) => item.value)
    .join("");

  it("links each comment to its neighbors", () => {
    expect(output).toContain('<article class="comment" id="comment-1">');
    expect(output).toContain('<a class="text-link" href="#comment-2">next</a>');
    expect(output).toContain('<a class="text-link" href="#comment-1">prev</a>');
    expect(output).toContain('<span class="closed-label">[2 more]</span>');
  });

  it("links replies to their root and parent", () => {
    const nested = output.slice(output.indexOf('id="comment-3"'));

    expect(nested).toContain('<a class="text-link" href="#comment-1">root</a>');
    expect(nested).toContain('<a class="text-link" href="#comment-1">parent</a>');
    expect(nested).toContain('<a class="text-link" data-prefetch href="/user/bob">bob</a>');
  });

  it("labels deleted comments", () => {
    expect(output).toContain("<div>deleted</div>");
  });
});

describe("feedItem", () => {
  const story = {
    comments_count: 1,
    domain: "example.com",
    id: 42,
    points: 1,
    time: 0,
    time_ago: "1 hour ago",
    title: "Tabs <vs> spaces",
    type: "link",
    url: "https://example.com/a?b=1&c=2",
    user: "alice",
  };

  it("escapes the title and links out to safe URLs", () => {
    const output = feedItem(story, 7).value;

    expect(output).toContain('<span aria-hidden="true" class="feed-index">7</span>');
    expect(output).toContain(
      '<a class="story-link" href="https://example.com/a?b=1&amp;c=2" rel="noreferrer noopener">',
    );
    expect(output).toContain("Tabs &lt;vs&gt; spaces");
    expect(output).toContain("<span>1 point</span>");
    expect(output).toContain('<span class="visually-hidden">1 comment</span>');
    expect(output).not.toContain("data-compact");
  });

  it("fits long fields independently while keeping the complete story and counts", () => {
    const title = "How to keep a long headline and its domain readable";
    const output = feedItem(
      {
        ...story,
        title,
        user: "theanonymousone",
        points: 12345,
        comments_count: 1000,
      },
      1,
    ).value;

    expect(output).toContain("<h2 data-compact>");
    expect(output).toContain(title);
    expect(output).toContain(
      'class="story-author" data-compact data-prefetch href="/user/theanonymousone">theanonymousone</a>',
    );
    expect(output).toContain('class="score" data-compact');
    expect(output).toContain("12345 points");
    expect(output).toContain('<span class="story-age">1 hour ago</span>');
    expect(output).toContain('<span aria-hidden="true" data-compact>1000</span>');
    expect(output).toContain('<span class="visually-hidden">1000 comments</span>');
  });

  it("links unsafe or missing URLs to the discussion", () => {
    const output = feedItem({ ...story, url: "javascript:alert(1)" }, 1).value;

    expect(output).toContain('<a class="story-link" data-prefetch href="/post/42">');
    expect(output).not.toContain("javascript:");
  });

  it("keeps the discussion button on job posts with zero comments", () => {
    const job = { ...story, type: "job", points: null, user: null, comments_count: 0 };
    const output = feedItem(job, 13).value;

    expect(output).toContain('<a class="story-comments" data-prefetch href="/post/42">');
    expect(output).toContain('<span aria-hidden="true">0</span>');
    expect(output).toContain('<span class="visually-hidden">0 comments</span>');
    expect(output).toContain('<p class="meta">1 hour ago</p>');
  });

  it("underlines matched search terms", () => {
    const titleSegments = [
      { match: false, text: "Tabs " },
      { match: true, text: "<vs>" },
    ];

    expect(feedItem({ ...story, titleSegments }, 1).value).toContain(
      "Tabs <mark>&lt;vs&gt;</mark>",
    );
  });
});

describe("paletteResults", () => {
  const params = { page: 1, query: 'tabs "vs" <spaces>', range: "all", sort: "relevance" } as const;
  const item = {
    comments_count: 1,
    domain: "example.com",
    id: 42,
    points: 1,
    time: 0,
    time_ago: "1 hour ago",
    title: "Tabs <vs> spaces",
    type: "story",
    url: "https://example.com/a",
    user: "alice",
  };

  it("lists each story as an option that opens its discussion", () => {
    const output = paletteResults(params, { items: [item], totalHits: 1, totalPages: 1 });

    expect(output.startsWith('<div data-status="1 result">')).toBe(true);
    expect(output).toContain('href="/post/42" id="palette-option-42" role="option"');
    expect(output).toContain(
      'Tabs &lt;vs&gt; spaces<span class="faint domain"> (example.com)</span>',
    );
    expect(output).toContain(
      "<span>alice</span> <span>1 point</span> <span>1 comment</span> <span>1 hour ago</span>",
    );
    expect(output).not.toContain("example.com/a");
    expect(output).not.toContain("palette-option-all");
  });

  it("links to every result when there are more than it lists", () => {
    const output = paletteResults(params, { items: [item], totalHits: 2, totalPages: 1 });

    expect(output).toContain('href="/search?q=tabs+%22vs%22+%3Cspaces%3E" id="palette-option-all"');
    expect(output).toContain("<span>All 2 results</span>");
  });

  it("says so when nothing matches", () => {
    const output = paletteResults(params, { items: [], totalHits: 0, totalPages: 0 });

    expect(output).toMatch(/^<div data-status="No results">\s*<\/div>$/u);
  });
});

describe("layout", () => {
  it("builds the document around the content", () => {
    const output = layout({ path: "/ask", title: "Ask" }, "a < b");

    expect(output.startsWith("<!doctype html>")).toBe(true);
    expect(output).toContain("<title>Ask | Super HN</title>");
    expect(output).toContain('<link rel="canonical" href="https://superhn.org/ask"');
    expect(output).toContain(
      '<a aria-current="page" class="nav-link selected" data-prefetch href="/ask">',
    );
    expect(output).toContain('<main id="content">a &lt; b</main>');
    expect(output).not.toContain('name="robots"');
  });

  it("puts the search palette, its script, and a link that works without it on every page", () => {
    const output = layout({ path: "/ask" }, "");

    expect(output).toMatch(/<script src="[^"]*palette[^"]*\.js" type="module"><\/script>/u);
    expect(output).toContain(
      '<a aria-label="Search Hacker News" class="icon-link search-trigger" href="/search"',
    );
    expect(output).not.toContain("search-trigger-label");
    expect(output).toContain('<kbd class="search-trigger-kbd" hidden></kbd>');
    expect(output).toContain(
      '<dialog aria-label="Search Hacker News" class="palette" data-min-length="2">',
    );
    expect(output).toContain('<input checked name="range" type="radio" value="all">');
    // The hint shows only while the list is empty, which a stray space would end.
    expect(output).toContain('id="palette-list" role="listbox"></div>');
  });

  it("marks the search link as current on the search page", () => {
    expect(layout({ path: "/search" }, "")).toContain(
      '<a aria-current="page" aria-label="Search Hacker News" class="icon-link search-trigger"',
    );
  });

  it("keeps structured data from closing its script element", () => {
    const output = layout({ path: "/", structuredData: { name: "</script><b>" } }, "");

    expect(output).toContain('{"name":"\\u003c/script>\\u003cb>"}');
  });
});
