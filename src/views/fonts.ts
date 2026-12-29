import { getSSRFontLinks, getSSRFontPreloads, getSSRFontStyles } from "vinext/shims/font-google";
import { html } from "~/lib/template";
import { IBM_Plex_Serif, IBM_Plex_Mono } from "next/font/google";

const plexSerif = IBM_Plex_Serif({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  fallback: ["Georgia", "serif"],
  variable: "--font-serif",
});

const plexMono = IBM_Plex_Mono({
  weight: "400",
  // The adjusted fallback uses proportional Arial, which breaks code alignment.
  adjustFontFallback: false,
  fallback: ["monospace"],
  variable: "--font-code",
  preload: false,
});

export const fontClasses = `${plexSerif.variable} ${plexMono.variable}`;

export const fontStyles = getSSRFontStyles().join("");
export const fontLinks = [
  ...getSSRFontLinks().map((href) => html`<link rel="stylesheet" href="${href}" />`),
  ...getSSRFontPreloads().map(
    ({ href, type }) =>
      html`<link rel="preload" href="${href}" as="font" type="${type}" crossorigin />`,
  ),
];
