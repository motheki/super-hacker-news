// Search as you type. Inlined into /search by src/routes/search.ts, which works without it.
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
      // Never rewrite the field being typed in.
      if (isField && current !== document.activeElement && "value" in control) {
        current.value = String(control.value);
      }
    }
  }
  while (form.nextSibling !== null) form.nextSibling.remove();
  const results = [];
  for (let node = nextForm.nextSibling; node !== null; node = node.nextSibling) results.push(node);
  form.after(...results);
  document.title = next.title;

  return true;
}

/**
 * Show the results at `href` in place. Resolves to false when that was not possible.
 * @param {string} href
 * @param {boolean} syncForm
 */
async function show(href, syncForm) {
  pending?.abort();
  pending = new AbortController();
  const response = await fetch(href, { headers: { accept: "text/html" }, signal: pending.signal });
  if (!response.ok) return false;
  const next = new DOMParser().parseFromString(await response.text(), "text/html");
  if (!document.startViewTransition) return swap(next, syncForm);

  let swapped = false;
  await document.startViewTransition(() => {
    swapped = swap(next, syncForm);
  }).updateCallbackDone;

  return swapped;
}

/** @param {unknown} error */
const isAbort = (error) => error instanceof DOMException && error.name === "AbortError";

/**
 * @param {HTMLFormElement} form
 * @param {"push" | "replace"} history
 */
async function search(form, history) {
  clearTimeout(timer);
  const href = searchUrl(form);
  if (href === `${location.pathname}${location.search}`) return;
  try {
    // Errors and unexpected pages fall back to a normal navigation.
    if (!(await show(href, false))) return location.assign(href);
  } catch (error) {
    return isAbort(error) ? undefined : location.assign(href);
  }
  if (history === "push") window.history.pushState(null, "", href);
  else window.history.replaceState(null, "", href);
}

// Search as you type; replace history so Back leaves search instead of replaying keystrokes.
document.addEventListener("input", (event) => {
  const form = searchForm(event.target);
  if (form === null || !(event.target instanceof HTMLInputElement)) return;
  clearTimeout(timer);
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
  show(location.href, true).then(
    (shown) => shown || location.reload(),
    (error) => isAbort(error) || location.reload(),
  );
});
