import { getUser } from "~/lib/data";
import { isValidUserName } from "~/lib/route";
import { documentResponse } from "~/routes/document";
import { notFound } from "~/routes/respond";
import { layout } from "~/views/layout";
import { userContent } from "~/views/user";

export function userRoute(userName: string) {
  if (!isValidUserName(userName)) return notFound();
  return documentResponse(
    () => getUser(userName),
    (user) =>
      layout(
        {
          path: `/user/${encodeURIComponent(user.id)}`,
          title: user.id,
          description: `Hacker News profile for ${user.id}, with ${user.karma} karma.`,
          openGraphType: "profile",
        },
        userContent(user),
      ),
  );
}
