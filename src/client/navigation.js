// Only warm explicitly marked destinations. Keep profile links cheap in long threads.
const eligible = 'a[data-prefetch]:not([href^="/user/"])';
let loading = false;
let recent;

/** @param {HTMLAnchorElement} link */
async function warm(link) {
  if (
    loading ||
    document.hidden ||
    navigator.connection?.saveData ||
    (recent?.href === link.href && performance.now() < recent.until) ||
    link.origin !== location.origin ||
    link.href === location.href
  )
    return;

  // A press often follows a hover, even after a fast response has finished.
  recent = { href: link.href, until: performance.now() + 5000 };
  loading = true;
  try {
    const response = await fetch(link.href, {
      headers: { accept: "text/html" },
      priority: "low",
      mode: "same-origin",
      signal: AbortSignal.timeout(5000),
    });
    // Fill the HTTP cache without keeping a whole discussion in a JS buffer.
    await response.body?.pipeTo(new WritableStream());
  } catch {
    // Clicks and history always use native navigation.
  } finally {
    loading = false;
  }
}

document.addEventListener("pointerover", (event) => {
  if (event.pointerType !== "mouse" || loading || !(event.target instanceof Element)) return;
  const link = event.target.closest(eligible);
  if (
    !(link instanceof HTMLAnchorElement) ||
    (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))
  )
    return;

  const timer = setTimeout(
    () => {
      if (link.matches(":hover")) void warm(link);
    },
    link.pathname.startsWith("/post/") ? 120 : 200,
  );
  link.addEventListener("pointerleave", () => clearTimeout(timer), { once: true });
});

// A press on a discussion is a stronger signal than hover and works on touchscreens.
document.addEventListener("pointerdown", (event) => {
  if (
    !event.isPrimary ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  )
    return;
  const link = event.target.closest('a[data-prefetch][href^="/post/"]');
  if (link instanceof HTMLAnchorElement) void warm(link);
});
