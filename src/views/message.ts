import { html } from "~/lib/template";
import { layout } from "~/views/layout";

export const notFoundPage = () =>
  layout(
    { path: "/404", title: "Not found" },
    html`<section class="message-page">
      <h1>404 — Not found</h1>
      <a class="text-link" data-prefetch href="/top">Return to Super HN</a>
    </section>`,
  );

export const errorPage = () =>
  layout(
    { path: "/500", title: "Error" },
    html`<section class="message-page">
      <h1>Something went wrong</h1>
      <p>The application could not finish loading.</p>
      <a class="text-link" href="">Try again</a>
    </section>`,
  );

export const unavailablePage = () =>
  layout(
    { path: "/503", title: "Temporarily unavailable" },
    html`<section class="message-page">
      <h1>Temporarily unavailable</h1>
      <p>Hacker News could not be reached. Try again shortly.</p>
      <a class="text-link" href="">Try again</a>
    </section>`,
  );
