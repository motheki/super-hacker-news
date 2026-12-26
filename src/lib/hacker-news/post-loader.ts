import { isRootItemType } from "~/lib/item";
import type { Post } from "~/lib/post";
import type { BudgetSnapshot } from "./budget";
import type { OfficialItem } from "./codec";
import { readablePost } from "./discussion";

const FALLBACK_DELAY_MS = 500;

type PostProvider = "hn" | "algolia" | "hnpwa" | "none" | "official";
type SelectionReason =
  | "all-unavailable"
  | "budget-exhausted"
  | "official-fallback"
  | "official-incomplete"
  | "primary"
  | "secondary"
  | "verified-empty"
  | "discussion-page";

export interface PostSelectionMetric {
  readonly hedged: boolean;
  readonly aggregatedCount: number | null;
  readonly secondaryCount: number | null;
  readonly durationMs: number;
  readonly officialCount: number | null;
  readonly postId: number;
  readonly reason: SelectionReason;
  readonly selectedProvider: PostProvider;
  readonly subrequestsRemaining?: number;
  readonly subrequestsUsed?: number;
}

interface PostLoaders {
  readonly canLoadOfficial?: (root: OfficialItem) => boolean;
  readonly getDiscussion: (signal: AbortSignal) => Promise<Post | null>;
  readonly getAggregated: (signal: AbortSignal) => Promise<Post | null>;
  readonly getOfficialPost: (root: OfficialItem) => Promise<Post | null>;
  readonly getOfficialRoot: (signal: AbortSignal) => Promise<OfficialItem | null>;
  readonly getOfficialSummary: (root: OfficialItem) => Post | null;
  readonly getSecondary: (signal: AbortSignal) => Promise<Post | null>;
  readonly getBudget?: () => BudgetSnapshot;
  readonly report: (metric: PostSelectionMetric) => void;
}

export class PostUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PostUnavailableError";
  }
}

function durationSince(start: number) {
  return Math.round((performance.now() - start) * 10) / 10;
}

// Null means this source missed. Wait for another source even if the miss was fast.
async function firstUsable<T>(a: Promise<T | null>, b: Promise<T | null>) {
  return (await Promise.race([a, b])) ?? (await a) ?? (await b);
}

async function settle<T>(load: () => Promise<T>) {
  try {
    return { status: "fulfilled", value: await load() } as const;
  } catch (reason) {
    return { reason, status: "rejected" } as const;
  }
}

export async function loadPost(postId: number, loaders: Readonly<PostLoaders>) {
  const controller = new AbortController();
  try {
    return await selectPost(postId, loaders, controller.signal);
  } finally {
    controller.abort();
  }
}

async function selectPost(postId: number, loaders: Readonly<PostLoaders>, signal: AbortSignal) {
  const start = performance.now();
  let aggregatedCount: number | null = null;
  let officialCount: number | null = null;
  let secondaryCount: number | null = null;
  const report = (reason: SelectionReason, selectedProvider: PostProvider) => {
    loaders.report({
      hedged,
      aggregatedCount,
      secondaryCount,
      durationMs: durationSince(start),
      officialCount,
      postId,
      reason,
      selectedProvider,
      ...loaders.getBudget?.(),
    });
  };

  const page = settle(() => loaders.getDiscussion(signal));
  let timer: ReturnType<typeof setTimeout>;
  const delay = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), FALLBACK_DELAY_MS);
  });
  const first = await Promise.race([page, delay]).finally(() => clearTimeout(timer));
  const hedged = first === null;
  if (first?.status === "fulfilled" && first.value?.id === postId) {
    report("discussion-page", "hn");
    return first.value;
  }

  // A slow HN response can still win while the API checks are in flight.
  const rootRequest = settle(() => loaders.getOfficialRoot(signal));
  const primary = settle(() => loaders.getAggregated(signal));
  const secondary = settle(() => loaders.getSecondary(signal));
  const verified = async () => {
    const result = await rootRequest;
    const root = result.status === "fulfilled" ? result.value : null;
    if (!root || root.id !== postId || root.deleted || root.dead || !isRootItemType(root.type))
      return null;
    officialCount = root.descendants ?? null;
    const summary = loaders.getOfficialSummary(root);
    if (!summary) return null;
    if ((officialCount ?? 0) === 0 && !root.kids?.length) {
      return { post: summary, provider: "official", reason: "verified-empty" } as const;
    }

    const topLevel = new Set(root.kids);
    const check = (candidate: Post | null, provider: "hnpwa" | "algolia") => {
      if (
        candidate?.id !== postId ||
        signal.aborted ||
        candidate.comments.some((c) => !topLevel.has(c.id))
      )
        return null;
      const post = readablePost(candidate);
      if (provider === "hnpwa") aggregatedCount = post?.comments_count ?? null;
      else secondaryCount = post?.comments_count ?? null;
      if (!post || !post.comments_count || post.comments_count !== officialCount) return null;
      return {
        post: { ...summary, comments: post.comments, comments_count: post.comments_count },
        provider,
        reason: provider === "hnpwa" ? "primary" : "secondary",
      } as const;
    };
    return firstUsable(
      primary.then((r) => (r.status === "fulfilled" ? check(r.value, "hnpwa") : null)),
      secondary.then((r) => (r.status === "fulfilled" ? check(r.value, "algolia") : null)),
    );
  };
  const winner = await firstUsable<{ post: Post; provider: PostProvider; reason: SelectionReason }>(
    page.then((r) =>
      r.status === "fulfilled" && r.value?.id === postId
        ? { post: r.value, provider: "hn", reason: "discussion-page" }
        : null,
    ),
    verified(),
  );
  if (winner) {
    report(winner.reason, winner.provider);
    return winner.post;
  }

  const rootResult = await rootRequest;
  const root = rootResult.status === "fulfilled" ? rootResult.value : null;
  if (!root) {
    report("all-unavailable", "none");
    const results = [rootResult, await primary, await secondary];
    if (results.every((r) => r.status === "fulfilled" && r.value === null)) return null;
    throw new PostUnavailableError("Cannot verify the discussion against Hacker News");
  }
  if (
    root.id !== postId ||
    root.dead ||
    root.deleted ||
    !isRootItemType(root.type) ||
    !loaders.getOfficialSummary(root)
  ) {
    report("all-unavailable", "none");
    return null;
  }
  if (loaders.canLoadOfficial?.(root) === false) {
    report("budget-exhausted", "none");
    throw new PostUnavailableError("The official comment tree exceeds the request budget");
  }
  try {
    const tree = await loaders.getOfficialPost(root);
    const official = tree?.id === postId ? readablePost(tree) : null;
    if (!official || (!official.comments_count && officialCount))
      throw new Error("Missing official replies");
    report("official-fallback", "official");
    return official;
  } catch (cause) {
    report("official-incomplete", "none");
    throw new PostUnavailableError("Every complete post provider failed", { cause });
  }
}
