import {
  type CachePolicy,
  EDGE_CACHE_HEADER,
  HTML_CACHE_CONTROL,
  NO_STORE,
  edgeCacheControl,
} from "~/lib/cache";
import { errorPage, notFoundPage, unavailablePage } from "~/views/message";

const RETRY_AFTER_SECONDS = 60;

interface ResponseOptions {
  /** Let Cloudflare cache the response at the edge. Omit to keep it out of the edge cache. */
  readonly cache?: CachePolicy | undefined;
  readonly headers?: HeadersInit | undefined;
  readonly status?: number;
}

function respond(body: string | null, contentType: string | null, options: ResponseOptions) {
  const headers = new Headers(options.headers);
  if (contentType !== null) headers.set("content-type", contentType);
  if (options.cache !== undefined) headers.set(EDGE_CACHE_HEADER, edgeCacheControl(options.cache));

  return new Response(body, { headers, status: options.status ?? 200 });
}

export function htmlResponse(body: string, options: ResponseOptions = {}) {
  const response = respond(body, "text/html; charset=utf-8", options);
  // Set browser caching before vinext supplies its default for route handlers.
  if (response.ok && !response.headers.has("cache-control")) {
    response.headers.set("cache-control", HTML_CACHE_CONTROL);
    // Cloudflare can send this hint before a repeat document request finishes rendering.
    response.headers.set(
      "link",
      '</fonts/GeistSerif-Regular.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin',
    );
  }
  return response;
}

export const textResponse = (body: string, contentType: string, options: ResponseOptions = {}) =>
  respond(body, contentType, options);

export const redirect = (location: string, status: 302 | 308) =>
  respond(null, null, { headers: { location }, status });

export const notFound = (headers?: HeadersInit) =>
  htmlResponse(notFoundPage(), { headers, status: 404 });

export const serverError = () => htmlResponse(errorPage(), { status: 500 });

/** An upstream outage with no usable fallback: uncached, and retryable. */
export function unavailable(init?: HeadersInit) {
  const headers = new Headers(init);
  headers.set("cache-control", NO_STORE);
  headers.set("retry-after", String(RETRY_AFTER_SECONDS));

  return htmlResponse(unavailablePage(), { headers, status: 503 });
}
