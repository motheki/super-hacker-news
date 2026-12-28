import { createFontLoader } from "vinext/shims/font-google";

// Keep Google stylesheet links for Cloudflare Fonts to rewrite. Static next/font/google
// imports would make Vinext download and self-host the files at build time.
const geist = createFontLoader("Geist")({
  weight: "400..700",
  fallback: ["system-ui", "sans-serif"],
  variable: "--font-sans",
});

const geistMono = createFontLoader("Geist Mono")({
  weight: "400",
  fallback: ["monospace"],
  variable: "--font-code",
  preload: false,
});

export const fontClasses = `${geist.variable} ${geistMono.variable}`;
