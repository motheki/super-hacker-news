import { DataUnavailableError, getPostTarget } from "~/lib/data";
import { parsePostId } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { jsonResponse, notFound, unavailable } from "~/routes/respond";

/** `/api/post/:postId`. Comment ids redirect to their story, anchored at the comment. */
export async function postRoute(postIdParam: string) {
  const postId = parsePostId(postIdParam);
  if (postId === null) return notFound();

  const headers = new Headers();
  let target: Awaited<ReturnType<typeof getPostTarget>>;
  const providerStart = performance.now();
  try {
    target = await getPostTarget(postId);
  } catch (error) {
    if (error instanceof DataUnavailableError) return unavailable();
    throw error;
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (target.kind === "missing") return notFound(headers);
  if (target.kind === "redirect") headers.set("cache-control", "no-store");
  return jsonResponse(target, { headers });
}
