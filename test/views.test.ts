import { describe, expect, it } from "vite-plus/test";
import type { Comment } from "~/lib/post";
import { comments } from "~/views/comment";
import { layout } from "~/views/layout";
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

  it("highlights code blocks with Prism and preserves their whitespace", () => {
    const source = "<pre><code>  fn main() {\n      let mut total = 0;\n  }\n</code></pre>";
    const output = render(richText(source));

    expect(output).toContain('<pre class="language-rust"><code class="language-rust">');
    expect(output).toContain('<span class="token keyword">fn</span>');
    expect(output).toContain("\n    <span");
  });

  it("escapes code it cannot identify", () => {
    const output = render(richText("<pre><code>a &lt;b&gt; c</code></pre>"));

    expect(output).toContain(
      '<pre class="language-plaintext"><code class="language-plaintext">a &lt;b> c</code></pre>',
    );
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
    expect(output).toContain("<span>1 comment</span>");
  });

  it("links unsafe or missing URLs to the discussion", () => {
    const output = feedItem({ ...story, url: "javascript:alert(1)" }, 1).value;

    expect(output).toContain('<a class="story-link" data-prefetch href="/post/42">');
    expect(output).not.toContain("javascript:");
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

  it("keeps structured data from closing its script element", () => {
    const output = layout({ path: "/", structuredData: { name: "</script><b>" } }, "");

    expect(output).toContain('{"name":"\\u003c/script>\\u003cb>"}');
  });
});
