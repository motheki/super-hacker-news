export function addServerTiming(headers: Headers, name: string, durationMs: number) {
  const duration = Math.round(durationMs * 10) / 10;
  const metric = `${name};dur=${duration}`;
  const previous = headers.get("server-timing");

  headers.set("server-timing", previous === null ? metric : `${previous}, ${metric}`);
}

export async function within<T>(request: Promise<T>, ms: number) {
  const deadline = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => deadline.resolve(undefined), Math.max(0, ms));
  try {
    return await Promise.race([request, deadline.promise]);
  } finally {
    clearTimeout(timer);
  }
}
