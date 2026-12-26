import { SITE_URL } from "~/lib/site";
import { TOPICS } from "~/lib/topic";

// Keep scheduled reads spaced out. Popular pages may already be fresh, in
// which case the same cached Renderer used for visits can satisfy the request.
const STAGGER_MS = 30_000;
const DISCUSSIONS = 5;

export async function refreshPages(
  render: (request: Request) => Promise<Response>,
  pause = () => new Promise<void>((resolve) => setTimeout(resolve, STAGGER_MS)),
) {
  const paths: string[] = TOPICS.map((topic) => "/" + topic.name);
  const failures: string[] = [];
  for (const path of paths) {
    if (path !== paths[0]) await pause();
    try {
      const response = await render(new Request(SITE_URL + path));
      const html = await response.text();
      if (!response.ok) {
        failures.push(path);
        continue;
      }
      if (path === "/top") {
        const posts = new Set<string>();
        for (const match of html.matchAll(/class="story-comments"[^>]*href="(\/post\/\d+)"/gu)) {
          if (match[1]) posts.add(match[1]);
          if (posts.size === DISCUSSIONS) break;
        }
        if (!posts.size) failures.push(path);
        paths.push(...posts);
      }
    } catch {
      failures.push(path);
    }
  }
  console.info(JSON.stringify({ event: "hn.refresh", pages: paths.length, failures }));
  if (failures.length) throw new Error("Refresh failed for " + failures.join(", "));
}
