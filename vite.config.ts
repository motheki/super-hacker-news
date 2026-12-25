import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";

import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [],
  },
  plugins: [
    vinext({ nextConfig: { skipTrailingSlashRedirect: true } }),
    cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } }),
    {
      name: "browser-entry",
      apply: "build",
      buildStart() {
        if (this.environment.name === "client") {
          this.emitFile({ type: "chunk", id: "index.html" });
        }
      },
    },
  ],
  environments: {
    client: { optimizeDeps: { include: ["sanitize-html", "sanitize-html > postcss"] } },
  },
  resolve: { tsconfigPaths: true },
  build: {
    // Safari ignores icons with data: URLs, so icons in HTML and the manifest need real URLs.
    assetsInlineLimit: 0,
  },
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
});
