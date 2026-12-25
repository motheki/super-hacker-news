import { readSearchParams, searchStories } from "~/lib/search";
import { addServerTiming } from "~/lib/timing";
import { jsonResponse, notFound, unavailable } from "~/routes/respond";

export async function searchRoute(url: URL) {
  const params = readSearchParams(url);
  if (params === null) return notFound();

  const headers = new Headers();
  let results: Awaited<ReturnType<typeof searchStories>>;
  const providerStart = performance.now();
  try {
    results = await searchStories(params);
  } catch {
    return unavailable();
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (results === null) return unavailable();

  return jsonResponse(results, { headers });
}
