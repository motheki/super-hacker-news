import { deepStrictEqual, match, doesNotMatch, strictEqual } from "node:assert";
import { mock, test } from "bun:test";
import { deliverDocument } from "../src/lib/response";

await mock.module("server-only", () => ({}));
const { parseHnHtml } = await import("../src/lib/html");
const { feedContent } = await import("../src/views/feed");
const { TOPICS } = await import("../src/lib/topic");

const retry = () =>
  new Response("Try again", {
    status: 503,
    headers: { "retry-after": "60", "cache-control": "no-store" },
  });

test("renderer termination returns a retry page even for an empty stream", async () => {
  for (const body of [
    null,
    "",
    new ReadableStream({
      start(c) {
        c.close();
      },
    }),
  ]) {
    const result = await deliverDocument(async () => new Response(body, { status: 503 }), retry);
    strictEqual(result.status, 503);
    strictEqual(result.headers.get("cache-control"), "no-store");
    strictEqual(result.headers.get("retry-after"), "60");
    strictEqual(await result.text(), "Try again");
  }
});

test("successful streams pass through untouched and existing error pages survive", async () => {
  const ok = new Response("News");
  strictEqual(await deliverDocument(async () => ok, retry), ok);
  strictEqual(ok.bodyUsed, false);
  const result = await deliverDocument(
    async () => new Response("Already handled", { status: 503, headers: { "retry-after": "12" } }),
    retry,
  );
  strictEqual(await result.text(), "Already handled");
  strictEqual(result.headers.get("retry-after"), "12");
});

test("plain paragraphs render as text while unexpected markup still gets sanitized", () => {
  deepStrictEqual(parseHnHtml("hello<p>&lt;script&gt;"), [
    { kind: "html", html: "hello<p>&lt;script&gt;</p>" },
  ]);
  for (const fragment of [
    '<p onclick="bad()">text',
    "<p><script>bad()</script>",
    "<P><img src=x onerror=bad()>",
    '<p><a href="javascript:bad()">bad</a>',
    "<p><svg onload=bad()>",
  ]) {
    doesNotMatch(
      JSON.stringify(parseHnHtml(fragment)),
      /bad\(\)|javascript:|onclick|onerror|onload|<script/iu,
    );
  }
  match(
    JSON.stringify(parseHnHtml('<a href="https://news.ycombinator.com/item?id=123">HN</a>')),
    /\/post\/123/u,
  );
});

test("direct feed rendering escapes headlines, validates links and preserves pagination", () => {
  const markup = feedContent(TOPICS[0], 2, [
    {
      id: 12,
      title: '<script>"&',
      time: 1,
      time_ago: "now",
      comments_count: 1,
      type: "story",
      url: "javascript:alert(1)",
    },
  ]).value;
  match(markup, /&lt;script&gt;&quot;&amp;/u);
  doesNotMatch(markup, /javascript:|<script/u);
  match(markup, /href="\/post\/12"/u);
  match(markup, /href="\/top\/3"/u);
  match(markup, /feed-index">31</u);
});

test("only complete HN tokens bypass general parsing and attributes are re-escaped", () => {
  const source =
    '<p><i>hello</i> <a href="https:&#x2F;&#x2F;example.com&#x2F;?q=&quot; onclick=&quot;x" rel="nofollow">link</a><pre><code>  &lt;script&gt;&#x27;</code></pre>';
  deepStrictEqual(parseHnHtml(source), [
    {
      kind: "html",
      html: '<p><i>hello</i> <a href="https://example.com/?q=&quot; onclick=&quot;x" rel="noreferrer noopener">link</a></p>',
    },
    { kind: "code", code: "<script>'", wrap: false },
  ]);
  for (const input of [
    '<a href="javascript&#58;alert(1)">link</a>',
    "<i><script>alert(1)</script></i>",
    '<p>ok<a href="https://example.com" onfocus="alert(1)">link</a>',
    "<i>first</i><svg onload=alert(1)><p>last",
    '<a href="https://example.com"><img src=x onerror=alert(1)></a>',
  ])
    doesNotMatch(JSON.stringify(parseHnHtml(input)), /alert\(1\)|<script|<svg|<img|javascript:/iu);
});
