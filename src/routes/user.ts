import { USER_CACHE } from "~/lib/cache";
import { DataUnavailableError, getUser } from "~/lib/data";
import { isValidUserName } from "~/lib/route";
import { html } from "~/lib/template";
import { addServerTiming } from "~/lib/timing";
import { htmlResponse, notFound, unavailable } from "~/routes/respond";
import { layout } from "~/views/layout";
import { richText } from "~/views/rich-text";

const HN_URL = "https://news.ycombinator.com";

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
      code: true,
      description: `Hacker News profile for ${user.id}, with ${user.karma} karma.`,
      openGraphType: "profile",
      path: url.pathname,
      title: user.id,
    },
    html`<section>
      <h1>${user.id}</h1>
      <dl class="user-facts meta">
        <dt>Created:</dt>
        <dd>${user.created}</dd>
        <dt>Karma:</dt>
        <dd>${user.karma}</dd>
      </dl>

      <p class="user-links">
        <a class="text-link" href="${HN_URL}/submitted?id=${id}">submissions</a> /
        <a class="text-link" href="${HN_URL}/threads?id=${id}">comments</a> /
        <a class="text-link" href="${HN_URL}/favorites?id=${id}">favorites</a>
      </p>

      ${richText(user.about, "user-about")}
    </section>`,
  );

  return htmlResponse(body, { cache: USER_CACHE, headers });
}
