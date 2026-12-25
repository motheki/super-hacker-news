import "client-only";
import { isPagePath } from "~/lib/route";
import { SITE_NAME, SITE_URL } from "~/lib/site";
import { layout } from "~/views/layout";
import { feedContent } from "~/views/feed";
import { notFoundPage, unavailablePage } from "~/views/message";
import { loadData } from "./data";
import { setupPalette } from "./palette";

const path = location.pathname;
document.getElementById("app").innerHTML = layout(path);
setupPalette();
const main = document.getElementById("content");

function display(content, title, type = "website") {
  document.title = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
  document.querySelector('meta[property="og:title"]').content = document.title;
  document.querySelector('meta[property="og:type"]').content = type;
  const canonical = document.createElement("link");
  canonical.rel = "canonical";
  canonical.href = SITE_URL + path;
  document.head.append(canonical);
  main.innerHTML = content.value;
}

async function read() {
  if (!isPagePath(path)) return display(notFoundPage(), "Not found");
  if (path === "/search") {
    const { setupSearch } = await import("./search");
    return setupSearch(main);
  }

  const data = loadData(path);
  if (path.startsWith("/post/")) {
    const [target, { postContent }, { setupDiscussion }] = await Promise.all([
      data,
      import("~/views/post"),
      import("./discussion"),
    ]);
    if (!target) return display(notFoundPage(), "Not found");
    if (target.kind === "redirect") {
      location.replace(`/post/${target.rootId}#comment-${path.split("/")[2]}`);
      return;
    }
    display(postContent(target.post), target.post.title, "article");
    setupDiscussion();
  } else if (path.startsWith("/user/")) {
    const [user, { userContent }] = await Promise.all([data, import("~/views/user")]);
    if (!user) return display(notFoundPage(), "Not found");
    display(userContent(user), user.id, "profile");
  } else {
    const feed = await data;
    if (!feed) return display(notFoundPage(), "Not found");
    display(
      feedContent(feed.topic, feed.page, feed.items),
      feed.topic.name === "top" ? "" : feed.topic.title,
    );
  }
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

read().catch(() => display(unavailablePage(), "Temporarily unavailable"));
