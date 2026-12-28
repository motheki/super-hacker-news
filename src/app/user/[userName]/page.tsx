import { notFound } from "next/navigation";
import { remainingCache } from "~/lib/cache";
import { getUser } from "~/lib/data";
import { cachePage, loadPageData } from "~/lib/page-response";
import { isValidUserName } from "~/lib/route";
import { Content, Page } from "~/views/page";
import { Unavailable } from "~/views/unavailable";
import { userContent } from "~/views/user";

export default async function UserPage({ params }: PageProps<"/user/[userName]">) {
  const { userName } = await params;
  if (!isValidUserName(userName)) notFound();
  const data = await loadPageData(() => getUser(userName));
  if (data === undefined) return <Unavailable />;
  const user = data.value;

  cachePage(remainingCache(data));
  return (
    <Page
      canonical={`/user/${encodeURIComponent(user.id)}`}
      title={user.id}
      description={`Hacker News profile for ${user.id}, with ${user.karma} karma.`}
      openGraphType="profile"
    >
      <Content markup={userContent(user)} />
    </Page>
  );
}
