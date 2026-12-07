import { highlight } from "~/lib/highlight";
import { parseHnHtml } from "~/lib/html";
import { html, raw } from "~/lib/template";

/** Render untrusted Hacker News markup: sanitized prose plus highlighted code blocks. */
export function richText(source: string | undefined, className?: string) {
  const segments = source === undefined ? [] : parseHnHtml(source);
  if (segments.length === 0) return null;

  return html`<div class="${className === undefined ? "rich-text" : `rich-text ${className}`}">
    ${segments.map((segment) => {
      if (segment.kind === "html") return raw(segment.html);
      const language = `language-${segment.lang}`;
      const code = highlight(segment.code, segment.lang);

      // Whitespace inside <pre> is content, so this is not an html template.
      return raw(
        `<pre class="${segment.wrap ? `wrap ${language}` : language}"><code class="${language}">${code}</code></pre>`,
      );
    })}
  </div>`;
}
