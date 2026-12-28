import { WorkerEntrypoint } from "cloudflare:workers";
import app from "vinext/server/app-router-entry";
import { EDGE_CACHE_HEADER, NO_STORE } from "~/lib/cache";
import { renderPage } from "~/lib/page-response";
import { redirectHttp, redirectLegacy } from "~/lib/redirect";
import { REFRESH_HEADER, refreshPages } from "~/lib/refresh";
import { secureResponse } from "~/lib/response";
import { canonicalRoute, isCacheablePath } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { notFound, redirect, serverError } from "~/routes/respond";

const ALLOWED_METHODS = "GET, HEAD";

async function handle(
  request: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { headers: { allow: ALLOWED_METHODS }, status: 405 });
  }
  // Empty interior segments used to miss. vinext would redirect to a different path.
  if (/\/\/[^/]/u.test(url.pathname)) return notFound();
  // Malformed escapes are missing pages on Super HN. vinext would return a plain 400.
  try {
    decodeURI(url.pathname);
  } catch {
    return notFound();
  }

  const canonical = request.headers.get("rsc") === "1" ? null : canonicalRoute(url);
  if (canonical !== null) return redirect(canonical, 308);

  const start = performance.now();
  const response = await renderPage(request, () => app.fetch(request, env, ctx));
  if (response.status === 500) return serverError();
  if (!isCacheablePath(url.pathname)) return response;

  const durationMs = Math.round((performance.now() - start) * 10) / 10;
  const cfPlacement = request.headers.get("cf-placement");
  console.info(
    JSON.stringify({
      ...(cfPlacement === null ? {} : { cfPlacement }),
      durationMs,
      event: "hn.render",
      path: url.pathname,
      status: response.status,
    }),
  );
  response.headers.set("x-hn-rendered-at", new Date().toISOString());
  addServerTiming(response.headers, "render", durationMs);

  return response;
}

/** Apply the response policy shared by every route: security headers, and no caching of failures. */
function finish(response: Response, isHttps: boolean) {
  const secured = secureResponse(response, isHttps);
  if (!response.ok) secured.headers.set("cache-control", NO_STORE);
  // With the Worker cache enabled, Cloudflare caches GET responses that declare no intent.
  if (!response.ok || !secured.headers.has(EDGE_CACHE_HEADER)) {
    secured.headers.set(EDGE_CACHE_HEADER, NO_STORE);
  }

  return secured;
}

export class Renderer extends WorkerEntrypoint<Env> {
  override fetch(request: Request) {
    return render(request, this.env, this.ctx);
  }
}

async function render(request: Request, env: Env, ctx: ExecutionContext) {
  const url = new URL(request.url);
  let response: Response;
  try {
    response = await handle(request, url, env, ctx);
  } catch (error) {
    console.error("Unhandled error while rendering", url.pathname, error);
    response = serverError();
  }

  return finish(response, url.protocol === "https:");
}

export default {
  async scheduled(_controller, _env, ctx) {
    await refreshPages((request) => ctx.exports.Renderer.fetch(request));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Workers Caching shares keys across hosts. Redirect before entering the cache.
    const hostRedirect = redirectLegacy(url) ?? redirectHttp(url);
    if (hostRedirect) return finish(hostRedirect, url.protocol === "https:");
    // Share Top's cache entry and skip a network round trip on the home page.
    const home = url.pathname === "/";
    const target =
      home || request.headers.has(REFRESH_HEADER)
        ? new Request(home ? new URL("/top", url) : url, request)
        : request;
    if (target !== request) target.headers.delete(REFRESH_HEADER);
    const start = performance.now();
    // Flight payloads vary by router state. Never look them up in the shared HTML cache.
    const response =
      target.headers.get("rsc") === "1"
        ? await render(target, env, ctx)
        : await ctx.exports.Renderer.fetch(target);
    // Provider/render describe cache fill. Measure the current lookup outside the cache.
    const result = new Response(response.body, response);
    addServerTiming(result.headers, "delivery", performance.now() - start);
    return result;
  },
} satisfies ExportedHandler<Env>;
