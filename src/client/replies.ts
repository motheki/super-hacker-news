import type { missingReplies } from "~/views/comment";

type Updates = ReturnType<typeof missingReplies>;

function siblingLink(from: Element, to: Element, label: "prev" | "next") {
  const link = document.createElement("a");
  link.className = "text-link";
  link.href = "#" + to.id;
  link.textContent = label;
  const end = from.querySelector(":scope > details > summary > .closed-label");
  if (end) end.parentNode?.insertBefore(link, end);
}

// Append at each level. Never replace the article, summary or selected text
// of an existing reply, or change the open state of a disclosure.
function appendReplies(section: Element, replies: Updates) {
  const changed = new Set<Element>();
  const template = document.createElement("template");
  for (const reply of replies) {
    const id = "comment-" + reply.id;
    if (document.getElementById(id)) continue;
    // Only the same-origin route renders HTML, using the initial page's sanitizer.
    template.innerHTML = reply.html;
    const article = template.content.firstElementChild;
    if (!article || article.id !== id || !article.matches("article.comment")) continue;
    let container = section;
    if (reply.parentId !== undefined) {
      const parent = document.getElementById("comment-" + reply.parentId);
      const details = parent?.querySelector(":scope > details");
      if (!details || !section.contains(details)) continue;
      let children = details.querySelector(":scope > .replies");
      if (!children) {
        children = document.createElement("div");
        children.className = "replies";
        details.appendChild(children);
      }
      container = children;
      for (
        let ancestor = parent;
        ancestor && !changed.has(ancestor);
        ancestor = ancestor.parentElement?.closest(".comment") ?? null
      )
        changed.add(ancestor);
    }
    const previous = container.lastElementChild;
    if (previous?.matches("article.comment")) {
      siblingLink(previous, article, "next");
      siblingLink(article, previous, "prev");
    }
    container.appendChild(article);
  }
  for (const ancestor of changed) {
    const label = ancestor.querySelector(":scope > details > summary > .closed-label");
    if (label)
      label.textContent = "[" + (1 + ancestor.querySelectorAll(".comment").length) + " more]";
  }
  const count = section.querySelectorAll(".comment:not([data-removed])").length;
  const link = document.querySelector(".post-header .comment-count");
  if (link) link.textContent = count + (count === 1 ? " comment" : " comments");
}

export async function verifyReplies(postId: number, signal: AbortSignal) {
  const section = document.getElementById("comments");
  if (!section) return;
  const known = Array.from(section.querySelectorAll(".comment"), (node) =>
    Number(node.id.slice("comment-".length)),
  );
  const response = await fetch(`/post/${postId}/replies`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(known),
    mode: "same-origin",
    priority: "low",
    // The last large-discussion retry can finish after 8 + 24 seconds.
    signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
  });
  if (response.status === 404 && !signal.aborted && section.isConnected) {
    document.querySelector(".post-header")?.remove();
    section.textContent = document.title = "This story is no longer available.";
  }
  if (response.status !== 200) return;
  const update: { postId: number; replies: Updates; removed?: number[] } = await response.json();
  if (signal.aborted || !section.isConnected || update.postId !== postId) return;

  const hash = location.hash.slice(1);
  const missingTarget = /^comment-\d+$/u.test(hash) && !document.getElementById(hash);
  const y = (document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0) + 24;
  const anchor =
    scrollY > 0 ? document.elementFromPoint(innerWidth / 2, y)?.closest(".comment") : null;
  const top = anchor?.getBoundingClientRect().top;
  // Mask only confirmed removals. Preserve their readable children and links.
  for (const id of update.removed ?? []) {
    const article = document.getElementById("comment-" + id);
    const body = article?.querySelector(":scope > details > .comment-content");
    if (!article || !body || !section.contains(article)) continue;
    article.dataset.removed = "";
    body.textContent = "[removed]";
    article.querySelector(":scope > details > summary > a[data-prefetch]")?.remove();
  }
  appendReplies(section, update.replies);
  if (anchor && top !== undefined) {
    // Compensate only for displacement left after native scroll anchoring.
    const shift = anchor.getBoundingClientRect().top - top;
    if (shift) scrollBy({ top: shift, behavior: "instant" });
  } else if (missingTarget && scrollY === 0) {
    document.getElementById(hash)?.scrollIntoView();
  }
}
