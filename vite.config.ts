import { staticReader } from "./reader-build";
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { type Plugin, minify } from "vite";
import { defineConfig } from "vite-plus";

/**
 * The browser scripts in src/client are imported with `?url`, which emits each file as written.
 * Minify them on the way out; their content-hashed names still change with the source.
 */
const minifyClientScripts = (): Plugin => ({
  name: "minify-client-scripts",
  apply: "build",
  async generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== "asset" || !file.fileName.endsWith(".js")) continue;
      const source = typeof file.source === "string" ? file.source : file.source.toString();
      const { code } = await minify(file.fileName, source, { module: true });
      file.source = code;
    }
  },
});

export default defineConfig({
  fmt: {
    ignorePatterns: [],
  },
  plugins: [
    vinext({ nextConfig: { skipTrailingSlashRedirect: true } }),
    cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } }),
    minifyClientScripts(),
    staticReader(),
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
