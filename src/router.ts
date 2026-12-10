import { feedRoute } from "~/routes/feed";
import { manifestRoute, robotsRoute, sitemapRoute } from "~/routes/meta";
import { postRoute } from "~/routes/post";
import { notFound, redirect } from "~/routes/respond";
import { searchRoute } from "~/routes/search";
import { suggestRoute } from "~/routes/suggest";
import { userRoute } from "~/routes/user";

/** Path segments, percent-decoded. A trailing slash is ignored; malformed escapes match nothing. */
function readSegments(pathname: string) {
  try {
    return pathname
      .replace(/\/+$/u, "")
      .split("/")
      .slice(1)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    return null;
  }
}

/** Dispatch a GET or HEAD request to the page that owns its path. */
export async function route(url: URL): Promise<Response> {
  const segments = readSegments(url.pathname);
  if (segments === null) return notFound();
  const [first, second, ...rest] = segments;

  if (first === undefined) return redirect("/top", 302);
  if (second === undefined) {
    if (first === "robots.txt") return robotsRoute();
    if (first === "manifest.webmanifest") return manifestRoute();
    if (first === "sitemap.xml") return sitemapRoute();
    if (first === "search") return searchRoute(url);
  }
  if (rest.length === 0 && second !== undefined) {
    if (first === "search" && second === "suggest") return suggestRoute(url);
    if (first === "post") return postRoute(url, second);
    if (first === "user") return userRoute(url, second);
  }

  // Feeds take one optional page segment; feedRoute rejects unknown topics and deeper paths.
  return feedRoute(url, first, second === undefined ? undefined : [second, ...rest].join("/"));
}
