import { userContent } from "~/views/user";
import { USER_CACHE } from "~/lib/cache";
import { DataUnavailableError, getUser } from "~/lib/data";
import { isValidUserName } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { htmlResponse, notFound, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";

/** `/user/:userName`. */
export async function userRoute(url: URL, userName: string) {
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

  const id = encodeURIComponent(user.id);
  const body = layout(
    {
      canonical: `/user/${id}`,
      description: `Hacker News profile for ${user.id}, with ${user.karma} karma.`,
      openGraphType: "profile",
      path: url.pathname,
      title: user.id,
    },
    userContent(user),
  );

  return htmlResponse(body, { cache: USER_CACHE, headers });
}
