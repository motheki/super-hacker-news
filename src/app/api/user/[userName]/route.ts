import { userRoute } from "~/routes/user";

export async function GET(_request: Request, context: RouteContext<"/api/user/[userName]">) {
  const { userName } = await context.params;
  return userRoute(userName);
}
