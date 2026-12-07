import "~/lib/prism-setup";
import Prism from "prismjs";
// Grammars register on the Prism global, so a grammar must follow the ones it
// extends. Core already includes markup, css, clike, and javascript.
import "prismjs/components/prism-c.js";
import "prismjs/components/prism-cpp.js";
import "prismjs/components/prism-csharp.js";
import "prismjs/components/prism-go.js";
import "prismjs/components/prism-java.js";
import "prismjs/components/prism-kotlin.js";
import "prismjs/components/prism-ruby.js";
import "prismjs/components/prism-markup-templating.js";
import "prismjs/components/prism-php.js";
import "prismjs/components/prism-jsx.js";
import "prismjs/components/prism-typescript.js";
import "prismjs/components/prism-tsx.js";
import "prismjs/components/prism-bash.js";
import "prismjs/components/prism-clojure.js";
import "prismjs/components/prism-diff.js";
import "prismjs/components/prism-haskell.js";
import "prismjs/components/prism-json.js";
import "prismjs/components/prism-lisp.js";
import "prismjs/components/prism-python.js";
import "prismjs/components/prism-rust.js";
import "prismjs/components/prism-scheme.js";
import "prismjs/components/prism-sql.js";
import "prismjs/components/prism-swift.js";
import "prismjs/components/prism-toml.js";
import "prismjs/components/prism-yaml.js";
import "prismjs/components/prism-zig.js";
import type { CodeLanguage } from "~/lib/code";
import { escapeHtml } from "~/lib/template";

/** Highlight source text as HTML. Unknown languages render as escaped text. */
export function highlight(code: string, lang: CodeLanguage) {
  const grammar = Prism.languages[lang];

  return grammar === undefined ? escapeHtml(code) : Prism.highlight(code, grammar, lang);
}
