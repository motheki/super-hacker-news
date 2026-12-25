import { readSearchParams } from "~/lib/search";
import { paletteResults } from "~/views/palette";
import { loadData } from "./data";

export function setupPalette() {
  const DEBOUNCE_MS = 150;
  const IS_APPLE = /Mac|iP(?:hone|ad|od)/u.test(navigator.platform);

  const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("dialog.palette"));
  const form = /** @type {HTMLFormElement} */ (dialog.querySelector("form"));
  const input = /** @type {HTMLInputElement} */ (form.elements.namedItem("q"));
  const ranges = /** @type {RadioNodeList} */ (form.elements.namedItem("range"));
  const list = /** @type {HTMLElement} */ (dialog.querySelector("[role=listbox]"));
  const status = /** @type {HTMLElement} */ (dialog.querySelector("[role=status]"));
  const trigger = /** @type {HTMLAnchorElement} */ (document.querySelector("a.search-trigger"));
  const minLength = Number(dialog.dataset.minLength);
  // Browsers without modal dialogs keep the plain link.
  const SUPPORTED = typeof dialog.showModal === "function";

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {AbortController | undefined} */
  let pending;
  /** The search whose results are listed, and their status line. */
  let shown = "";
  let shownStatus = "";
  /** The highlighted option, which Enter opens. @type {Element | null} */
  let active = null;

  /**
   * The search as a query string, or null while the query is too short. Mirrors searchHref() in
   * src/lib/search.ts: defaults are left out so equal searches share one cached response.
   */
  function searchQuery() {
    const query = input.value.trim();
    if (query.length < minLength) return null;
    const params = new URLSearchParams({ q: query });
    if (ranges.value !== "all") params.set("range", ranges.value);

    return params.toString();
  }

  /**
   * @param {Element | null} option
   * @param {boolean} reveal Scroll the option into view, for keyboard movement.
   */
  function highlight(option, reveal) {
    if (option === active) return;
    active?.removeAttribute("aria-selected");
    active = option;
    if (option === null) return input.removeAttribute("aria-activedescendant");
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    if (reveal) option.scrollIntoView({ block: "nearest" });
  }

  /**
   * @param {string} search
   * @param {Iterable<Element>} options
   * @param {string} label
   */
  function show(search, options, label) {
    highlight(null, false);
    list.replaceChildren(...options);
    list.scrollTop = 0;
    shown = search;
    shownStatus = label;
    status.textContent = label;
  }

  /** @param {string} search */
  async function load(search) {
    const controller = new AbortController();
    pending = controller;
    /** @type {HTMLElement | null} */
    let results = null;
    try {
      const data = await loadData(`/search/suggest?${search}`, controller.signal);
      const params = readSearchParams(new URL("/search?" + search, location.origin));
      if (data && params) {
        const template = document.createElement("template");
        template.innerHTML = paletteResults(params, data);
        results = /** @type {HTMLElement | null} */ (template.content.firstElementChild);
      }
    } catch {
      // Offline, or aborted by a newer search.
    }
    if (controller.signal.aborted) return;
    // A failed search is not remembered, so typing or reopening tries it again.
    if (results === null) show("", [], "Search is unavailable");
    else show(search, results.children, results.dataset.status ?? "");
  }

  /**
   * Bring the results in line with the form.
   * @param {number} delay How long to wait for more typing.
   */
  function update(delay) {
    clearTimeout(timer);
    pending?.abort();
    const search = searchQuery();
    if (search === null) return show("", [], "");
    if (search === shown) {
      status.textContent = shownStatus;
      return;
    }
    // The previous results stay listed until the new ones arrive.
    status.textContent = "Searching…";
    timer = setTimeout(() => void load(search), delay);
  }

  // The on-screen keyboard covers the bottom of the page without resizing it, so the panel's
  // height comes from the visible part of the viewport.
  function fit() {
    const height = window.visualViewport?.height;
    if (height !== undefined) dialog.style.setProperty("--viewport-height", `${height}px`);
  }

  function open() {
    if (dialog.open) return;
    fit();
    dialog.showModal();
    // Reopening keeps the last search; typing replaces it.
    input.select();
    update(0);
  }

  /** @param {EventTarget | null} target */
  const isEditable = (target) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(target.tagName));

  document.addEventListener("keydown", (event) => {
    if (!SUPPORTED || event.altKey) return;
    const mod = IS_APPLE ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (mod && !event.shiftKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else open();
      // Some keyboard layouts type "/" with Shift.
    } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !isEditable(event.target)) {
      event.preventDefault();
      open();
    }
  });

  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-keyshortcuts", IS_APPLE ? "Meta+K" : "Control+K");
  const shortcut = /** @type {HTMLElement} */ (trigger.querySelector("kbd"));
  shortcut.textContent = IS_APPLE ? "⌘K" : "Ctrl K";
  shortcut.hidden = false;
  trigger.addEventListener("click", (event) => {
    // Modified clicks still open /search in a new tab or window.
    if (!SUPPORTED || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open();
  });

  input.addEventListener("input", () => update(DEBOUNCE_MS));
  form.addEventListener("change", (event) => {
    if (event.target !== input) update(0);
  });
  // Picking a time range with the pointer keeps the caret, and the on-screen keyboard, in the input.
  /** @type {HTMLElement} */ (form.querySelector("fieldset")).addEventListener(
    "mousedown",
    (event) => event.preventDefault(),
  );

  input.addEventListener("keydown", (event) => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      // Moving past either end wraps around.
      const next =
        event.key === "ArrowDown"
          ? (active?.nextElementSibling ?? list.firstElementChild)
          : (active?.previousElementSibling ?? list.lastElementChild);
      if (next === null) return;
      event.preventDefault();
      highlight(next, true);
    } else if (event.key === "Enter" && active instanceof HTMLElement) {
      event.preventDefault();
      active.click();
    }
  });

  // Enter with nothing highlighted, or the keyboard's search key: every result, on /search.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const search = searchQuery();
    if (search !== null) location.assign(`/search?${search}`);
  });

  // Follow the pointer only when it moves, so scrolling with the keyboard keeps its highlight.
  list.addEventListener("pointermove", (event) => {
    const option = event.target instanceof Element ? event.target.closest("[role=option]") : null;
    if (option !== null) highlight(option, false);
  });

  /** @type {HTMLElement} */ (dialog.querySelector(".palette-close")).addEventListener(
    "click",
    () => dialog.close(),
  );

  // The dialog covers the page, so a press and release on it, outside the panel, is a click on the
  // backdrop. A drag that only ends there, such as selecting the query, is not.
  let pressedBackdrop = false;
  dialog.addEventListener("pointerdown", (event) => {
    pressedBackdrop = event.target === dialog;
  });
  dialog.addEventListener("click", (event) => {
    if (pressedBackdrop && event.target === dialog) dialog.close();
  });

  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    pending?.abort();
  });

  window.visualViewport?.addEventListener("resize", () => {
    if (dialog.open) fit();
  });

  // Leave a closed palette behind, so Back never restores the page with it open.
  window.addEventListener("pagehide", () => dialog.close());
}
