const types: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  png: "image/png",
  ico: "image/x-icon",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
};

export function browserFile(
  path: string,
  content: string | Uint8Array<ArrayBuffer>,
  method: string,
  status = 200,
) {
  const type = types[path.slice(path.lastIndexOf(".") + 1)] ?? "application/octet-stream";
  const lifetime = path.startsWith("/_next/static/")
    ? "max-age=31536000, immutable"
    : path.startsWith("/fonts/")
      ? "max-age=2592000"
      : path === "/index.html"
        ? "no-cache"
        : "max-age=86400";
  return new Response(method === "HEAD" ? null : content, {
    status,
    headers: { "content-type": type, "cache-control": "private, " + lifetime },
  });
}
