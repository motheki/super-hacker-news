import { WorkerEntrypoint } from "cloudflare:workers";
import app from "vinext/server/app-router-entry";
import { EDGE_CACHE_HEADER, NO_STORE } from "~/lib/cache";
import { redirectHttp, redirectLegacy } from "~/lib/redirect";
import { secureResponse } from "~/lib/response";
import { canonicalRoute, isCacheablePath } from "~/lib/route";
import { LEGACY_SITE_HOST, SITE_URL } from "~/lib/site";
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

  const fallback = /^\/render\/(post|user)\/[^/]+\/*$/u.test(url.pathname);
  if (fallback) {
    url.pathname = url.pathname.slice("/render".length);
    request = new Request(url, request);
  }

  const canonical = canonicalRoute(url);
  if (canonical !== null) return redirect(fallback ? "/render" + canonical : canonical, 308);

  const start = performance.now();
  const response = await app.fetch(request, env, ctx);
  const location = response.headers.get("location");
  if (fallback && response.status === 302 && location?.startsWith("/post/"))
    return redirect("/render" + location, 302);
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
  override async fetch(request: Request) {
    const url = new URL(request.url);
    let response: Response;
    try {
      response = await handle(request, url, this.env, this.ctx);
    } catch (error) {
      console.error("Unhandled error while rendering", url.pathname, error);
      response = serverError();
    }

    return finish(response, url.protocol === "https:");
  }
}

export default {
  fetch(request, _env, ctx) {
    const url = new URL(request.url);
    // Recover the path before a cross-origin redirect strips the referrer.
    if (url.pathname === "/render" && (request.method === "GET" || request.method === "HEAD")) {
      const source = URL.parse(request.headers.get("referer") ?? "");
      const origin = url.hostname === LEGACY_SITE_HOST ? SITE_URL : "";
      const response =
        source?.origin === url.origin && /^\/(post|user)\/[^/]+$/u.test(source.pathname)
          ? redirect(origin + "/render" + source.pathname, 302)
          : notFound();
      return finish(response, url.protocol === "https:");
    }
    const hostRedirect = redirectLegacy(url) ?? redirectHttp(url);
    if (hostRedirect) return finish(hostRedirect, url.protocol === "https:");
    return ctx.exports.Renderer.fetch(request);
  },
} satisfies ExportedHandler<Env>;
