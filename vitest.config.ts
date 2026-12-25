import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // SELF runs the compiled Worker so the RSC and SSR virtual modules are resolved.
  plugins: [
    cloudflareTest({ config: true, main: ".cloudflare/output/v1/workers/default/bundle/index.js" }),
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
