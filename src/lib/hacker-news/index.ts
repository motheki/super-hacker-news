import { getHackerWebTopics } from "./aggregated";
import { RequestBudget } from "./budget";
import { preferPrimary } from "./client";
import { getOfficialTopics } from "./official";

export async function fetchTopicItems(topic: string, page: number, budget = new RequestBudget()) {
  const start = performance.now();
  let provider = "hackerwebapp";
  try {
    return await preferPrimary(
      "feed",
      () => getHackerWebTopics(topic, page, budget),
      () => {
        provider = "official";
        return getOfficialTopics(topic, page, budget);
      },
    );
  } finally {
    console.info(
      JSON.stringify({
        event: "hn.feed_load",
        topic,
        page,
        provider,
        durationMs: performance.now() - start,
        ...budget.snapshot(),
      }),
    );
  }
}
