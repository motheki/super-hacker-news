// Cloudflare Speed Brain excludes Worker routes. Warm the normal HTTP cache
// for deliberate mouse hovers without changing how clicks or history work.
const eligible = 'a[data-prefetch]:not([href^="/user/"])';
let loading = false;

if (matchMedia("(hover: hover)").matches && !navigator.connection?.saveData) {
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse" || loading || !(event.target instanceof Element)) return;
    const link = event.target.closest(eligible);
    if (
      !(link instanceof HTMLAnchorElement) ||
      link.origin !== location.origin ||
      link.href === location.href ||
      (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))
    )
      return;

    const timer = setTimeout(async () => {
      if (loading || document.hidden || !link.matches(":hover")) return;
      loading = true;
      try {
        const response = await fetch(link.href, {
          headers: { accept: "text/html" },
          priority: "low",
          mode: "same-origin",
          signal: AbortSignal.timeout(5000),
        });
        await response.arrayBuffer();
      } catch {
        // Navigation will still fetch the page normally.
      } finally {
        loading = false;
      }
    }, 200);
    link.addEventListener("pointerleave", () => clearTimeout(timer), { once: true });
  });
}
