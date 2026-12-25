import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { browserBundle } from "./browser-build";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [],
  },
  plugins: [
    vinext({ nextConfig: { skipTrailingSlashRedirect: true } }),
    cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } }),
    browserBundle(),
  ],
  environments: {
    client: { optimizeDeps: { include: ["sanitize-html", "sanitize-html > postcss"] } },
  },
  resolve: { tsconfigPaths: true },
  build: {
    // The browser build embeds public files in the Worker.
    copyPublicDir: false,
  },
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
});
