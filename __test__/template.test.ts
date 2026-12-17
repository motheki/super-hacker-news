import { describe, expect, it } from "vite-plus/test";
import { attrs, html, raw, rawTextElement } from "~/lib/template";

// The formatter rewraps `html` templates. An alias keeps the exact source
// whitespace that these tests are about.
const template = html;

describe("html", () => {
  it("escapes interpolated text", () => {
    const title = `<script>alert("x")</script> & 'more'`;

    expect(html`<h1>${title}</h1>`.value).toBe(
      "<h1>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;more&#39;</h1>",
    );
  });

  it("inserts nested templates and raw markup unescaped", () => {
    const item = html`<li>${"a < b"}</li>`;

    expect(template`<ul>${[item, raw("<li><b>bold</b></li>")]}</ul>`.value).toBe(
      "<ul><li>a &lt; b</li><li><b>bold</b></li></ul>",
    );
  });

  it("renders numbers and skips empty values", () => {
    expect(html`<p>${0}${false}${null}${undefined}${true}${""}</p>`.value).toBe("<p>0</p>");
  });

  it("folds source line breaks into single spaces", () => {
    const markup = template`<p>
      one
      <b>two</b>
    </p>`;

    expect(markup.value).toBe("<p> one <b>two</b> </p>");
  });

  it("drops line breaks that only wrap the end of a tag", () => {
    const markup = template`<a
      href="/top"
    >
      <img
        alt=""
      />
    </a>`;

    expect(markup.value).toBe('<a href="/top"> <img alt=""/> </a>');
  });

  it("leaves line breaks inside interpolated values alone", () => {
    expect(html`<pre>${"a\n  b"}</pre>`.value).toBe("<pre>a\n  b</pre>");
  });
});

describe("attrs", () => {
  it("omits absent attributes and escapes values", () => {
    const markup = attrs({
      "aria-current": undefined,
      autofocus: true,
      class: 'a "b"',
      hidden: false,
      maxlength: 200,
      rel: null,
    });

    expect(markup.value).toBe(' autofocus class="a &quot;b&quot;" maxlength="200"');
  });
});

describe("rawTextElement", () => {
  it("does not escape script content", () => {
    expect(rawTextElement("script", "if (a < b) run();", { type: "module" }).value).toBe(
      '<script type="module">if (a < b) run();</script>',
    );
  });
});
