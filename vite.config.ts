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
