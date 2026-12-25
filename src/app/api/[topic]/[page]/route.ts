import { feedRoute } from "~/routes/feed";

export async function GET(_request: Request, context: RouteContext<"/api/[topic]/[page]">) {
  const { topic, page } = await context.params;
  return feedRoute(topic, page);
}
