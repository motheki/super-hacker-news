/// <reference types="bun" />
/// <reference lib="es2024" />
import { deepStrictEqual, ok, rejects, strictEqual } from "node:assert";
import { afterEach, mock, test } from "bun:test";
import { RequestBudget } from "../src/lib/hacker-news/budget";
import { loadDescendants } from "../src/lib/hacker-news/tree";

await mock.module("server-only", () => ({}));
const { fetchPostTarget } = await import("../src/lib/hacker-news/post-loader");
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const story = {
  id: 1,
  by: "author",
  time: 1,
  type: "story",
  title: "Story",
  kids: [2],
  descendants: 1,
};
const reply = { id: 2, type: "comment", parent: 1, text: "Firebase" };
const bulk = {
  id: 1,
  user: "author",
  time: 1,
  time_ago: "1 minute ago",
  points: 1,
  title: "Old title",
  comments: [{ id: 2, content: "HackerWeb<script>unsafe()</script>", comments: [] }],
};

function providers(
  hackerWeb: (signal: AbortSignal) => Promise<Response>,
  firebase: (id: number, signal: AbortSignal) => Promise<Response>,
) {
  const requests: (number | "bulk")[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const signal = init.signal;
    ok(signal);
    if (url.startsWith("https://api.hackerwebapp.com/")) {
      requests.push("bulk");
      return hackerWeb(signal);
    }
    const id = Number(url.match(/item\/(\d+)\.json$/u)?.[1]);
    requests.push(id);
    return firebase(id, signal);
  }) as typeof fetch;
  return requests;
}

function pending(signal: AbortSignal) {
  return new Promise<Response>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

test("a fast verified tree uses two requests and caches only sanitized replies", async () => {
  const requests = providers(
    async () => Response.json(bulk),
    async () => Response.json(story),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.title, "Story");
  strictEqual(result.post.comments[0]?.content, undefined);
  deepStrictEqual(result.post.comments[0]?.segments, [{ kind: "html", html: "HackerWeb" }]);
  deepStrictEqual(requests, ["bulk", 1]);
});

test("a stalled bulk request is cancelled after a successful Firebase walk", async () => {
  let cancelled = false;
  const requests = providers(
    (signal) => {
      signal.addEventListener("abort", () => {
        cancelled = true;
      });
      return pending(signal);
    },
    async (id) => Response.json(id === 1 ? story : reply),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 1);
  strictEqual(cancelled, true);
  deepStrictEqual(requests, ["bulk", 1, 2]);
});

test("a late verified tree cancels an in-flight walk", async () => {
  const response = Promise.withResolvers<Response>();
  let cancelled = false;
  providers(
    () => response.promise,
    async (id, signal) => {
      if (id === 1) return Response.json(story);
      signal.addEventListener("abort", () => {
        cancelled = true;
      });
      response.resolve(Response.json(bulk));
      return pending(signal);
    },
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(cancelled, true);
});

test("a lagging Firebase parent cannot preempt a complete discussion", async () => {
  const child = { id: 3, content: "Nested reply", comments: [] };
  const complete = { ...bulk, comments: [{ ...bulk.comments[0], comments: [child] }] };
  for (const candidate of [complete, null]) {
    const response = Promise.withResolvers<Response>();
    providers(
      () => response.promise,
      async (id) => {
        if (id === 1) return Response.json({ ...story, descendants: 2 });
        setTimeout(() => response.resolve(Response.json(candidate)), 10);
        return Response.json(reply);
      },
    );
    const result = await fetchPostTarget(1);
    ok(result?.kind === "post");
    strictEqual(result.post.comments_count, candidate ? 2 : 1);
  }
});

test("a failed walk leaves a pending verified response usable", async () => {
  const response = Promise.withResolvers<Response>();
  providers(
    () => response.promise,
    async (id) => {
      if (id === 1) return Response.json(story);
      setTimeout(() => response.resolve(Response.json(bulk)), 10);
      return Response.json(null);
    },
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 1);
});

test("a mismatched tree falls back without accepting partial replies or overrunning the budget", async () => {
  const requests = providers(
    async () => Response.json({ ...bulk, comments: [] }),
    async (id) => Response.json(id === 1 ? story : { ...reply, parent: 99 }),
  );
  await rejects(fetchPostTarget(1), /incomplete/u);
  deepStrictEqual(requests, ["bulk", 1, 2]);
  requests.length = 0;
  await rejects(fetchPostTarget(1, new RequestBudget(2)), /budget/u);
  deepStrictEqual(requests, ["bulk", 1]);
});

test("a large discussion waits for HackerWeb without speculating on a Firebase walk", async () => {
  const comments = Array.from({ length: 81 }, (_, i) => ({
    id: i + 2,
    content: "ok",
    comments: [],
  }));
  const requests = providers(
    async () => {
      await Bun.sleep(350);
      return Response.json({ ...bulk, comments });
    },
    async () => Response.json({ ...story, descendants: 81, kids: comments.map((c) => c.id) }),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 81);
  deepStrictEqual(requests, ["bulk", 1]);
});

test("children start before a slow sibling finishes and concurrent work stays bounded", async () => {
  const slow = Promise.withResolvers<typeof reply>();
  let active = 0;
  let peak = 0;
  const items = await loadDescendants({ ...story, kids: [2, 3, 4, 5, 6, 7] }, async (id) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    if (id === 8) slow.resolve(reply);
    const item =
      id === 2
        ? await slow.promise
        : { ...reply, id, parent: id === 8 ? 3 : 1, kids: id === 3 ? [8] : [] };
    active--;
    return item;
  });
  strictEqual(peak, 5);
  strictEqual(items.size, 7);
  await rejects(
    loadDescendants(story, async () => ({ ...reply, kids: [1] })),
    /Duplicate/u,
  );
});
