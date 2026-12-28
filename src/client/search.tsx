"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  readSearchParams,
  MAX_QUERY_LENGTH,
  SEARCH_RANGES,
  type SearchParams,
  searchHref,
} from "~/lib/search-params";

type Fields = Pick<SearchParams, "query" | "range" | "sort">;

export function SearchForm({ query, range, sort, children }: Fields & { children: ReactNode }) {
  const timer = useRef<number | undefined>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [results, setResults] = useState<string | null>();

  // A router navigation can fall back to a document load on network failure.
  // Keep the form mounted and retryable even when the reader goes offline.
  async function load(href: string, mode: "push" | "replace" | "restore") {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    try {
      const response = await fetch(href, {
        headers: { accept: "text/html" },
        mode: "same-origin",
        signal,
      });
      if (!response.ok) throw new Error("Search unavailable");
      const html = await response.text();
      signal.throwIfAborted();
      const next = new DOMParser().parseFromString(html, "text/html");
      const content = next.querySelector("[data-search-results]");
      if (!content) throw new Error("Missing search results");
      setResults(content.innerHTML);
      document.title = next.title;
      for (const selector of [
        'meta[name="robots"]',
        'meta[property="og:title"]',
        'meta[name="twitter:title"]',
      ]) {
        document.head.querySelector(selector)?.remove();
        const tag = next.head.querySelector(selector);
        if (tag) document.head.appendChild(tag);
      }
      if (mode === "restore") return;
      if (mode === "push" && href !== location.pathname + location.search)
        history.pushState(null, "", href);
      else history.replaceState(null, "", href);
    } catch {
      if (!controller.signal.aborted) setResults(null);
    }
  }

  useEffect(() => {
    function restore() {
      clearTimeout(timer.current);
      const params = readSearchParams(new URLSearchParams(location.search));
      if (!params || !form.current) return;
      for (const control of form.current.elements) {
        if (control instanceof HTMLInputElement) control.value = params.query;
        if (control instanceof HTMLSelectElement)
          control.value = control.name === "range" ? params.range : params.sort;
      }
      void load(location.href, "restore");
    }
    window.addEventListener("popstate", restore);
    return () => {
      clearTimeout(timer.current);
      pending.current?.abort();
      window.removeEventListener("popstate", restore);
    };
  }, []);

  function search(mode: "push" | "replace") {
    clearTimeout(timer.current);
    if (!form.current) return;
    const data = new FormData(form.current);
    const value = data.get("q");
    const href = searchHref({
      query: typeof value === "string" ? value.trim() : "",
      sort: data.get("sort") as Fields["sort"],
      range: data.get("range") as Fields["range"],
    });
    void load(href, mode);
  }

  return (
    <>
      <form
        action="/search"
        className="search-form"
        ref={form}
        method="get"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          search("push");
        }}
      >
        <input
          aria-label="Search Hacker News"
          autoCapitalize="off"
          autoComplete="off"
          autoFocus={!query}
          className="search-input"
          enterKeyHint="search"
          maxLength={MAX_QUERY_LENGTH}
          name="q"
          placeholder="Search Hacker News…"
          spellCheck={false}
          type="search"
          defaultValue={query}
          onChange={() => {
            clearTimeout(timer.current);
            pending.current?.abort();
            timer.current = window.setTimeout(() => search("replace"), 300);
          }}
        />
        <select
          aria-label="Time range"
          className="search-select"
          name="range"
          defaultValue={range}
          onChange={() => search("push")}
        >
          {SEARCH_RANGES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort by"
          className="search-select"
          name="sort"
          defaultValue={sort}
          onChange={() => search("push")}
        >
          <option value="relevance">Relevance</option>
          <option value="date">Date</option>
        </select>
        <noscript>
          <button className="search-submit" type="submit">
            Search
          </button>
        </noscript>
      </form>
      {results === undefined ? (
        <div data-search-results="">{children}</div>
      ) : results === null ? (
        <p role="alert">Search is unavailable. Press Enter to retry.</p>
      ) : (
        <div data-search-results="" dangerouslySetInnerHTML={{ __html: results }} />
      )}
    </>
  );
}
