import { html } from "~/lib/template";

export const notFoundPage = () =>
  html`<section class="message-page">
    <h1>404 — Not found</h1>
    <a class="text-link" data-prefetch href="/top">Return to Super HN</a>
  </section>`;

export const unavailablePage = () =>
  html`<section class="message-page">
    <h1>Temporarily unavailable</h1>
    <p>Hacker News could not be reached. Try again shortly.</p>
    <a class="text-link" href="">Try again</a>
  </section>`;
