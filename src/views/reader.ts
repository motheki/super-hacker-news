import { html, rawTextElement } from "~/lib/template";
import { layout } from "~/views/layout";

export function reader(src: string, imports: string[]) {
  return layout(
    {
      path: "/reader.html",
      reader: true,
      head: html`${imports.map((path) => html`<link rel="modulepreload" href="/${path}" />`)}${rawTextElement("script", "", { id: "reader-module", type: "module", src })}`,
    },
    html`<section class="message-page">
      <p role="status">Loading…</p>
      <noscript
        ><p>This reader needs JavaScript. Use the link below to read without it.</p></noscript
      >
      <a class="text-link" href="/render">Open the server-rendered page</a>
    </section>`,
  );
}
