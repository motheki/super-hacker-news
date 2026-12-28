import "server-only";
import { notFound } from "next/navigation";
import { AsyncLocalStorage } from "node:async_hooks";
import { type CachePolicy, setCacheHeaders } from "./cache";
import { DataMissingError } from "./data";
import { addServerTiming } from "./timing";

// Resolve page data before streaming so each render can set its own status and lifetime.
interface PageResponse {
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
  const state: PageResponse = {};
  const response = await current.run(state, render);
  // Route handlers own their responses. Flight can start before page data resolves.
  if (request.headers.get("rsc") === "1" || state.duration === undefined) return response;

  // Preserve the site's 302 comment permalinks when Vinext handles redirect().
  const status = response.status === 307 ? 302 : (state.status ?? response.status);
  const headers = new Headers(response.headers);
  addServerTiming(headers, "provider", state.duration);
  if (status === 503) headers.set("retry-after", "60");
  if (status === 200 && state.cache) {
    setCacheHeaders(headers, state.cache, 15);
  }
  return new Response(response.body, { headers, status });
}

export function cachePage(cache: CachePolicy) {
  pageResponse().cache = cache;
}

export function markUnavailable() {
  pageResponse().status = 503;
}

export async function loadPageData<T>(load: () => Promise<T>) {
  const state = pageResponse();
  const start = performance.now();
  try {
    return await load();
  } catch (error) {
    if (error instanceof DataMissingError) notFound();
    return undefined;
  } finally {
    state.duration = performance.now() - start;
  }
}
