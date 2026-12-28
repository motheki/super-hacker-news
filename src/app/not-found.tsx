import { Page } from "~/views/page";

export default function NotFound() {
  return (
    <Page canonical="/404" title="Not found">
      <main id="content" className="message-page">
        <h1>404 — Not found</h1>
        <a className="text-link" data-prefetch="" href="/top">
          Return to Super HN
        </a>
      </main>
    </Page>
  );
}
