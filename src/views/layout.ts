import favicon32Dark from "~/assets/favicon-32-dark.png?url";
import favicon32 from "~/assets/favicon-32.png?url";
import socialImage from "~/assets/super-hn-social.png?url";
import paletteScript from "~/client/palette.js?url";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "~/lib/site";
import { type Markup, type Renderable, html, rawTextElement } from "~/lib/template";
import fontStyles from "~/styles/fonts.css?inline";
import globalStyles from "~/styles/global.css?inline";
import { header } from "~/views/header";
import { palette } from "~/views/palette";

export interface PageOptions {
  /** Defaults to `path`. */
  readonly canonical?: string;
  readonly description?: string;
  /** Extra markup for the end of the document head. */
  readonly head?: Markup;
  readonly noindex?: boolean;
  readonly openGraphType?: "article" | "profile" | "website";
  /** The request path, used for the selected topic and the default canonical URL. */
  readonly path: string;
  readonly structuredData?: unknown;
  readonly title?: string;
}

// Give deliberate hovers a head start on feeds and discussions. Keep profile
// requests tied to a press, especially in long threads with many author links.
// https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API
const SPECULATION_RULES = rawTextElement(
  "script",
  JSON.stringify({
    prefetch: [
      {
        eagerness: "moderate",
        where: { selector_matches: 'a[data-prefetch]:not([href^="/user/"])' },
      },
      {
        eagerness: "conservative",
        where: { selector_matches: 'a[data-prefetch][href^="/user/"]' },
      },
    ],
  }),
  { type: "speculationrules" },
);

// Loaded from its own cached file, since every page uses it. Module scripts never block rendering.
const PALETTE_SCRIPT = rawTextElement("script", "", { src: paletteScript, type: "module" });

const WEBSITE_DATA = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  description: SITE_DESCRIPTION,
  name: SITE_NAME,
  url: SITE_URL,
};

/** Wrap page content in the shared document and return the complete HTML. */
export function layout(options: PageOptions, content: Renderable) {
  const {
    canonical = options.path,
    description = SITE_DESCRIPTION,
    head,
    noindex = false,
    openGraphType = "website",
    path,
    structuredData,
    title,
  } = options;
  const pageTitle = title === undefined ? SITE_NAME : `${title} | ${SITE_NAME}`;
  const canonicalUrl = new URL(canonical, SITE_URL).href;
  const socialImageUrl = new URL(socialImage, SITE_URL).href;
  const jsonLd = JSON.stringify(structuredData ?? WEBSITE_DATA).replaceAll("<", "\\u003c");

  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="color-scheme" content="light dark" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link
          rel="preload"
          href="/fonts/GeistSerif-Regular.woff2"
          as="font"
          type="font/woff2"
          crossorigin
        />
        <meta name="theme-color" content="#fffdf9" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" />
        ${rawTextElement("style", fontStyles + globalStyles)}
        <meta name="description" content="${description}" />
        ${noindex && html`<meta name="robots" content="noindex, follow" />`}
        <meta name="application-name" content="${SITE_NAME}" />
        <meta property="og:type" content="${openGraphType}" />
        <meta property="og:site_name" content="${SITE_NAME}" />
        <meta property="og:title" content="${pageTitle}" />
        <meta property="og:description" content="${description}" />
        <meta property="og:url" content="${canonicalUrl}" />
        <meta property="og:image" content="${socialImageUrl}" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="${pageTitle}" />
        <meta name="twitter:description" content="${description}" />
        <meta name="twitter:image" content="${socialImageUrl}" />
        <link rel="canonical" href="${canonicalUrl}" />
        <link rel="icon" href="/super-hn-monochrome.ico" sizes="any" />
        <link rel="shortcut icon" href="/super-hn-monochrome.ico" />
        <link
          rel="icon"
          href="${favicon32}"
          media="(prefers-color-scheme: light)"
          sizes="32x32"
          type="image/png"
        />
        <link
          rel="icon"
          href="${favicon32Dark}"
          media="(prefers-color-scheme: dark)"
          sizes="32x32"
          type="image/png"
        />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <title>${pageTitle}</title>
        ${rawTextElement("script", jsonLd, { type: "application/ld+json" })} ${SPECULATION_RULES}
        ${PALETTE_SCRIPT} ${head}
      </head>
      <body>
        <a class="skip-link" href="#content">Skip to content</a>
        <div class="site-shell">
          ${header(path)}
          <main id="content">${content}</main>
        </div>
        ${palette()}
      </body>
    </html>`.value;
}
