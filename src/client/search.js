import { readSearchParams, searchHref } from "~/lib/search";
import { SITE_NAME, SITE_URL } from "~/lib/site";
import { notFoundPage, unavailablePage } from "~/views/message";
import { searchContent } from "~/views/search";
import { loadData } from "./data";

export function setupSearch(main) {
  const canonical = document.createElement("link");
  canonical.rel = "canonical";
  canonical.href = SITE_URL + "/search";
  document.head.append(canonical);

  const robots = document.createElement("meta");
  robots.name = "robots";
  document.head.append(robots);
  let timer;
  let pending;

  async function show(syncForm) {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const params = readSearchParams(new URL(location.href));
    robots.content = location.search ? "noindex, follow" : "index, follow";
    if (!params) {
      main.innerHTML = notFoundPage().value;
      return;
    }
    document.title = `Search${params.query ? ": " + params.query : ""} | ${SITE_NAME}`;
    document.querySelector('meta[property="og:title"]').content = document.title;
    try {
      const results = await loadData(searchHref(params), controller.signal);
      if (controller.signal.aborted) return;
      const template = document.createElement("template");
      template.innerHTML = searchContent(params, results).value;
      const form = main.querySelector("form");
      if (form && !syncForm) {
        // Preserve the live input, focus and caret while replacing the results.
        while (form.nextSibling) form.nextSibling.remove();
        const next = template.content.querySelector("form");
        while (next.nextSibling) form.after(next.parentElement.lastChild);
      } else {
        main.replaceChildren(template.content);
      }
    } catch {
      if (!controller.signal.aborted) main.innerHTML = unavailablePage().value;
    }
  }

  function search(form, push) {
    clearTimeout(timer);
    const data = new FormData(form);
    const href = searchHref({
      query: data.get("q").trim(),
      range: data.get("range"),
      sort: data.get("sort"),
    });
    if (push && href !== location.pathname + location.search) history.pushState(null, "", href);
    else history.replaceState(null, "", href);
    void show(false);
  }

  main.addEventListener("input", (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    clearTimeout(timer);
    pending?.abort();
    timer = setTimeout(() => search(event.target.form, false), 300);
  });
  main.addEventListener("change", (event) => {
    if (event.target instanceof HTMLSelectElement) search(event.target.form, true);
  });
  main.addEventListener("submit", (event) => {
    event.preventDefault();
    search(event.target, true);
  });
  window.addEventListener("popstate", () => {
    clearTimeout(timer);
    void show(true);
  });
  return show(true);
}
