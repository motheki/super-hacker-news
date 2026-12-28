import { LEGACY_SITE_HOST, SITE_URL } from "./site";

const SITE_HOST = new URL(SITE_URL).hostname;

export function redirectHost(url: URL) {
  if (
    url.hostname !== LEGACY_SITE_HOST &&
    !(url.protocol === "http:" && url.hostname === SITE_HOST)
  ) {
    return null;
  }

  const target = new URL(SITE_URL);
  target.pathname = url.pathname;
  target.search = url.search;
  return Response.redirect(target.href, 308);
}
