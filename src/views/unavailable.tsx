import { markUnavailable } from "~/lib/page-response";
import { Page } from "./page";

export function Unavailable() {
  markUnavailable();
  return (
    <Page canonical="/503" title="Temporarily unavailable" noindex>
      <main id="content" className="message-page">
        <h1>Temporarily unavailable</h1>
        <p>Hacker News could not be reached. Try again shortly.</p>
        <a className="text-link" href="">
          Try again
        </a>
      </main>
    </Page>
  );
}
