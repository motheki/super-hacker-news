import "client-only";
import {
  parseAggregatedPost,
  parseAggregatedUser,
  parseOfficialItem,
} from "~/lib/hacker-news/codec";
import { isRootItemType } from "~/lib/item";
import { SITE_NAME, SITE_URL } from "~/lib/site";
import { postContent } from "~/views/post";
import { userContent } from "~/views/user";
import "./discussion.js";

async function read() {
  if (!window.readerData) return;
  const value = await window.readerData;
  const [, kind, id] = location.pathname.split("/");
  const post = kind === "post" && parseAggregatedPost(value);
  const user = kind === "user" && parseAggregatedUser(value);
  // A bulk response alone cannot distinguish an empty story from a partial tree.
  if (post && String(post.id) === id && !post.comments.length) {
    const root = parseOfficialItem(
      await window.readerJson("https://hacker-news.firebaseio.com/v0/item/" + id + ".json"),
    );
    if (
      !root ||
      root.id !== post.id ||
      root.dead ||
      root.deleted ||
      !isRootItemType(root.type) ||
      root.title === undefined ||
      root.by === undefined ||
      root.time === undefined ||
      root.kids?.length ||
      root.descendants
    )
      throw new Error("Unverified empty story");
  }
  const content =
    post && String(post.id) === id
      ? postContent(post)
      : user && user.id === id
        ? userContent(user)
        : null;
  if (!content) throw new Error("Need verified data");

  document.title = (post ? post.title : user.id) + " | " + SITE_NAME;
  const canonical = document.createElement("link");
  canonical.rel = "canonical";
  canonical.href = SITE_URL + location.pathname;
  document.head.append(canonical);
  document.getElementById("content").innerHTML = content.value;
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  window.dispatchEvent(new Event("discussion-ready"));
}

read().catch(() => location.replace("/render" + location.pathname + location.hash));
