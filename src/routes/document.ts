import { remainingCache, setCacheHeaders, type CachePolicy } from "~/lib/cache";
import { DataMissingError } from "~/lib/data";
import { addServerTiming } from "~/lib/timing";
import { notFound, unavailable } from "./respond";

// Build HTML once. Sending the same rows through Flight as well can exhaust
// the free Worker's CPU allowance before the first byte reaches the browser.
export async function documentResponse<T>(
  load: () => Promise<{ value: T; policy: CachePolicy; fetchedAt: number }>,
  render: (value: T) => string | Response,
) {
  const start = performance.now();
  const data = await load().catch((error: unknown) =>
    error instanceof DataMissingError ? notFound() : unavailable(),
  );
  if (data instanceof Response) return data;
  const headers = new Headers({ "content-type": "text/html; charset=utf-8" });
  addServerTiming(headers, "provider", performance.now() - start);
  const body = render(data.value);
  if (body instanceof Response) return body;
  setCacheHeaders(headers, remainingCache(data), data.policy.browserMaxAge ?? 30);
  return new Response(body, { headers });
}
