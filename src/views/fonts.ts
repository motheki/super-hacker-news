import { Geist, Geist_Mono } from "next/font/google";

const geist = Geist({
  subsets: ["latin"],
  fallback: ["system-ui", "sans-serif"],
  variable: "--font-sans",
});

const geistMono = Geist_Mono({
  weight: "400",
  // The adjusted fallback uses proportional Arial, which breaks code alignment.
  adjustFontFallback: false,
  fallback: ["monospace"],
  variable: "--font-code",
  preload: false,
});

export const fontClasses = `${geist.variable} ${geistMono.variable}`;
