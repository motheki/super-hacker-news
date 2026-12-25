// Offscreen threads have estimated heights. A pixel offset alone can land on
// another comment when Back reconstructs the page without the bfcache.
function rememberPosition() {
  const header = document.querySelector(".site-header");
  const y = (header?.getBoundingClientRect().bottom ?? 0) + 24;
  const comment = document.elementFromPoint(innerWidth / 2, y)?.closest(".comment");
  if (!comment && scrollY > 0) return;
  const position =
    comment && scrollY > 0 ? { id: comment.id, top: comment.getBoundingClientRect().top } : null;
  history.replaceState({ ...history.state, position }, "");
}

// Some engines have already hidden the document by pagehide.
document.addEventListener("click", (event) => {
  const link = event.target.closest("a[href]");
  if (link && link.pathname !== location.pathname) rememberPosition();
});
window.addEventListener("pagehide", rememberPosition);

function restorePosition(event) {
  if (event.persisted || performance.getEntriesByType("navigation")[0]?.type !== "back_forward")
    return;
  const position = history.state?.position;
  const comment = position && document.getElementById(position.id);
  if (!comment) return;
  requestAnimationFrame(() => {
    comment.scrollIntoView();
    scrollBy(0, comment.getBoundingClientRect().top - position.top);
  });
}
window.addEventListener("pageshow", restorePosition);
window.addEventListener("discussion-ready", restorePosition);
