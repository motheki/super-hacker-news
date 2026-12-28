import { getPostTarget, DataMissingError } from "~/lib/data";
import { parsePostId } from "~/lib/route";
import { missingReplies } from "~/views/comment";

// Only the verified tree is shared. Each reader may have different replies.
export async function POST(request: Request, context: RouteContext<"/post/[postId]/replies">) {
  const postId = parsePostId((await context.params).postId);
  if (!postId) return new Response(null, { status: 404 });
  if (request.headers.get("content-type") !== "application/json")
    return new Response(null, { status: 415 });
  // Limit streamed requests too, even when Content-Length is absent.
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  let ids: unknown;
  try {
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 131_072) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    ids = JSON.parse(body + decoder.decode());
  } catch {
    return new Response(null, { status: 400 });
  }
  if (
    !Array.isArray(ids) ||
    ids.length > 10_000 ||
    !ids.every((id) => Number.isSafeInteger(id) && id > 0)
  )
    return new Response(null, { status: 400 });

  try {
    const { value } = await getPostTarget(postId, "verified");
    if (value.kind !== "post") return new Response(null, { status: 404 });
    const replies = missingReplies(value.post.comments, new Set(ids));
    if (replies.length === 0) return new Response(null, { status: 204 });
    return Response.json({ postId, replies }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return new Response(null, { status: error instanceof DataMissingError ? 404 : 503 });
  }
}
