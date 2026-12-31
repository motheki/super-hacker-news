import { fakeKV } from "./kv";
import { deepStrictEqual, rejects, strictEqual } from "node:assert";
import { afterEach, mock, spyOn, test } from "bun:test";
import { loadFrontPage, refreshFrontPage } from "../src/lib/front-page";
import { getTopicItems } from "../src/lib/data";
import { TOPICS } from "../src/lib/topic";

afterEach(() => mock.restore());

const stories = Array.from({ length: 6 }, (_, index) => ({
  id: index + 1,
  type: "story",
  title: "Story",
  comments_count: index,
  time: 1,
  time_ago: "1 minute ago",
}));

test("the scheduled refresh writes Top once and warms only four discussions with replies", async () => {
  const writes: string[] = [];
  const reads: string[] = [];
  const kv = fakeKV(
    async () => JSON.parse(writes[0]!),
    async (key, body, options) => {
      strictEqual(key, "top:v1");
      strictEqual(options.expirationTtl, 240);
      writes.push(body);
    },
  );
  const fetch = spyOn(globalThis, "fetch").mockResolvedValue(Response.json(stories));
  await refreshFrontPage(kv, async (url) => {
    reads.push(url);
    return new Response("html");
  });
  deepStrictEqual(
    reads,
    [2, 3, 4, 5].map((id) => `https://superhn.org/post/${id}`),
  );
  strictEqual(writes.length, 1);
  deepStrictEqual((await getTopicItems(TOPICS[0], 1, kv)).value, stories);
  strictEqual(fetch.mock.calls.length, 1);
  fetch.mockResolvedValue(Response.json([]));
  await rejects(
    refreshFrontPage(kv, async () => new Response()),
    /Missing Top/,
  );
  strictEqual(writes.length, 1);
});

test("late snapshots have a short life and cannot leak to other pages or feeds", async () => {
  const kv = fakeKV(async () => ({ items: stories, fetchedAt: Date.now() - 230_000 }));
  const data = await getTopicItems(TOPICS[0], 1, kv);
  strictEqual(data.policy.maxAge, 10);
  const live = stories.slice(1);
  spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(live))
    .mockResolvedValueOnce(Response.json(live));
  deepStrictEqual((await getTopicItems(TOPICS[0], 2, kv)).value, live);
  deepStrictEqual((await getTopicItems(TOPICS[1], 1, kv)).value, live);
});

test("empty, broken, stale and stalled KV reads still serve the live feed", async () => {
  const fetch = spyOn(globalThis, "fetch");
  for (const get of [
    async () => null,
    async () => {
      throw new Error("unavailable");
    },
    async () => ({ items: [{}], fetchedAt: Date.now() }),
    async () => ({ items: stories.slice(1), fetchedAt: Date.now() - 240_000 }),
    () => new Promise<never>(() => {}),
  ]) {
    fetch.mockResolvedValueOnce(Response.json(stories));
    deepStrictEqual((await getTopicItems(TOPICS[0], 1, fakeKV(get))).value, stories);
  }
});

test("a failed live request cannot leave Top waiting indefinitely for KV", async () => {
  const kv = fakeKV(() => new Promise<never>(() => {}));
  await rejects(
    loadFrontPage(kv, async () => {
      throw new Error("offline");
    }),
    AggregateError,
  );
}, 1500);
