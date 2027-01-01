/// <reference types="bun" />
/// <reference lib="es2024" />
import { deepStrictEqual, ok, rejects, strictEqual } from "node:assert";
import { afterEach, mock, test } from "bun:test";
import type { Comment } from "../src/lib/post";
import { RequestBudget } from "../src/lib/hacker-news/budget";
import { loadDescendants } from "../src/lib/hacker-news/tree";

const realtimeReads: string[] = [];
const disconnected: string[] = [];
const deleted: string[] = [];
await mock.module("firebase/app", () => ({
  initializeApp: (_options: unknown, name: string) => name,
  deleteApp: async (name: string) => deleted.push(name),
}));
await mock.module("firebase/database", () => ({
  forceWebSockets: () => {},
  getDatabase: (name: string) => name,
  goOffline: (name: string) => disconnected.push(name),
  ref: (_db: string, path: string) => path,
  get: async (path: string) => {
    realtimeReads.push(path);
    const id = Number(path.split("/").at(-1));
    return { val: () => ({ ...reply, id, text: "Live<script>unsafe()</script>" }) };
  },
}));
const { fetchPostTarget } = await import("../src/lib/hacker-news/post-loader");
const { postContent } = await import("../src/views/post");
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  realtimeReads.length = disconnected.length = deleted.length = 0;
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
  hnpwa: (signal: AbortSignal) => Promise<Response> = async () => Response.json(null),
) {
  const requests: (number | "bulk" | "hnpwa")[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const signal = init.signal;
    ok(signal);
    if (url.startsWith("https://api.hackerwebapp.com/")) {
      requests.push("bulk");
      return hackerWeb(signal);
    }
    if (url.startsWith("https://api.hnpwa.com/")) {
      requests.push("hnpwa");
      return hnpwa(signal);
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

test("a fast verified tree uses three requests and caches only sanitized replies", async () => {
  const requests = providers(
    async () => Response.json(bulk),
    async () => Response.json(story),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.title, "Story");
  strictEqual(result.post.comments[0]?.content, undefined);
  deepStrictEqual(result.post.comments[0]?.segments, [{ kind: "html", html: "HackerWeb" }]);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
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
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2]);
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
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2]);
  requests.length = 0;
  await rejects(fetchPostTarget(1, new RequestBudget(2)), /budget/u);
  deepStrictEqual(requests, ["hnpwa", 1]);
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
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
});

test("an older initial snapshot defers missing roots to background verification", async () => {
  const comments = Array.from({ length: 148 }, (_, i) => ({ ...bulk.comments[0], id: i + 2 }));
  const root = { ...story, descendants: 149, kids: [...comments.map((c) => c.id), 150] };
  const requests = providers(
    async () => Response.json({ ...bulk, comments, comments_count: comments.length }),
    async () => Response.json(root),
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
  ok(result?.kind === "post" && "needsVerification" in result);
  strictEqual(result.post.title, story.title);
  strictEqual(result.post.comments_count, 148);
  strictEqual(result.post.commentsLagging, true);
  strictEqual(realtimeReads.length, 0);
  const markup = postContent(result.post).value;
  ok(!markup.includes("unsafe()"));
});

test("an unusable large snapshot falls back to one request-scoped Firebase connection", async () => {
  const kids = Array.from({ length: 149 }, (_, i) => 150 - i);
  const requests = providers(
    async () => new Response(null, { status: 503 }),
    async () => Response.json({ ...story, kids, descendants: kids.length }),
  );
  const budget = new RequestBudget();
  const result = await fetchPostTarget(1, budget);
  ok(result?.kind === "post");
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
  strictEqual(budget.snapshot().subrequestsUsed, 4);
  deepStrictEqual(
    realtimeReads,
    kids.map((id) => `v0/item/${id}`),
  );
  deepStrictEqual(
    result.post.comments.map((item: Comment) => item.id),
    kids,
  );
  strictEqual(result.post.comments_count, kids.length);
  deepStrictEqual(result.post.comments[0]?.segments, [{ kind: "html", html: "Live" }]);
  strictEqual(disconnected.length, 1);
  deepStrictEqual(deleted, disconnected);
});

test("a realtime walk closes on validation failure and enforces its own read limit", async () => {
  const { getRealtimePost } = await import("../src/lib/hacker-news/realtime");
  await rejects(getRealtimePost({ ...story, id: 99 }, 1), /incomplete/u);
  await rejects(getRealtimePost({ ...story, kids: [2, 3] }, 1), /read limit/u);
  deepStrictEqual(realtimeReads, ["v0/item/2", "v0/item/2"]);
  strictEqual(new Set(disconnected).size, 2);
  deepStrictEqual(deleted, disconnected);
});

test("a discussion larger than the realtime limit skips the socket", async () => {
  const requests = providers(
    async () => Response.json(null),
    async () => Response.json({ ...story, descendants: 501 }),
  );
  await rejects(fetchPostTarget(1), /budget/u);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
  strictEqual(realtimeReads.length, 0);
});

test("a limited budget does not make invalid or truncated snapshots usable", async () => {
  for (const candidate of [
    bulk,
    { ...bulk, id: 99, comments_count: 1 },
    { ...bulk, comments_count: 2 },
    { ...bulk, comments_count: 1, comments: [{ ...bulk.comments[0], id: 99 }] },
    { ...bulk, comments_count: 2, comments: [...bulk.comments, ...bulk.comments] },
    { ...bulk, comments_count: 1, comments: [{ ...bulk.comments[0], deleted: true }] },
  ]) {
    const requests = providers(
      async () => Response.json(null),
      async () => Response.json({ ...story, descendants: 149 }),
      async () => Response.json(candidate),
    );
    await rejects(fetchPostTarget(1, new RequestBudget(2)), /budget/u);
    deepStrictEqual(requests, ["hnpwa", 1]);
  }
});

test("hidden descendants cannot push the default walk past 50 requests", async () => {
  const kids = Array.from({ length: 47 }, (_, i) => i + 2);
  const requests = providers(
    async () => Response.json({ ...bulk, comments_count: 1 }),
    async (id) => {
      if (id === 1) return Response.json({ ...story, kids, descendants: 47 });
      return Response.json({ ...reply, id, deleted: id === 2, kids: id === 2 ? [50] : [] });
    },
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.commentsLagging, true);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", ...kids]);
});

test("a runtime subrequest limit also stops the walk without a retry", async () => {
  const requests = providers(
    async () => Response.json({ ...bulk, comments_count: 1 }),
    async (id) => {
      if (id === 1) return Response.json({ ...story, descendants: 2 });
      throw new Error("Too many subrequests by single Worker invocation.");
    },
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.commentsLagging, true);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2]);
});

test("a walk that fits takes priority over a lagging snapshot", async () => {
  const requests = providers(
    async () => Response.json({ ...bulk, comments_count: 1 }),
    async (id) =>
      Response.json(id === 1 ? { ...story, descendants: 2, kids: [2, 3] } : { ...reply, id }),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 2);
  ok(!result.post.commentsLagging);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2, 3]);
});

test("a successful Firebase walk takes precedence over replies removed from a stale snapshot", async () => {
  providers(
    async () => Response.json({ ...bulk, comments_count: 1 }),
    async (id) =>
      Response.json(id === 1 ? { ...story, descendants: 2 } : { ...reply, deleted: true }),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 0);
  ok("removed" in result && result.removed?.has(2));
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
  strictEqual(peak, 4);
  strictEqual(items.size, 7);
  await rejects(
    loadDescendants(story, async () => ({ ...reply, kids: [1] })),
    /Duplicate/u,
  );
});

test("HNPWA starts first and wins when both trees are ready before Firebase", async () => {
  const root = Promise.withResolvers<Response>();
  const requests = providers(
    async () => Response.json(bulk),
    () => root.promise,
    async () => Response.json({ ...bulk, comments: [{ id: 2, content: "HNPWA", comments: [] }] }),
  );
  const result = fetchPostTarget(1);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
  await Bun.sleep(1);
  root.resolve(Response.json(story));
  const selected = await result;
  ok(selected?.kind === "post");
  strictEqual(selected.post.title, story.title);
  deepStrictEqual(selected.post.comments[0]?.segments, [{ kind: "html", html: "HNPWA" }]);
});

test("a stalled HNPWA request does not delay a verified HackerWeb response", async () => {
  let cancelled = false;
  providers(
    async () => Response.json(bulk),
    async () => Response.json(story),
    (signal) => {
      signal.addEventListener("abort", () => {
        cancelled = true;
      });
      return pending(signal);
    },
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(cancelled, true);
  deepStrictEqual(result.post.comments[0]?.segments, [{ kind: "html", html: "HackerWeb" }]);
});

test("verified HNPWA replies cancel a stalled HackerWeb request", async () => {
  let cancelled = false;
  providers(
    (signal) => {
      signal.addEventListener("abort", () => {
        cancelled = true;
      });
      return pending(signal);
    },
    async () => Response.json(story),
    async () => Response.json(bulk),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.title, story.title);
  deepStrictEqual(result.post.comments[0]?.segments, [{ kind: "html", html: "HackerWeb" }]);
  strictEqual(cancelled, true);
});

test("a fast but stale HNPWA tree cannot displace a complete or more recent tree", async () => {
  const comments = Array.from({ length: 60 }, (_, i) => ({ ...bulk.comments[0], id: i + 2 }));
  for (const descendants of [60, 61]) {
    providers(
      async () => {
        await Bun.sleep(10);
        return Response.json({ ...bulk, comments, comments_count: 60 });
      },
      async () => Response.json({ ...story, kids: comments.map((c) => c.id), descendants }),
      async () => Response.json({ ...bulk, comments_count: 1 }),
    );
    const result = await fetchPostTarget(1);
    ok(result?.kind === "post");
    strictEqual(result.post.comments_count, 60);
    strictEqual(result.post.commentsLagging, descendants === 61);
    strictEqual(realtimeReads.length, descendants === 60 ? 0 : 60);
  }
});

test("a matching count can lag new top-level IDs, which are checked, ranked and sanitized", async () => {
  const requests = providers(
    async () => Response.json(null),
    async (id) => {
      if (id === 1) return Response.json({ ...story, kids: [3, 2, 4, 5, 6] });
      if (id === 6) return Response.json(null);
      if (id === 3) await Bun.sleep(282);
      return Response.json({
        ...reply,
        id,
        text: "New<script>bad()</script>",
        parent: id === 4 ? 99 : 1,
        dead: id === 5,
      });
    },
    async () => Response.json(bulk),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 3, 4, 5, 6]);
  deepStrictEqual(
    result.post.comments.map((item: Comment) => item.id),
    [3, 2],
  );
  deepStrictEqual(result.post.comments[0]?.segments, [{ kind: "html", html: "New" }]);
  strictEqual(result.post.comments_count, 2);
  strictEqual(result.post.commentsLagging, true);
});

test("a slow missing reply cannot block an otherwise verified discussion", async () => {
  providers(
    async () => Response.json(bulk),
    async (id, signal) => (id === 1 ? Response.json({ ...story, kids: [2, 3] }) : pending(signal)),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 1);
});

test("optional replies cannot exhaust the slot reserved for the story or overrun a tight budget", async () => {
  for (const limit of [2, 3]) {
    const requests = providers(
      async () => Response.json(bulk),
      async () => Response.json({ ...story, kids: [2, 3] }),
      async () => Response.json(bulk),
    );
    const budget = new RequestBudget(limit);
    const result = await fetchPostTarget(1, budget);
    ok(result?.kind === "post");
    strictEqual(result.post.comments_count, 1);
    strictEqual(budget.snapshot().subrequestsUsed, limit);
    deepStrictEqual(requests, limit === 2 ? ["hnpwa", 1] : ["hnpwa", 1, "bulk"]);
  }
});

test("a usable snapshot survives a stalled alternative on a large thread", async () => {
  let cancelled = false;
  providers(
    (signal) => {
      signal.addEventListener("abort", () => {
        cancelled = true;
      });
      return pending(signal);
    },
    async () => Response.json({ ...story, descendants: 501 }),
    async () => Response.json({ ...bulk, comments_count: 1 }),
  );
  const result = await fetchPostTarget(1);
  ok(result?.kind === "post");
  strictEqual(result.post.comments_count, 1);
  strictEqual(result.post.commentsLagging, true);
  strictEqual(cancelled, true);
  strictEqual(realtimeReads.length, 0);
});

test("a populated HNPWA shortcut renders before any verification request", async () => {
  const requests = providers(
    pending,
    async () => {
      throw new Error("unexpected Firebase request");
    },
    async () => Response.json(bulk),
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  strictEqual(result.post.comments_count, 1);
  ok(!postContent(result.post).value.includes("unsafe()"));
  deepStrictEqual(requests, ["hnpwa"]);
});

test("empty, mismatched, hidden and invalid shortcuts fall back to a checked tree", async () => {
  for (const candidate of [
    null,
    { ...bulk, id: 99 },
    { ...bulk, user: " " },
    { ...bulk, title: " " },
    { ...bulk, dead: true },
    { ...bulk, deleted: true },
    { ...bulk, type: "comment" },
    { ...bulk, comments: [] },
    { ...bulk, comments: [...bulk.comments, ...bulk.comments] },
    { ...bulk, comments: [{ ...bulk.comments[0], dead: true }] },
    { ...bulk, comments: [{ ...bulk.comments[0], content: "<p>[delayed]" }] },
  ]) {
    const requests = providers(
      async () => Response.json(bulk),
      async () => Response.json(story),
      async () => Response.json(candidate),
    );
    const result = await fetchPostTarget(1, new RequestBudget(), "initial");
    ok(result?.kind === "post" && !("needsVerification" in result));
    strictEqual(result.post.title, story.title);
    deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
  }
});

test("a stalled shortcut falls back and cancels its single HNPWA request", async () => {
  let aborted = false;
  const requests = providers(
    async () => Response.json(bulk),
    async () => Response.json(story),
    (signal) => {
      signal.addEventListener("abort", () => {
        aborted = true;
      });
      return pending(signal);
    },
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && !("needsVerification" in result));
  strictEqual(aborted, true);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
});

test("late HNPWA replies can still win while Firebase and HackerWeb are pending", async () => {
  const late = Promise.withResolvers<Response>();
  const requests = providers(
    (signal) => {
      late.resolve(Response.json(bulk));
      return pending(signal);
    },
    (_, signal) => pending(signal),
    () => late.promise,
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  const page = postContent(result.post, true).value;
  ok(page.includes('id="comment-2"'));
  ok(!page.includes("news.ycombinator.com/item"));
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
}, 900);

test("an older HackerWeb result cannot override story or reply removals", async () => {
  const older = { ...bulk, comments: [...bulk.comments, { ...bulk.comments[0], id: 3 }] };
  for (const deleted of [true, false]) {
    providers(
      async () => Response.json(older),
      async (id) => {
        await Bun.sleep(5);
        return Response.json(
          id === 1 ? { ...story, deleted, kids: [2, 3] } : id === 2 ? reply : null,
        );
      },
    );
    const result = await fetchPostTarget(1, new RequestBudget(), "initial");
    if (deleted) strictEqual(result, null);
    else {
      ok(result?.kind === "post");
      deepStrictEqual(
        result.post.comments.map((c: Comment) => c.id),
        [2],
      );
    }
  }
});

test("a stalled Firebase root permits an unchecked snapshot without a retry", async () => {
  const requests = providers(
    async () => Response.json(bulk),
    (_, signal) => pending(signal),
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
}, 1500);

test("a partial bulk response wins immediately even when a full REST walk would fit", async () => {
  const requests = providers(
    async () => Response.json({ ...bulk, comments_count: 3 }),
    async () => Response.json({ ...story, kids: [2, 3], descendants: 3 }),
    pending,
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  strictEqual(result.post.title, story.title);
  strictEqual(result.post.comments_count, 1);
  strictEqual(result.post.commentsLagging, true);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
});

test("a late bulk response cancels an in-flight Firebase preview", async () => {
  const late = Promise.withResolvers<Response>();
  let cancelled = false;
  const requests = providers(
    () => late.promise,
    async (id, signal) => {
      if (id === 1) return Response.json(story);
      signal.addEventListener("abort", () => {
        cancelled = true;
      });
      late.resolve(Response.json(bulk));
      return pending(signal);
    },
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && !("needsVerification" in result));
  strictEqual(result.post.comments_count, 1);
  strictEqual(cancelled, true);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2]);
});

test("stalled bulk providers allow one ranked preview batch, without retries or nested reads", async () => {
  const kids = [6, 5, 4, 3, 2];
  const requests = providers(
    pending,
    async (id) => {
      if (id === 1) return Response.json({ ...story, kids, descendants: 510 });
      if (id === 5) return new Response(null, { status: 503 });
      return Response.json({
        ...reply,
        id,
        kids: [9],
        text: "Preview<script>unsafe()</script>",
      });
    },
    pending,
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  deepStrictEqual(
    result.post.comments.map((c: Comment) => c.id),
    [6, 4, 3],
  );
  ok(!postContent(result.post).value.includes("unsafe()"));
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 6, 5, 4, 3]);
  strictEqual(realtimeReads.length, 0);
}, 1000);

test("a preview validates parents, hides tombstones and obeys the remaining budget", async () => {
  const requests = providers(
    async () => Response.json({ ...bulk, comments: [{ ...bulk.comments[0], id: 99 }] }),
    async (id) => {
      if (id === 1) return Response.json({ ...story, kids: [2, 3, 4, 5], descendants: 4 });
      return Response.json({ ...reply, id, parent: id === 2 ? 99 : 1, deleted: id === 3 });
    },
  );
  const result = await fetchPostTarget(1, new RequestBudget(6), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  deepStrictEqual(
    result.post.comments.map((c: Comment) => c.id),
    [4],
  );
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2, 3, 4]);
});

test("a complete Firebase preview needs no follow-up, but nested children require verification", async () => {
  for (const nested of [true, false]) {
    const requests = providers(
      async () => Response.json(null),
      async (id) => Response.json(id === 1 ? story : { ...reply, kids: nested ? [3] : [] }),
    );
    const result = await fetchPostTarget(1, new RequestBudget(), "initial");
    ok(result?.kind === "post");
    strictEqual("needsVerification" in result, nested);
    strictEqual(result.post.comments_count, 1);
    deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2]);
  }
});

test("a failed preview keeps the story and requests verification instead of reporting an empty thread", async () => {
  const requests = providers(
    async () => Response.json(null),
    async (id) => Response.json(id === 1 ? story : null),
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && "needsVerification" in result);
  strictEqual(result.post.title, story.title);
  strictEqual(result.post.commentsLagging, true);
  strictEqual(result.post.comments_count, 0);
  const page = postContent(result.post).value;
  ok(!page.includes("No comments yet") && !page.includes("0 comments"));
  ok(page.includes('href="#comments"'));
  ok(!page.includes("news.ycombinator.com/item"));
  deepStrictEqual(requests, ["hnpwa", 1, "bulk", 2]);
});

test("a genuinely empty story cancels bulk requests without scheduling verification", async () => {
  const requests = providers(pending, async () =>
    Response.json({ ...story, descendants: 0, kids: [] }),
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "initial");
  ok(result?.kind === "post" && !("needsVerification" in result));
  ok(postContent(result.post).value.includes("No comments yet"));
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
});

test("when Firebase answers first, missing or hidden stories and redirects take precedence", async () => {
  for (const root of [null, { ...story, deleted: true }, { ...story, dead: true }]) {
    providers(
      async () => Response.json(bulk),
      async () => Response.json(root),
    );
    strictEqual(await fetchPostTarget(1, new RequestBudget(), "initial"), null);
  }
  const requests = providers(pending, async (id) => Response.json(id === 2 ? reply : story));
  deepStrictEqual(await fetchPostTarget(2, new RequestBudget(), "initial"), {
    kind: "redirect",
    rootId: 1,
  });
  deepStrictEqual(requests, ["hnpwa", 2, "bulk", 1]);
});

test("verified updates include only missing IDs in parent-first order, even under a known reply", async () => {
  const { missingReplies } = await import("../src/views/comment");
  const child = (id: number, comments: Comment[] = []) => ({
    id,
    content: "reply<script>bad()</script>",
    comments,
  });
  const tree = [child(2, [child(3, [child(4), child(5)])]), child(6)];
  const updates = missingReplies(tree, new Set([2, 4]));
  deepStrictEqual(
    updates.map(({ id, parentId }) => [id, parentId]),
    [
      [3, 2],
      [5, 3],
      [6, undefined],
    ],
  );
  ok(
    updates.every(({ html }) => !html.includes("bad()") && html.match(/<article/gu)?.length === 1),
  );
  ok(updates[1]?.html.includes('href="#comment-2">root'));
  deepStrictEqual(missingReplies(tree, new Set([2, 3, 4, 5, 6])), []);
});

test("background verification fills a lagging snapshot over a bounded Firebase connection", async () => {
  const kids = Array.from({ length: 55 }, (_, i) => i + 2);
  const requests = providers(
    async () => Response.json({ ...bulk, comments_count: 1 }),
    async () => Response.json({ ...story, descendants: kids.length, kids }),
    async () => Response.json({ ...bulk, comments_count: 1 }),
  );
  const result = await fetchPostTarget(1, new RequestBudget(), "verified");
  ok(result?.kind === "post" && !("needsVerification" in result));
  strictEqual(result.post.comments_count, 55);
  strictEqual(realtimeReads.length, 55);
  strictEqual(disconnected.length, 1);
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
});

test("the replies route validates IDs, verifies against Firebase and never repeats known comments", async () => {
  const { repliesRoute } = await import("../src/routes/replies");
  const requests = providers(
    async () =>
      Response.json({
        ...bulk,
        comments: [...bulk.comments, { id: 3, content: "new<script>bad()</script>", comments: [] }],
      }),
    async () => Response.json({ ...story, descendants: 2, kids: [2, 3] }),
    async () => Response.json({ ...bulk, comments_count: 1 }),
  );
  const send = (body: string) =>
    repliesRoute(
      new Request("https://superhn.org/post/1/replies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }),
      "1",
    );
  strictEqual((await send('["2"]')).status, 400);
  strictEqual((await send(" ".repeat(131_073))).status, 413);
  strictEqual(requests.length, 0);
  const result = await send("[2]");
  strictEqual(result.status, 200);
  strictEqual(result.headers.get("cache-control"), "no-store");
  const data = (await result.json()) as { replies: { id: number; html: string }[] };
  deepStrictEqual(
    data.replies.map((r) => r.id),
    [3],
  );
  ok(!data.replies[0]?.html.includes("bad()"));
  deepStrictEqual(requests, ["hnpwa", 1, "bulk"]);
  strictEqual((await send("[2,3]")).status, 204);
});

test("verification keeps missing bulk replies when one Firebase child disappears", async () => {
  const { repliesRoute } = await import("../src/routes/replies");
  const kids = Array.from({ length: 10 }, (_, i) => i + 2);
  const comments = kids.slice(0, 8).map((id) => ({ ...bulk.comments[0], id }));
  providers(
    async () => Response.json(null),
    async (id) => Response.json(id === 1 ? { ...story, kids, descendants: 10 } : null),
    async () => Response.json({ ...bulk, comments, comments_count: 8 }),
  );
  const response = await repliesRoute(
    new Request("https://superhn.org/post/1/replies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "[2,3,4,5]",
    }),
    "1",
  );
  strictEqual(response.status, 200);
  const update = (await response.json()) as { replies: { id: number }[] };
  deepStrictEqual(
    update.replies.map((item) => item.id),
    [6, 7, 8, 9],
  );
});
