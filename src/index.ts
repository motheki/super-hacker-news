import type { ExecutionContext, ExportedHandler, KVNamespace } from "void/cloudflare";
import { WorkerEntrypoint } from "cloudflare:workers";
import { repliesRoute } from "~/routes/replies";
import { manifestRoute, robotsRoute, sitemapRoute } from "~/routes/meta";
import { suggestRoute } from "~/routes/suggest";
import { feedRoute } from "~/routes/feed";
import { postRoute } from "~/routes/post";
import { userRoute } from "~/routes/user";
import { searchRoute } from "~/routes/search";
import { EDGE_CACHE_HEADER, NO_STORE } from "~/lib/cache";
import { refreshFrontPage } from "~/lib/front-page";
import { redirectHost } from "~/lib/redirect";
import { deliverDocument, secureResponse } from "~/lib/response";
import { canonicalRoute, isCacheablePath, isTopicName } from "~/lib/route";
import { addServerTiming } from "~/lib/timing";
import { notFound, redirect, serverError, unavailable } from "~/routes/respond";

// Void omits production KV from the generated bindings for isolated previews.
type Env = VoidGeneratedEnvBindings & { SITEMAP?: KVNamespace };

const METADATA_PATHS = new Set(["/robots.txt", "/sitemap.xml", "/manifest.webmanifest"]);
const ALLOWED_METHODS = "GET, HEAD";

function checkRequest(request: Request, url: URL) {
  const hostRedirect = redirectHost(url);
  if (hostRedirect) return hostRedirect;
  if (request.method === "POST" && /^\/post\/[1-9]\d*\/replies$/u.test(url.pathname)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { headers: { allow: ALLOWED_METHODS }, status: 405 });
  }
  if (/\/\/[^/]/u.test(url.pathname)) return notFound();
  // Malformed escapes and empty interior segments are missing pages.
  try {
    decodeURI(url.pathname);
  } catch {
    return notFound();
  }

  const canonical = canonicalRoute(url);
  return canonical === null ? null : redirect(canonical, 308);
}

function readerRoute(request: Request, url: URL, env: Env, ctx: ExecutionContext) {
  if (request.method === "POST") {
    // checkRequest accepts POST only on /post/:postId/replies.
    return repliesRoute(request, url.pathname.split("/")[2] ?? "");
  }
  if (url.pathname === "/robots.txt") return robotsRoute();
  if (url.pathname === "/manifest.webmanifest") return manifestRoute();
  if (url.pathname === "/sitemap.xml") return sitemapRoute(env.SITEMAP, ctx);
  if (url.pathname === "/search/suggest") return suggestRoute(url);
  const [, section, id, extra] = url.pathname.split("/");
  if (extra !== undefined || !section) return notFound();
  if (section === "post" && id) return postRoute(id);
  if (section === "user" && id) {
    const name = decodeURIComponent(id);
    return name.includes("/") ? notFound() : userRoute(name);
  }
  if (section === "search" && !id) return searchRoute(url);
  if (isTopicName(section)) return feedRoute(section, id, env.SITEMAP);
  return notFound();
}

async function handle(
  request: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const start = performance.now();
  const response = await readerRoute(request, url, env, ctx);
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
function finish(response: Response, isHttps: boolean, cacheable = false) {
  const secured = secureResponse(response, isHttps);
  // Workers Cache can store responses by default. Only cache explicit successes.
  if (!cacheable || response.status !== 200 || !secured.headers.has(EDGE_CACHE_HEADER)) {
    secured.headers.set("cache-control", NO_STORE);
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

  return finish(
    response,
    url.protocol === "https:",
    request.method === "GET" || request.method === "HEAD",
  );
}

export default {
  async scheduled(_event, env, ctx) {
    if (env.SITEMAP) {
      await refreshFrontPage(env.SITEMAP, (url) => ctx.exports.Renderer.fetch(url));
    }
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/__void/ready") {
      return finish(
        Response.json({ ready: true, versionId: env.VERSION.id }),
        url.protocol === "https:",
      );
    }
    // Workers Caching shares keys across hosts. Redirect before entering the cache.
    const early = checkRequest(request, url);
    if (early) return finish(early, url.protocol === "https:");
    // Share Top's cache entry and skip a network round trip on the home page.
    const target = url.pathname === "/" ? new Request(new URL("/top", url), request) : request;
    const start = performance.now();
    // CPU termination bypasses the renderer's own try/catch. The outer
    // entrypoint still has its own budget to return an uncached retry page.
    const fetchPage = () => ctx.exports.Renderer.fetch(target);
    const response =
      request.method === "GET" &&
      url.pathname !== "/search/suggest" &&
      !METADATA_PATHS.has(url.pathname)
        ? await deliverDocument(fetchPage, () => finish(unavailable(), url.protocol === "https:"))
        : await fetchPage();
    // Provider/render describe cache fill. Measure the current lookup outside the cache.
    const result = new Response(response.body, response);
    addServerTiming(result.headers, "delivery", performance.now() - start);
    return result;
  },
} satisfies ExportedHandler<Env>;
