import { EDGE_CACHE_HEADER, NO_STORE, cacheHtml } from "~/lib/cache";
import { redirectHttp, redirectLegacy } from "~/lib/redirect";
import { secureResponse } from "~/lib/response";
import { canonicalRoute, isCacheablePath } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { redirect, serverError } from "~/routes/respond";
import { route } from "~/router";

const ALLOWED_METHODS = "GET, HEAD";

async function handle(request: Request, url: URL): Promise<Response> {
  const legacyRedirect = redirectLegacy(url);
  if (legacyRedirect !== null) return legacyRedirect;
  const httpRedirect = redirectHttp(url);
  if (httpRedirect !== null) return httpRedirect;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { headers: { allow: ALLOWED_METHODS }, status: 405 });
  }
  if (!isCacheablePath(url.pathname)) return route(url);

  const canonical = canonicalRoute(url);
  if (canonical !== null) return redirect(canonical, 308);

  const start = performance.now();
  const response = await route(url);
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
  addServerTiming(response.headers, "render", durationMs);

  return cacheHtml(response);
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

export default {
  async fetch(request) {
    const url = new URL(request.url);
    let response: Response;
    try {
      response = await handle(request, url);
    } catch (error) {
      console.error("Unhandled error while rendering", url.pathname, error);
      response = serverError();
    }

    return finish(response, url.protocol === "https:");
  },
} satisfies ExportedHandler<Env>;
