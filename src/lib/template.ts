/**
 * A small HTML template tag. Interpolated strings are escaped; only `Markup`
 * values (other templates, or text passed through `raw`) are inserted as-is.
 */

const ESCAPES: Readonly<Record<string, string>> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&#39;",
  "<": "&lt;",
  ">": "&gt;",
};

export const escapeHtml = (value: string) =>
  value.replaceAll(/["&'<>]/gu, (character) => ESCAPES[character] ?? character);

/** HTML that is safe to emit without escaping. */
export class Markup {
  readonly value: string;

  constructor(value: string) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

export type Renderable =
  | Markup
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly Renderable[];

type AttributeValue = string | number | boolean | null | undefined;

/** Mark already-safe HTML, such as sanitized or highlighted markup. */
export const raw = (value: string) => new Markup(value);

function render(value: Renderable): string {
  if (value instanceof Markup) return value.value;
  if (typeof value === "string") return escapeHtml(value);
  if (typeof value === "number") return String(value);
  if (typeof value === "object" && value !== null) return value.map(render).join("");

  return "";
}

const collapsed = new WeakMap<TemplateStringsArray, readonly string[]>();

/**
 * Source indentation is not content: fold each line break into one space, or
 * into nothing where it only wraps the end of a tag.
 */
function collapse(strings: TemplateStringsArray) {
  let parts = collapsed.get(strings);
  if (parts === undefined) {
    parts = strings.map((part) =>
      part.replaceAll(/\s*\n\s*(?=\/?>)/gu, "").replaceAll(/\s*\n\s*/gu, " "),
    );
    collapsed.set(strings, parts);
  }

  return parts;
}

export function html(strings: TemplateStringsArray, ...values: readonly Renderable[]) {
  const parts = collapse(strings);
  let output = parts[0] ?? "";
  for (const [index, value] of values.entries()) {
    output += render(value) + (parts[index + 1] ?? "");
  }

  return new Markup(output);
}

/**
 * Render attributes with a leading space each. `true` emits a bare attribute;
 * `false`, `null`, and `undefined` omit it.
 */
export function attrs(attributes: Readonly<Record<string, AttributeValue>>) {
  let output = "";
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    output += value === true ? ` ${name}` : ` ${name}="${escapeHtml(String(value))}"`;
  }

  return new Markup(output);
}

/**
 * A `<script>` or `<style>` element. Their content is raw text rather than
 * HTML, so it is inserted unescaped and must never contain untrusted input.
 */
export function rawTextElement(
  tag: "script" | "style",
  content: string,
  attributes: Readonly<Record<string, AttributeValue>> = {},
) {
  return new Markup(`<${tag}${attrs(attributes).value}>${content}</${tag}>`);
}
