import { searchRoute } from "~/routes/search";

export function GET(request: Request) {
  return searchRoute(new URL(request.url));
}
