import regular from "~/assets/fonts/serif-latin-400.woff2?url";
import medium from "~/assets/fonts/serif-latin-500.woff2?url";
import semibold from "~/assets/fonts/serif-latin-600.woff2?url";
import bold from "~/assets/fonts/serif-latin-700.woff2?url";
import { html } from "~/lib/template";

// The header and stories use all four weights. Load other scripts and code faces on demand.
export const fontLinks = [regular, medium, semibold, bold].map(
  (href) => html`<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin />`,
);
