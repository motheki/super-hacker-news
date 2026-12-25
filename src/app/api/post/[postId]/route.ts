import { postRoute } from "~/routes/post";

export async function GET(_request: Request, context: RouteContext<"/api/post/[postId]">) {
  const { postId } = await context.params;
  return postRoute(postId);
}
