import { SITE_URL } from "~/lib/site";
import { TOPICS } from "~/lib/topic";

// Only the scheduled handler may request API-only cache fills. The gateway
// strips the marker from public requests before entering the shared cache.
export const REFRESH_HEADER = "x-superhn-scheduled";
const DISCUSSIONS = 5;
const MAX_REPLIES = 30;

export async function refreshPages(render: (request: Request) => Promise<Response>) {
  // The official API has no Pool endpoint. Leave it on its short on-demand TTL.
  const paths: string[] = TOPICS.filter((topic) => topic.name !== "pool").map(
    (topic) => "/" + topic.name,
  );
  const failures: string[] = [];
  for (const path of paths) {
    try {
      const response = await render(
        new Request(SITE_URL + path, { headers: { [REFRESH_HEADER]: "1" } }),
      );
      const html = await response.text();
      if (!response.ok) {
        failures.push(path);
        continue;
      }
      if (path === "/top") {
        // The API returns one item per call. Choose populated discussions
        // small enough for a complete tree walk if both bulk APIs lag.
        const posts = new Set<string>();
        let foundLink = false;
        for (const match of html.matchAll(
          /class="story-comments"[^>]*href="(\/post\/\d+)"[^>]*aria-label="(\d+) comments? on /gu,
        )) {
          foundLink = true;
          const replies = Number(match[2]);
          if (match[1] && replies > 0 && replies <= MAX_REPLIES) posts.add(match[1]);
          if (posts.size === DISCUSSIONS) break;
        }
        if (!foundLink) failures.push(path);
        paths.push(...posts);
      }
    } catch {
      failures.push(path);
    }
  }
  console.info(JSON.stringify({ event: "hn.refresh", pages: paths.length, failures }));
  if (failures.length) throw new Error("Refresh failed for " + failures.join(", "));
}
