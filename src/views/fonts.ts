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
