import { suggestRoute } from "~/routes/suggest";

export function GET(request: Request) {
  return suggestRoute(new URL(request.url));
}
