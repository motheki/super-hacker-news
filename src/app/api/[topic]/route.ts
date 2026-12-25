import { feedRoute } from "~/routes/feed";

export async function GET(_request: Request, context: RouteContext<"/api/[topic]">) {
  const { topic } = await context.params;
  return feedRoute(topic, undefined);
}
