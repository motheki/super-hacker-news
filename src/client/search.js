// Search as you type. Loaded by /search (src/routes/search.ts), which works without it.
// Results are fetched as the same server-rendered page and swapped in below the form, so the
// input keeps its focus and caret while typing.

const DEBOUNCE_MS = 300;
const FORM = "form[data-search-form]";

/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;
/** @type {AbortController | undefined} */
let pending;

/** @param {EventTarget | null} target */
const searchForm = (target) =>
  target instanceof Element ? /** @type {HTMLFormElement | null} */ (target.closest(FORM)) : null;

/**
 * Mirror searchHref(): drop defaults so equal searches share one cached page.
 * @param {HTMLFormElement} form
 */
function searchUrl(form) {
  const data = new FormData(form);
  /** @param {string} name @param {string} fallback */
  const field = (name, fallback) => {
    const value = data.get(name);
    return typeof value === "string" ? value : fallback;
  };
  const params = new URLSearchParams();
  const query = field("q", "").trim();
  const range = field("range", "all");
  const sort = field("sort", "relevance");
  if (query.length > 0) params.set("q", query);
  if (sort !== "relevance") params.set("sort", sort);
  if (range !== "all") params.set("range", range);
  const search = params.toString();

  return search.length > 0 ? `/search?${search}` : "/search";
}

/**
 * Replace everything after the form with the results from another search page.
 * @param {Document} next
 * @param {boolean} syncForm Also copy the form's values, for Back and Forward.
 */
function swap(next, syncForm) {
  const form = document.querySelector(FORM);
  const nextForm = next.querySelector(FORM);
  if (!(form instanceof HTMLFormElement) || !(nextForm instanceof HTMLFormElement)) return false;

  if (syncForm) {
    for (const control of nextForm.elements) {
      const current = form.elements.namedItem(control.getAttribute("name") ?? "");
      const isField = current instanceof HTMLInputElement || current instanceof HTMLSelectElement;
      if (isField && "value" in control) {
        current.value = String(control.value);
      }
    }
  }
  while (form.nextSibling !== null) form.nextSibling.remove();
  const results = [];
  for (let node = nextForm.nextSibling; node !== null; node = node.nextSibling) results.push(node);
  form.after(...results);
  document.title = next.title;
  for (const selector of [
    'meta[name="robots"]',
    'meta[property="og:title"]',
    'meta[name="twitter:title"]',
  ]) {
    document.head.querySelector(selector)?.remove();
    const tag = next.head.querySelector(selector);
    if (tag) document.head.append(tag);
  }

  return true;
}

/**
 * Update results without losing focus. An outage should leave a usable form,
 * without resubmitting the same failed request as a full navigation.
 * @param {string} href
 * @param {boolean} syncForm
 */
async function show(href, syncForm) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
  try {
    const response = await fetch(href, { headers: { accept: "text/html" }, signal });
    if (response.ok) {
      const body = await response.text();
      signal.throwIfAborted();
      if (swap(new DOMParser().parseFromString(body, "text/html"), syncForm)) return true;
      // Unexpected document. Let normal navigation handle it.
      location.assign(href);
      return false;
    }
  } catch {
    // A timeout or network error needs the same feedback as an upstream outage.
  }
  if (controller.signal.aborted) return false;

  const form = document.querySelector(FORM);
  if (form instanceof HTMLFormElement) {
    if (syncForm) {
      const params = new URLSearchParams(location.search);
      for (const control of form.elements) {
        if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
          control.value =
            params.get(control.name) ??
            (control instanceof HTMLSelectElement ? control.options[0].value : "");
        }
      }
    }
    while (form.nextSibling) form.nextSibling.remove();
    const error = document.createElement("p");
    error.setAttribute("role", "alert");
    error.textContent = "Search is unavailable. Press Enter to retry.";
    form.after(error);
    document.title = "Search unavailable | Super HN";
  }
  return false;
}

/**
 * @param {HTMLFormElement} form
 * @param {"push" | "replace"} history
 */
async function search(form, history) {
  clearTimeout(timer);
  const href = searchUrl(form);
  // After Back, the URL can already be current while the old results are still visible.
  if (!(await show(href, false))) return;
  if (history === "push" && href !== location.pathname + location.search) {
    window.history.pushState(null, "", href);
  } else {
    window.history.replaceState(null, "", href);
  }
}

// Search as you type; replace history so Back leaves search instead of replaying keystrokes.
document.addEventListener("input", (event) => {
  const form = searchForm(event.target);
  if (form === null || !(event.target instanceof HTMLInputElement)) return;
  clearTimeout(timer);
  pending?.abort();
  timer = setTimeout(() => void search(form, "replace"), DEBOUNCE_MS);
});

document.addEventListener("change", (event) => {
  const form = searchForm(event.target);
  if (form !== null && event.target instanceof HTMLSelectElement) void search(form, "push");
});

document.addEventListener("submit", (event) => {
  const form = searchForm(event.target);
  if (form === null) return;
  event.preventDefault();
  void search(form, "push");
});

// Back and Forward between searches made on this page: render the entry's URL again.
window.addEventListener("popstate", () => {
  clearTimeout(timer);
  void show(location.href, true);
});
