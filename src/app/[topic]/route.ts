import { feedRoute } from "~/routes/feed";

export async function GET(request: Request, context: RouteContext<"/[topic]">) {
  const { topic } = await context.params;
  return feedRoute(new URL(request.url), topic, undefined);
}
