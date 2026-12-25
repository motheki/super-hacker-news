const RETRY_AFTER_SECONDS = 60;

interface ResponseOptions {
  readonly headers?: HeadersInit | undefined;
  readonly status?: number;
}

function respond(body: string | null, contentType: string | null, options: ResponseOptions) {
  const headers = new Headers(options.headers);
  if (contentType !== null) headers.set("content-type", contentType);

  return new Response(body, { headers, status: options.status ?? 200 });
}

export function jsonResponse(data: unknown, options: ResponseOptions = {}) {
  const response = respond(JSON.stringify(data), "application/json; charset=utf-8", options);
  // Set browser caching before vinext supplies its default for route handlers.
  if (response.ok && !response.headers.has("cache-control")) {
    response.headers.set("cache-control", "private, max-age=15");
  }
  return response;
}

export const textResponse = (body: string, contentType: string, options: ResponseOptions = {}) =>
  respond(body, contentType, options);

export const redirect = (location: string, status: 302 | 308) =>
  respond(null, null, { headers: { location }, status });

export const notFound = (headers?: HeadersInit) =>
  jsonResponse({ error: "Not found" }, { headers, status: 404 });

export const serverError = () => jsonResponse({ error: "Server error" }, { status: 500 });

/** An upstream outage with no usable fallback: uncached, and retryable. */
export function unavailable(init?: HeadersInit) {
  const headers = new Headers(init);
  headers.set("cache-control", "no-store");
  headers.set("retry-after", String(RETRY_AFTER_SECONDS));

  return jsonResponse({ error: "Temporarily unavailable" }, { headers, status: 503 });
}
