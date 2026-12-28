import { type CachePolicy, setCacheHeaders } from "~/lib/cache";
import { errorPage, notFoundPage, unavailablePage } from "~/views/message";

const HTML = "text/html; charset=utf-8";

export function cachedResponse(
  body: string,
  contentType: string,
  cache: CachePolicy,
  headers = new Headers(),
) {
  headers.set("content-type", contentType);
  setCacheHeaders(headers, cache);
  return new Response(body, { headers });
}

export const redirect = (location: string, status: 302 | 308) =>
  new Response(null, { headers: { location }, status });

export const notFound = () =>
  new Response(notFoundPage(), { headers: { "content-type": HTML }, status: 404 });

export const serverError = () =>
  new Response(errorPage(), { headers: { "content-type": HTML }, status: 500 });

export const unavailable = () =>
  new Response(unavailablePage(), {
    headers: { "content-type": HTML, "retry-after": "60" },
    status: 503,
  });
