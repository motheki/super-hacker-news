import { REFRESH_HEADER } from "~/lib/refresh";
import { postRoute } from "~/routes/post";

export async function GET(request: Request, context: RouteContext<"/post/[postId]">) {
  const { postId } = await context.params;
  return postRoute(new URL(request.url), postId, request.headers.has(REFRESH_HEADER));
}
