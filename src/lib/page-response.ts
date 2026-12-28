import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { type CachePolicy, EDGE_CACHE_HEADER, HTML_CACHE_CONTROL, edgeCacheControl } from "./cache";
import { DataUnavailableError } from "./data";
import { REFRESH_HEADER } from "./refresh";
import { addServerTiming } from "./timing";

// Server Components return nodes. Keep their HTTP policy local to this render,
// including when a scheduled refresh overlaps a reader's request. Resolve page
// data before the shell streams so status and cache lifetime are known in time.
interface PageResponse {
  readonly scheduled: boolean;
  duration?: number;
  cache?: CachePolicy;
  status?: 503;
}

const current = new AsyncLocalStorage<PageResponse>();

function pageResponse() {
  const state = current.getStore();
  if (!state) throw new Error("Missing page request");
  return state;
}

export async function renderPage(request: Request, render: () => Promise<Response>) {
  const state: PageResponse = {
    scheduled: request.headers.has(REFRESH_HEADER),
  };
  const response = await current.run(state, render);
  // Route handlers own their responses. Flight can start before page data resolves.
  if (request.headers.get("rsc") === "1" || state.duration === undefined) return response;

  // Preserve the site's 302 comment permalinks when Vinext handles redirect().
  const status = response.status === 307 ? 302 : (state.status ?? response.status);
  const headers = new Headers(response.headers);
  addServerTiming(headers, "provider", state.duration);
  if (status === 503) headers.set("retry-after", "60");
  if (status === 200 && state.cache) {
    headers.set(EDGE_CACHE_HEADER, edgeCacheControl(state.cache));
    headers.set("cache-control", HTML_CACHE_CONTROL);
  }
  return new Response(response.body, { headers, status });
}

export function cachePage(cache: CachePolicy) {
  pageResponse().cache = cache;
}

export function markUnavailable() {
  pageResponse().status = 503;
}

export async function loadPageData<T>(load: (scheduled: boolean) => Promise<T>) {
  const state = pageResponse();
  const start = performance.now();
  try {
    return await load(state.scheduled);
  } catch (error) {
    if (error instanceof DataUnavailableError) return undefined;
    throw error;
  } finally {
    state.duration = performance.now() - start;
  }
}
