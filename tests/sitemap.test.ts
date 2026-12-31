import { fakeKV } from "./kv";
import { deepStrictEqual, rejects, strictEqual } from "node:assert";
import { afterEach, mock, spyOn, test } from "bun:test";
import { getBestStoryIds } from "../src/lib/sitemap";
import { remainingCache } from "../src/lib/cache";

afterEach(() => mock.restore());

test("a late KV hit serves the original snapshot while refreshing the next one", async () => {
  const fetchedAt = Date.now() - 3_000_000;
  const jobs: Promise<unknown>[] = [];
  const writes: unknown[] = [];
  const kv = fakeKV(
    async () => ({ ids: [7], fetchedAt }),
    async (_key, body, options) => {
      writes.push([JSON.parse(body).ids, options.expirationTtl]);
    },
  );
  spyOn(globalThis, "fetch").mockResolvedValue(Response.json([8]));
  const data = await getBestStoryIds(kv, { waitUntil: (job: Promise<unknown>) => jobs.push(job) });
  deepStrictEqual(data.value, [7]);
  strictEqual(remainingCache(data, fetchedAt + 3_000_000).maxAge, 600);
  for (const job of jobs) await job;
  deepStrictEqual(writes, [[[8], 3600]]);
});

test("missing or invalid KV falls back to Firebase and never caches an empty sitemap", async () => {
  const jobs: Promise<unknown>[] = [];
  const ctx = { waitUntil: (job: Promise<unknown>) => jobs.push(job) };
  const fetch = spyOn(globalThis, "fetch").mockResolvedValue(Response.json([42]));
  deepStrictEqual((await getBestStoryIds(undefined, ctx)).value, [42]);
  fetch.mockResolvedValue(Response.json([]));
  const kv = fakeKV(async () => ({ ids: ["bad"], fetchedAt: Date.now() }));
  await rejects(getBestStoryIds(kv, ctx), /Missing best stories/);
  strictEqual(jobs.length, 0);
});
