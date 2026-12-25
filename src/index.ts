import files from "virtual:browser-files";
import app from "vinext/server/app-router-entry";
import { browserFile } from "~/lib/browser-file";
import { redirectHttp, redirectLegacy } from "~/lib/redirect";
import { secureResponse } from "~/lib/response";
import { canonicalRoute, isPagePath } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { notFound, redirect, serverError } from "~/routes/respond";

const ALLOWED_METHODS = "GET, HEAD";

async function handle(
  request: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const legacyRedirect = redirectLegacy(url);
  if (legacyRedirect !== null) return legacyRedirect;
  const httpRedirect = redirectHttp(url);
  if (httpRedirect !== null) return httpRedirect;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { headers: { allow: ALLOWED_METHODS }, status: 405 });
  }
  const asset = files?.[url.pathname];
  if (asset) return browserFile(url.pathname, asset, request.method);
  const api = url.pathname.startsWith("/api/");
  const path = api ? url.pathname.slice(4) : url.pathname;
  // Empty interior segments used to miss. vinext would redirect to a different path.
  if (api && /\/\/[^/]/u.test(url.pathname)) return notFound();
  // Malformed escapes are missing pages on Super HN. vinext would return a plain 400.
  try {
    if (api) decodeURI(url.pathname);
  } catch {
    return notFound();
  }

  const route = new URL(url);
  route.pathname = path;
  const canonical = canonicalRoute(route);
  if (canonical !== null) return redirect(api ? "/api" + canonical : canonical, 308);

  if (!api && !["/", "/manifest.webmanifest", "/sitemap.xml", "/robots.txt"].includes(path)) {
    const status = isPagePath(path) ? 200 : 404;
    const shell = files?.["/index.html"];
    if (shell) return browserFile("/index.html", shell, request.method, status);
    // Only the local dev server needs Vite to transform the document on request.
    if (!env.ASSETS) return serverError();
    const local = await env.ASSETS.fetch(new URL("/index.html", url));
    if (!local.ok) return serverError();
    return new Response(request.method === "HEAD" ? null : local.body, {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  }

  const start = performance.now();
  const response = await app.fetch(request, env, ctx);
  if (response.status === 500) return serverError();
  if (!api) return response;

  const durationMs = Math.round((performance.now() - start) * 10) / 10;
  const cfPlacement = request.headers.get("cf-placement");
  console.info(
    JSON.stringify({
      ...(cfPlacement === null ? {} : { cfPlacement }),
      durationMs,
      event: "hn.api",
      path: url.pathname,
      status: response.status,
    }),
  );
  addServerTiming(response.headers, "api", durationMs);

  return response;
}

/** Apply the response policy shared by every route: security headers, and no caching of failures. */
function finish(response: Response, isHttps: boolean) {
  const secured = secureResponse(response, isHttps);
  if (!response.ok) secured.headers.set("cache-control", "no-store");
  secured.headers.set("cloudflare-cdn-cache-control", "no-store");
  return secured;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let response: Response;
    try {
      response = await handle(request, url, env, ctx);
    } catch (error) {
      console.error("Unhandled request error", url.pathname, error);
      response = serverError();
    }

    return finish(response, url.protocol === "https:");
  },
} satisfies ExportedHandler<Env>;
