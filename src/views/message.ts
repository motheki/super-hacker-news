import { html, raw } from "~/lib/template";
import styles from "~/styles/message.css?inline";

// Standalone fallback for failures outside the normal page renderer.
function message(title: string, heading: string, detail?: string) {
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title} | Super HN</title>
        <style>${raw(styles)}</style>
      </head>
      <body>
        <main>
          <h1>${heading}</h1>
          ${
            detail &&
            html`<p>${detail}</p>
              <a href="">Try again</a>`
          }
          <a href="/top">Return to Super HN</a>
        </main>
      </body>
    </html>`.value;
}

export const notFoundPage = () => message("Not found", "404 — Not found");
export const errorPage = () =>
  message("Error", "Something went wrong", "The application could not finish loading.");
export const unavailablePage = () =>
  message(
    "Temporarily unavailable",
    "Temporarily unavailable",
    "Super HN couldn’t load this page. Please try again shortly.",
  );
