import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { withPostCache, type PostCache } from "~/lib/hacker-news/post-cache";
import { loadPost, PostUnavailableError } from "~/lib/hacker-news/post-loader";
import type { Post } from "~/lib/post";

const post: Post = {
  id: 123,
  title: "Example",
  points: 3,
  user: "author",
  time: 1,
  time_ago: "1h",
  comments: [{ id: 124, comments: [] }],
  comments_count: 1,
};
const empty = { ...post, comments: [], comments_count: 0 };
const root = { id: post.id, type: "story", descendants: 1 };

function providers() {
  return {
    getAggregated: vi.fn<(signal: AbortSignal) => Promise<Post | null>>().mockResolvedValue(post),
    getOfficialRoot: vi.fn().mockResolvedValue(root),
    getSecondary: vi.fn().mockResolvedValue({ ...post, title: "Secondary" }),
    getOfficialPost: vi.fn().mockResolvedValue(post),
    report: vi.fn(),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("discussion providers", () => {
  it("uses one request for a fast tree and only verifies the root for a fast empty tree", async () => {
    const loaders = providers();
    expect(await loadPost(post.id, loaders)).toBe(post);
    expect(loaders.getOfficialRoot).not.toHaveBeenCalled();
    loaders.getAggregated.mockResolvedValue(empty);
    loaders.getOfficialRoot.mockResolvedValue({ ...root, descendants: 0 });
    expect(await loadPost(post.id, loaders)).toBe(empty);
    expect(loaders.getSecondary).not.toHaveBeenCalled();
  });

  it("starts both backups after 900 ms and cancels a slow primary", async () => {
    vi.useFakeTimers();
    const loaders = providers();
    loaders.getAggregated.mockImplementation(
      (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("cancelled")));
        }),
    );
    const result = loadPost(post.id, loaders);
    await vi.advanceTimersByTimeAsync(899);
    expect(loaders.getSecondary).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await result)?.title).toBe("Secondary");
    expect(loaders.getOfficialRoot).toHaveBeenCalledTimes(1);
    expect(loaders.getSecondary).toHaveBeenCalledTimes(1);
    expect(loaders.getAggregated.mock.calls[0]?.[0].aborted).toBe(true);
  });

  it("lets the primary win while the backups are pending", async () => {
    vi.useFakeTimers();
    const loaders = providers();
    const primary = Promise.withResolvers<Post>();
    const secondary = Promise.withResolvers<Post>();
    loaders.getAggregated.mockReturnValue(primary.promise);
    loaders.getSecondary.mockReturnValue(secondary.promise);
    const result = loadPost(post.id, loaders);
    await vi.advanceTimersByTimeAsync(900);
    primary.resolve(post);
    expect(await result).toBe(post);
    expect(loaders.getSecondary.mock.calls[0]?.[0].aborted).toBe(true);
    secondary.resolve(empty);
  });

  it.each([empty, { ...post, id: 999 }])(
    "waits for the primary when the backup is unusable",
    async (backup) => {
      vi.useFakeTimers();
      const loaders = providers();
      const primary = Promise.withResolvers<Post>();
      loaders.getAggregated.mockReturnValue(primary.promise);
      loaders.getSecondary.mockResolvedValue(backup);
      const result = loadPost(post.id, loaders);
      await vi.advanceTimersByTimeAsync(901);
      expect(loaders.getOfficialPost).not.toHaveBeenCalled();
      primary.resolve(post);
      expect(await result).toBe(post);
      expect(loaders.getSecondary).toHaveBeenCalledTimes(1);
    },
  );

  it("does not wait for a stalled secondary once the primary empty tree is verified", async () => {
    vi.useFakeTimers();
    const loaders = providers();
    const primary = Promise.withResolvers<Post>();
    const secondary = Promise.withResolvers<Post>();
    loaders.getAggregated.mockReturnValue(primary.promise);
    loaders.getSecondary.mockReturnValue(secondary.promise);
    loaders.getOfficialRoot.mockResolvedValue({ ...root, descendants: 0 });
    const result = loadPost(post.id, loaders);
    await vi.advanceTimersByTimeAsync(900);
    primary.resolve(empty);
    expect(await result).toBe(empty);
    secondary.resolve(empty);
  });

  it("honors deleted roots even when Algolia has a tree", async () => {
    const loaders = providers();
    loaders.getAggregated.mockResolvedValue(null);
    loaders.getOfficialRoot.mockResolvedValue({ ...root, deleted: true });
    expect(await loadPost(post.id, loaders)).toBeNull();
  });

  it("rejects unverified empty trees and respects the reconstruction budget", async () => {
    const loaders = providers();
    loaders.getAggregated.mockResolvedValue(empty);
    loaders.getSecondary.mockResolvedValue(empty);
    loaders.getOfficialRoot.mockResolvedValueOnce(null);
    await expect(loadPost(post.id, loaders)).rejects.toThrow(PostUnavailableError);
    await expect(loadPost(post.id, { ...loaders, canLoadOfficial: () => false })).rejects.toThrow(
      /budget/u,
    );
    expect(loaders.getOfficialPost).not.toHaveBeenCalled();
  });
});

function postStore() {
  const entries = new Map<string, Response>();
  const cache: PostCache = {
    match: (key) => Promise.resolve(entries.get(key)?.clone()),
    delete: (key) => Promise.resolve(entries.delete(key)),
    put: (key, value) => {
      entries.set(key, value);
      return Promise.resolve();
    },
  };
  let time = 1000;
  const options = { openCache: () => Promise.resolve(cache), now: () => time, report: vi.fn() };
  const restore = () =>
    withPostCache(post.id, () => Promise.reject(new PostUnavailableError("offline")), options);
  return {
    cache,
    options,
    restore,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("discussion fallback cache", () => {
  it("returns before the write finishes and limits recovery to one hour", async () => {
    const { cache, options, restore, advance } = postStore();
    const gate = Promise.withResolvers<void>();
    const put = cache.put.bind(cache);
    cache.put = async (key, response) => {
      await gate.promise;
      await put(key, response);
    };
    const tasks: Promise<void>[] = [];
    expect(
      await withPostCache(post.id, () => Promise.resolve(post), {
        ...options,
        waitUntil: (work) => tasks.push(work),
      }),
    ).toBe(post);
    expect(tasks).toHaveLength(1);
    gate.resolve();
    await Promise.all(tasks);
    expect(await restore()).toEqual({
      ...post,
      comments: [{ id: 124, comments: [], comments_count: 0 }],
      stale: true,
    });
    advance(3_600_000);
    await expect(restore()).rejects.toThrow("offline");
  });

  it("prevents an older slow load from overwriting a newer snapshot", async () => {
    const { options, restore, advance } = postStore();
    const slow = Promise.withResolvers<Post>();
    const pending = withPostCache(post.id, () => slow.promise, options);
    advance(100);
    await withPostCache(post.id, () => Promise.resolve(post), options);
    slow.resolve(empty);
    await pending;
    expect((await restore())?.comments_count).toBe(1);
  });

  it("does not resurrect a discussion when a write completes after deletion", async () => {
    const { cache, options, restore, advance } = postStore();
    const gate = Promise.withResolvers<void>();
    const put = cache.put.bind(cache);
    cache.put = async (key, response) => {
      if (!key.endsWith("/deleted")) await gate.promise;
      await put(key, response);
    };
    const tasks: Promise<void>[] = [];
    await withPostCache(post.id, () => Promise.resolve(post), {
      ...options,
      waitUntil: (work) => tasks.push(work),
    });
    advance(100);
    await withPostCache(post.id, () => Promise.resolve(null), options);
    gate.resolve();
    await Promise.all(tasks);
    await expect(restore()).rejects.toThrow("offline");
  });
});
