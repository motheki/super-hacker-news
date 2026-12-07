import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [cloudflareTest({ config: true })],
  resolve: { tsconfigPaths: true },
  test: {
    deps: {
      optimizer: {
        // CommonJS packages must be bundled to load inside the Workers runtime.
        // https://developers.cloudflare.com/workers/testing/vitest-integration/known-issues/#module-resolution
        ssr: { enabled: true, include: ["prismjs", "sanitize-html"] },
      },
    },
  },
});
