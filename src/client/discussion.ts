import { verifyReplies } from "./replies";

// A pixel offset alone is unreliable while offscreen threads have estimated heights.
function rememberPosition() {
  const header = document.querySelector(".site-header");
  const y = (header?.getBoundingClientRect().bottom ?? 0) + 24;
  const comment = document.elementFromPoint(innerWidth / 2, y)?.closest(".comment");
  if (!comment && scrollY > 0) return;
  const position =
    comment && scrollY > 0 ? { id: comment.id, top: comment.getBoundingClientRect().top } : null;
  history.replaceState({ ...history.state, position }, "");
}

const verifyPostId = Number(
  document.querySelector("[data-verify-post]")?.getAttribute("data-verify-post"),
);
const controller = new AbortController();
const { signal } = controller;
document.addEventListener(
  "click",
  (event) => {
    const link = event.target instanceof Element && event.target.closest("a[href]");
    if (link instanceof HTMLAnchorElement && link.pathname !== location.pathname)
      rememberPosition();
  },
  { signal },
);
window.addEventListener(
  "pagehide",
  (event) => {
    rememberPosition();
    if (!event.persisted) controller.abort();
  },
  { signal },
);

// A bfcache restore keeps the original document and scroll position.
const [navigation] = performance.getEntriesByType("navigation");
const position = history.state?.position;
if (
  navigation instanceof PerformanceNavigationTiming &&
  navigation.type === "back_forward" &&
  position
) {
  const comment = document.getElementById(position.id);
  if (comment)
    requestAnimationFrame(() => {
      if (signal.aborted) return;
      comment.scrollIntoView();
      scrollBy(0, comment.getBoundingClientRect().top - position.top);
    });
}
if (Number.isSafeInteger(verifyPostId) && verifyPostId > 0) {
  void verifyReplies(verifyPostId, signal).catch(() => {
    // Keep the readable snapshot on a timeout, navigation or provider failure.
  });
}
