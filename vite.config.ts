import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [cloudflare()],
  resolve: { tsconfigPaths: true },
  build: {
    // Icons are referenced by URL from HTML and the web manifest; never inline them.
    assetsInlineLimit: 0,
  },
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
});
