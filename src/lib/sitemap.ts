import type { ExecutionContext, KVNamespace } from "void/cloudflare";
import { SITEMAP_CACHE } from "./cache";
import { RequestBudget } from "./hacker-news/budget";
import { parseNumberArray } from "./hacker-news/codec";
import { getOfficialBestStoryIds } from "./hacker-news/official";

const KEY = "best-stories:v1";
const TTL = SITEMAP_CACHE.maxAge;
type Context = Pick<ExecutionContext, "waitUntil">;

async function load(kv: KVNamespace | undefined, ctx: Context) {
  const ids = await getOfficialBestStoryIds(new RequestBudget());
  if (!ids?.length) throw new Error("Missing best stories");
  const fetchedAt = Date.now();
  if (kv) {
    ctx.waitUntil(
      kv
        .put(KEY, JSON.stringify({ ids, fetchedAt }), { expirationTtl: TTL })
        .catch((error: unknown) => console.warn("Sitemap cache write failed", error)),
    );
  }
  return { value: ids, policy: SITEMAP_CACHE, fetchedAt };
}

export async function getBestStoryIds(kv: KVNamespace | undefined, ctx: Context) {
  // Preview deployments omit KV. A failed read should also fall back to Firebase.
  const cached = await kv?.get<{ ids: unknown; fetchedAt: number }>(KEY, "json").catch(() => null);
  if (cached) {
    const ids = parseNumberArray(cached.ids);
    const age = (Date.now() - cached.fetchedAt) / 1000;
    if (ids?.length && age >= 0 && age < TTL) {
      // Refresh after 48 minutes without delaying this response or extending its lifetime.
      if (age >= TTL * 0.8) {
        ctx.waitUntil(
          load(kv, ctx).catch((error: unknown) => console.warn("Sitemap refresh failed", error)),
        );
      }
      return { value: ids, policy: SITEMAP_CACHE, fetchedAt: cached.fetchedAt };
    }
  }
  return load(kv, ctx);
}
