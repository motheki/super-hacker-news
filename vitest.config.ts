import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

const output = ".cloudflare/output/v1/workers/default";

export default defineConfig({
  // SELF runs the compiled Worker so the RSC and SSR virtual modules are resolved.
  plugins: [
    cloudflareTest({
      config: true,
      main: output + "/bundle/index.js",
      miniflare: {
        assets: {
          directory: output + "/assets",
          binding: "ASSETS",
          assetConfig: { html_handling: "none" },
        },
      },
    }),
  ],
  resolve: { tsconfigPaths: true },
  test: {
    deps: {
      optimizer: {
        ssr: { enabled: true, include: ["sanitize-html"] },
      },
    },
  },
});
