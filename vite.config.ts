import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";

export default defineConfig({
  plugins: [voidPlugin()],
  fmt: { ignorePatterns: ["void.lock.json"] },
  resolve: { tsconfigPaths: true },
  build: {
    // Icons and externally cached scripts must keep real URLs.
    assetsInlineLimit: 0,
    minify: "oxc",
    cssMinify: "lightningcss",
    rolldownOptions: {
      devtools: process.env.SHN_BUILD_REPORT === "1" ? { mode: "report" } : undefined,
    },
  },
  lint: {
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: ["**/.void/**", "**/.cloudflare/**"],
  },
});
