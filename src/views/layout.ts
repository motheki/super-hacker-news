import { html } from "~/lib/template";
import { header } from "~/views/header";
import { palette } from "~/views/palette";

export function layout(path: string) {
  return html`<a class="skip-link" href="#content">Skip to content</a>
    <div class="site-shell">
      ${header(path)}
      <main id="content"><p class="meta" role="status">Loading…</p></main>
    </div>
    ${palette()}`.value;
}
