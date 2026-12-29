import "server-only";
import { decodeHTML, decodeHTMLAttribute } from "entities";
import { escapeHtml } from "~/lib/template";
import sanitizeHtml from "sanitize-html";
import { type CodeBlock, describeCode } from "~/lib/code";
import { isInternalPath, replaceHnPostLinks } from "~/lib/link";

export type RichTextSegment =
  | { readonly kind: "html"; readonly html: string }
  | ({ readonly kind: "code" } & CodeBlock);

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedAttributes: {
    a: ["href", "rel"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: {
    a: (tagName, attributes: Readonly<Record<string, string>>) => {
      const href = attributes.href && replaceHnPostLinks(attributes.href);
      return {
        tagName,
        attribs: {
          ...attributes,
          ...(href ? { href } : {}),
          ...(href && isInternalPath(href) ? {} : { rel: "noreferrer noopener" }),
        },
      };
    },
  },
};

// The sanitizer normalizes Hacker News code blocks to exactly this shape and
// escapes any literal "<" inside them, so the match cannot end early.
const CODE_BLOCK_REGEXP = /<pre><code>([\s\S]*?)<\/code><\/pre>/gu;
const TAG_REGEXP = /<[^>]*>/gu;
const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
  "&quot;": '"',
};

/** Recover source text from sanitized markup. The HTML template escapes it on output. */
const toPlainText = (html: string) =>
  html
    .replaceAll(TAG_REGEXP, "")
    .replaceAll(/&(?:amp|gt|lt|quot);/gu, (entity) => ENTITIES[entity] ?? entity);

// Match a complete, unnested HN token at the very next '<'. Never skip
// an unrecognized tag. Only text without '<' is copied from the source.
// Attribute values are decoded, protocol-checked and escaped on output.
const HN_TOKEN =
  /<p>|<i>([^<]*)<\/i>|<a href="([^"<>]+)"(?: rel="nofollow")?>([^<]*)<\/a>|<pre><code>([^<]*)<\/code><\/pre>/uy;

function simpleMarkup(source: string): RichTextSegment[] | null {
  const segments: RichTextSegment[] = [];
  let text = "";
  let offset = 0;
  let paragraph = false;
  function flush() {
    if (paragraph) text += "</p>";
    if (text.trim()) segments.push({ kind: "html", html: text });
    paragraph = false;
    text = "";
  }
  for (;;) {
    const start = source.indexOf("<", offset);
    if (start < 0) break;
    text += source.slice(offset, start);
    HN_TOKEN.lastIndex = start;
    const token = HN_TOKEN.exec(source);
    if (!token) return null;
    offset = HN_TOKEN.lastIndex;
    const [, italic, link, label, code] = token;
    if (italic !== undefined) {
      text += `<i>${italic}</i>`;
    } else if (link !== undefined) {
      const href = replaceHnPostLinks(decodeHTMLAttribute(link));
      const internal = isInternalPath(href);
      if (!internal && !/^https?:\/\//iu.test(href)) return null;
      const rel = internal ? "" : ' rel="noreferrer noopener"';
      text += `<a href="${escapeHtml(href)}"${rel}>${label}</a>`;
    } else if (code !== undefined) {
      flush();
      const block = describeCode(decodeHTML(code));
      if (block.code) segments.push({ kind: "code", ...block });
    } else {
      text += paragraph ? "</p><p>" : "<p>";
      paragraph = true;
    }
  }
  text += source.slice(offset);
  flush();
  return segments;
}

/** Sanitize Hacker News markup and separate its code blocks from its prose. */
export function parseHnHtml(html: string): RichTextSegment[] {
  // HN separates plain paragraphs with literal <p>. In HTML text, only
  // a literal '<' can open markup. Most comments need no further parsing.
  if (!/<(?!p>)/u.test(html)) {
    if (!html.trim()) return [];
    return [{ kind: "html", html: html.includes("<p>") ? html + "</p>" : html }];
  }
  const simple = simpleMarkup(html);
  if (simple) return simple;
  const sanitized = sanitizeHtml(html, sanitizeOptions);
  const segments: RichTextSegment[] = [];
  const addHtml = (value: string) => {
    if (value.trim().length > 0) segments.push({ kind: "html", html: value });
  };

  let offset = 0;
  for (const match of sanitized.matchAll(CODE_BLOCK_REGEXP)) {
    addHtml(sanitized.slice(offset, match.index));
    const block = describeCode(toPlainText(match[1] ?? ""));
    if (block.code.length > 0) segments.push({ kind: "code", ...block });
    offset = match.index + match[0].length;
  }
  addHtml(sanitized.slice(offset));

  return segments;
}
