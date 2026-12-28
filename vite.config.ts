import { cloudflare } from "@cloudflare/vite-plugin";
import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";
import vinext from "vinext";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [],
  },
  plugins: [
    vinext({
      cache: { data: kvDataAdapter({ ttlSeconds: 3600, entryCacheTtlSeconds: 30 }) },
      nextConfig: { cacheComponents: true, skipTrailingSlashRedirect: true },
    }),
    cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } }),
  ],
  resolve: { tsconfigPaths: true },
  build: {
    // Safari ignores icons with data: URLs, so icons in HTML and the manifest need real URLs.
    assetsInlineLimit: 0,
  },
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
});
