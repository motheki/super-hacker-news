// Name only the title shared by these two pages. Clear it before a bfcache
// restore can carry the selection into a different navigation.
function shareHeadline(transition, other) {
  if (!transition || !other?.url) return;
  const path = new URL(other.url).pathname;
  const post = /^\/post\/(\d+)$/.exec(path);
  const heading = post
    ? document.getElementById("story-" + post[1])
    : document.querySelector(".post-title");
  if (!heading) return;
  heading.style.viewTransitionName = "headline";
  transition.finished.finally(() => {
    heading.style.viewTransitionName = "";
  });
}

window.addEventListener("pageswap", (event) => {
  shareHeadline(event.viewTransition, event.activation?.entry);
});
window.addEventListener("pagereveal", (event) => {
  shareHeadline(event.viewTransition, window.navigation?.activation?.from);
});
