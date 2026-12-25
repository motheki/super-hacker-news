import { DataUnavailableError, getUser } from "~/lib/data";
import { isValidUserName } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { jsonResponse, notFound, unavailable } from "~/routes/respond";

/** `/api/user/:userName`. */
export async function userRoute(userName: string) {
  if (!isValidUserName(userName)) return notFound();

  const headers = new Headers();
  let user: Awaited<ReturnType<typeof getUser>>;
  const providerStart = performance.now();
  try {
    user = await getUser(userName);
  } catch (error) {
    if (error instanceof DataUnavailableError) return unavailable();
    throw error;
  } finally {
    addServerTiming(headers, "provider", performance.now() - providerStart);
  }
  if (user === null) return notFound(headers);

  return jsonResponse(user, { headers });
}
