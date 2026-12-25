import { feedRoute } from "~/routes/feed";

export async function GET(request: Request, context: RouteContext<"/[topic]/[page]">) {
  const { topic, page } = await context.params;
  return feedRoute(new URL(request.url), topic, page);
}
