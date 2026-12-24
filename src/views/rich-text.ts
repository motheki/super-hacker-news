import { parseHnHtml } from "~/lib/html";
import { attrs, html, raw } from "~/lib/template";

/** Render sanitized prose and leave code as a single escaped text node for the font. */
export function richText(source: string | undefined, className?: string) {
  const segments = source === undefined ? [] : parseHnHtml(source);
  if (segments.length === 0) return null;

  return html`<div class="${className === undefined ? "rich-text" : `rich-text ${className}`}">
    ${segments.map((segment) => {
      if (segment.kind === "html") return raw(segment.html);
      const pre = attrs({ class: segment.wrap && "wrap" });
      return html`<pre${pre}><code>${segment.code}</code></pre>`;
    })}
  </div>`;
}
