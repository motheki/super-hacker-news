"use client";

import { useEffect } from "react";

const eligible = 'a[data-prefetch]:not([href^="/user/"])';

// Warm the browser's HTTP cache on deliberate hovers. Leave ordinary anchors,
// navigation, and the back-forward cache under the browser's control.
export function Navigation() {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (!matchMedia("(hover: hover)").matches || connection?.saveData) return;
    const controller = new AbortController();
    const { signal } = controller;
    let loading = false;
    document.addEventListener(
      "pointerover",
      (event) => {
        if (event.pointerType !== "mouse" || loading || !(event.target instanceof Element)) return;
        const link = event.target.closest(eligible);
        if (
          !(link instanceof HTMLAnchorElement) ||
          link.origin !== location.origin ||
          link.href === location.href ||
          (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))
        )
          return;
        const timer = window.setTimeout(async () => {
          if (signal.aborted || loading || document.hidden || !link.matches(":hover")) return;
          loading = true;
          try {
            const response = await fetch(link.href, {
              headers: { accept: "text/html" },
              priority: "low",
              mode: "same-origin",
              signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
            });
            await response.arrayBuffer();
          } catch {
            // Navigation will still fetch the page normally.
          } finally {
            loading = false;
          }
        }, 200);
        link.addEventListener("pointerleave", () => clearTimeout(timer), { once: true, signal });
      },
      { signal },
    );
    return () => controller.abort();
  }, []);
  return null;
}
