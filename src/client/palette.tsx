"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_QUERY_LENGTH,
  SEARCH_RANGES,
  SUGGEST_MIN_LENGTH,
  type SearchRange,
  searchHref,
} from "~/lib/search-params";

function SearchIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="icon-stroke" height={size} viewBox="0 0 24 24" width={size}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </svg>
  );
}

function fit(dialog: HTMLDialogElement) {
  const height = window.visualViewport?.height;
  if (height !== undefined) dialog.style.setProperty("--viewport-height", `${height}px`);
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(target.tagName));

export function Palette({ current }: { current: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const pressedBackdrop = useRef(false);
  const [apple, setApple] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<SearchRange>("all");
  const [status, setStatus] = useState("");
  const [delay, setDelay] = useState(0);
  const shown = useRef({ href: "", status: "" });
  const href =
    query.trim().length < SUGGEST_MIN_LENGTH ? "" : searchHref({ query: query.trim(), range });

  function show() {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    fit(panel);
    panel.showModal();
    input.current?.select();
    setDelay(0);
    setOpen(true);
  }

  useEffect(() => {
    const panel = dialog.current;
    if (!panel?.showModal) return;
    const mac = /Mac|iP(?:hone|ad|od)/u.test(navigator.platform);
    setApple(mac);
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.altKey) return;
        const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (mod && !event.shiftKey && event.key.toLowerCase() === "k") {
          event.preventDefault();
          if (panel.open) panel.close();
          else show();
        } else if (
          event.key === "/" &&
          !event.metaKey &&
          !event.ctrlKey &&
          !isEditable(event.target)
        ) {
          event.preventDefault();
          show();
        }
      },
      { signal },
    );
    window.visualViewport?.addEventListener(
      "resize",
      () => {
        if (panel.open) fit(panel);
      },
      { signal },
    );
    window.addEventListener("pagehide", () => panel.close(), { signal });
    return () => controller.abort();
  }, []);

  // The server supplies options as an escaped HTML fragment. React owns the
  // controls and the list container, never the individual option nodes.
  useEffect(() => {
    const container = list.current;
    if (!open || !container) return;
    if (href && href === shown.current.href) {
      setStatus(shown.current.status);
      return;
    }
    const replace = (results?: HTMLElement) => {
      input.current?.removeAttribute("aria-activedescendant");
      container.replaceChildren(...(results?.children ?? []));
      container.scrollTop = 0;
      const label = results?.dataset.status ?? (href ? "Search is unavailable" : "");
      shown.current = { href: results ? href : "", status: label };
      setStatus(label);
    };
    if (!href) {
      replace();
      return;
    }
    const controller = new AbortController();
    setStatus("Searching…");
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(href.replace("/search?", "/search/suggest?"), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (response.ok) {
          const template = document.createElement("template");
          template.innerHTML = await response.text();
          const results = template.content.firstElementChild;
          if (controller.signal.aborted) return;
          if (results instanceof HTMLElement) return replace(results);
        }
      } catch {
        // Keep the form usable after a timeout or network failure.
      }
      if (!controller.signal.aborted) replace();
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, href, delay]);

  function highlight(option: Element, reveal: boolean) {
    list.current?.querySelector("[aria-selected]")?.removeAttribute("aria-selected");
    option.setAttribute("aria-selected", "true");
    input.current?.setAttribute("aria-activedescendant", option.id);
    if (reveal) option.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <a
        aria-current={current ? "page" : undefined}
        aria-label="Search Hacker News"
        className="icon-link search-trigger"
        href="/search"
        title="Search Hacker News"
        aria-haspopup={apple === null ? undefined : "dialog"}
        aria-keyshortcuts={apple === null ? undefined : apple ? "Meta+K" : "Control+K"}
        onClick={(event) => {
          if (apple === null || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          show();
        }}
      >
        <SearchIcon size={18} />
        <span>Search</span>
        <kbd className="search-trigger-kbd" hidden={apple === null}>
          {apple === null ? "" : apple ? "⌘K" : "Ctrl K"}
        </kbd>
      </a>
      <dialog
        ref={dialog}
        aria-label="Search Hacker News"
        className="palette"
        onPointerDown={(event) => {
          pressedBackdrop.current = event.target === event.currentTarget;
        }}
        onClick={(event) => {
          if (pressedBackdrop.current && event.target === event.currentTarget)
            event.currentTarget.close();
        }}
        onClose={() => setOpen(false)}
      >
        <div className="palette-panel">
          <form
            action="/search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (href) location.assign(href);
            }}
          >
            <div className="palette-field">
              <SearchIcon size={20} />
              <input
                ref={input}
                aria-autocomplete="list"
                aria-controls="palette-list"
                aria-expanded="true"
                aria-label="Search Hacker News"
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                className="palette-input"
                enterKeyHint="search"
                maxLength={MAX_QUERY_LENGTH}
                name="q"
                placeholder="Search Hacker News…"
                role="combobox"
                spellCheck={false}
                type="text"
                value={query}
                onChange={(event) => {
                  setDelay(150);
                  setQuery(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (
                    event.nativeEvent.isComposing ||
                    event.altKey ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey
                  )
                    return;
                  const active = list.current?.querySelector("[aria-selected]");
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    const next =
                      event.key === "ArrowDown"
                        ? (active?.nextElementSibling ?? list.current?.firstElementChild)
                        : (active?.previousElementSibling ?? list.current?.lastElementChild);
                    if (!next) return;
                    event.preventDefault();
                    highlight(next, true);
                  } else if (event.key === "Enter" && active instanceof HTMLElement) {
                    event.preventDefault();
                    active.click();
                  }
                }}
              />
              <button
                aria-label="Close search"
                className="palette-close"
                type="button"
                onClick={() => dialog.current?.close()}
              >
                <kbd>esc</kbd>
                <span>Close</span>
              </button>
            </div>
            <div className="palette-bar">
              <fieldset className="segmented" onMouseDown={(event) => event.preventDefault()}>
                <legend className="visually-hidden">Time range</legend>
                {SEARCH_RANGES.map(({ short, value }) => (
                  <label key={value} className="segmented-item">
                    <input
                      checked={value === range}
                      name="range"
                      type="radio"
                      value={value}
                      onChange={() => {
                        setDelay(0);
                        setRange(value);
                      }}
                    />
                    <span>{short}</span>
                  </label>
                ))}
              </fieldset>
              <p className="palette-status" role="status">
                {status}
              </p>
            </div>
          </form>
          <p className="palette-hint">
            Narrow a search with <code>author:pg</code>, <code>points&gt;100</code>, or{" "}
            <code>"an exact phrase"</code>.
          </p>
          <div
            ref={list}
            aria-label="Stories"
            className="palette-list"
            id="palette-list"
            role="listbox"
            onPointerMove={(event) => {
              const option =
                event.target instanceof Element && event.target.closest("[role=option]");
              if (option) highlight(option, false);
            }}
          />
        </div>
      </dialog>
    </>
  );
}
