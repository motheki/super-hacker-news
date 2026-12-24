import { isRootItemType } from "~/lib/item";
import type { Post } from "~/lib/post";
import type { BudgetSnapshot } from "./budget";
import type { OfficialItem } from "./codec";

const FALLBACK_DELAY_MS = 900;

type PostProvider = "algolia" | "hackerwebapp" | "none" | "official";
type SelectionReason =
  | "all-unavailable"
  | "budget-exhausted"
  | "official-fallback"
  | "official-incomplete"
  | "primary"
  | "secondary"
  | "verified-empty"
  | "empty-unverified";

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
  readonly getAggregated: (signal: AbortSignal) => Promise<Post | null>;
  readonly getOfficialPost: (root: OfficialItem) => Promise<Post | null>;
  readonly getOfficialRoot: (signal: AbortSignal) => Promise<OfficialItem | null>;
  readonly getOfficialSummary?: (root: OfficialItem) => Post | null;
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

function toError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}

function durationSince(start: number) {
  return Math.round((performance.now() - start) * 10) / 10;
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

  // Keep the one-request path for fast discussions. Once the timer fires, overlap
  // both fallback requests with the primary and reuse them if the primary fails.
  const primary = settle(async () => {
    const post = await loaders.getAggregated(signal);
    // Resolve comment redirects via the official parent chain on a mismatch.
    return post?.id === postId ? post : null;
  });
  let timer: ReturnType<typeof setTimeout>;
  const delay = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), FALLBACK_DELAY_MS);
  });
  const first = await Promise.race([primary, delay]).finally(() => clearTimeout(timer));
  const hedged = first === null;
  const initial = first?.status === "fulfilled" ? first.value : null;
  if (initial !== null && initial.comments.length > 0) {
    aggregatedCount = initial.comments_count;
    report("primary", "hackerwebapp");
    return initial;
  }

  const loadSecondary = () => settle(() => loaders.getSecondary(signal));
  // A fast empty primary only needs verification from the official API.
  const secondaryRequest = initial === null ? loadSecondary() : null;
  const officialRequest = settle(() => loaders.getOfficialRoot(signal));
  const backups = async () => {
    const rootResult = await officialRequest;
    const root = rootResult.status === "fulfilled" ? rootResult.value : null;
    officialCount = root?.descendants ?? null;
    if (
      root !== null &&
      (root.id !== postId ||
        root.deleted ||
        root.dead ||
        !isRootItemType(root.type) ||
        loaders.getOfficialSummary?.(root) === null)
    ) {
      return { kind: "missing" } as const;
    }

    const verifiedEmpty =
      root !== null && (root.descendants ?? 0) === 0 && (root.kids?.length ?? 0) === 0;
    // Even when verification started speculatively, a confirmed empty story
    // need not wait for the other bulk provider to finish.
    if (verifiedEmpty) {
      const ready = secondaryRequest
        ? await Promise.race([primary, secondaryRequest.then(() => null)])
        : await primary;
      if (ready?.status === "fulfilled" && ready.value?.comments.length === 0) {
        return { kind: "empty", post: ready.value } as const;
      }
    }

    const secondaryResult = await (secondaryRequest ?? loadSecondary());
    const secondary = secondaryResult.status === "fulfilled" ? secondaryResult.value : null;
    secondaryCount = secondary?.comments_count ?? null;
    if (secondary?.id === postId && (secondary.comments.length > 0 || verifiedEmpty)) {
      return { kind: "secondary", post: secondary } as const;
    }
    return {
      kind: "incomplete",
      root,
      rootResult,
      secondaryResult,
      secondary,
      verifiedEmpty,
    } as const;
  };

  const fallback = backups();
  if (hedged) {
    const winner = await Promise.race([primary, fallback]);
    if ("status" in winner && winner.status === "fulfilled" && winner.value?.comments.length) {
      aggregatedCount = winner.value.comments_count;
      report("primary", "hackerwebapp");
      return winner.value;
    }
  }

  const result = await fallback;
  if (result.kind === "missing") {
    report("all-unavailable", "none");
    return null;
  }
  if (result.kind === "empty") {
    aggregatedCount = result.post.comments_count;
    report("verified-empty", "hackerwebapp");
    return result.post;
  }
  if (result.kind === "secondary") {
    report(result.post.comments.length > 0 ? "secondary" : "verified-empty", "algolia");
    return result.post;
  }

  // An invalid or empty backup must never beat a usable primary.
  const { root, rootResult, secondaryResult, secondary, verifiedEmpty } = result;
  const aggregatedResult = await primary;
  const aggregated = aggregatedResult.status === "fulfilled" ? aggregatedResult.value : null;
  aggregatedCount = aggregated?.comments_count ?? null;
  if (aggregated !== null && (aggregated.comments.length > 0 || verifiedEmpty)) {
    report(aggregated.comments.length > 0 ? "primary" : "verified-empty", "hackerwebapp");
    return aggregated;
  }

  // Neither bulk provider may turn an unverified empty tree into a cacheable
  // success. Throw so last-known-good data can be used during a provider outage.
  if (root === null && (aggregated !== null || secondary !== null)) {
    report("empty-unverified", "none");
    throw new PostUnavailableError("An empty comment tree could not be verified");
  }

  // The official API remains the complete-tree fallback when bulk APIs miss.
  if (root === null) {
    const providerFailed =
      aggregatedResult.status === "rejected" ||
      rootResult.status === "rejected" ||
      secondaryResult.status === "rejected";
    if (providerFailed) {
      const cause =
        aggregatedResult.status === "rejected"
          ? aggregatedResult.reason
          : rootResult.status === "rejected"
            ? rootResult.reason
            : secondaryResult.status === "rejected"
              ? secondaryResult.reason
              : undefined;

      report("all-unavailable", "none");
      throw new PostUnavailableError("Every post provider is unavailable", {
        cause,
      });
    }

    report("all-unavailable", "none");
    return null;
  }

  if (loaders.canLoadOfficial?.(root) === false) {
    report("budget-exhausted", "none");
    throw new PostUnavailableError("The official comment tree exceeds the request budget");
  }

  try {
    const official = await loaders.getOfficialPost(root);
    if (official === null) throw new Error("Official post is unavailable");

    report("official-fallback", "official");
    return official;
  } catch (error) {
    report("official-incomplete", "none");
    throw new PostUnavailableError("Every complete post provider failed", {
      cause: toError(error),
    });
  }
}
