import { postRoute } from "~/routes/post";

export async function GET(request: Request, context: RouteContext<"/post/[postId]">) {
  const { postId } = await context.params;
  return postRoute(new URL(request.url), postId);
}
