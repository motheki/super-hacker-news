import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [cloudflareTest({ config: true })],
  resolve: { tsconfigPaths: true },
  test: {
    deps: {
      optimizer: {
        ssr: { enabled: true, include: ["prismjs", "sanitize-html"] },
      },
    },
  },
});
