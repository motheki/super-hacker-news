import { userRoute } from "~/routes/user";

export async function GET(request: Request, context: RouteContext<"/user/[userName]">) {
  const { userName } = await context.params;
  return userRoute(new URL(request.url), userName);
}
