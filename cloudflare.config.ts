import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: "super-hn",
    compatibilityDate: "2026-12-07",
    compatibilityFlags: ["global_fetch_strictly_public"],
    entrypoint,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      // Serve public files directly so they retain the cache policy from public/_headers.
      runWorkerFirst: [
        "/*",
        // The generated document exists only in built applications.
        ...(mode === "development" ? [] : ["!/post/*", "!/user/*"]),
        "!/reader-assets.json",
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/fonts/*",
        "!/apple-touch-icon.png",
        "!/*.ico",
      ],
    },
    env: { ASSETS: bindings.assets() },
    workersDev: true,
    // Worker-wide caching also bills requests served entirely by static assets.
    cache: { enabled: false },
    exports: {
      Renderer: exports.worker({ cache: { enabled: true } }),
    },
    observability: {
      enabled: true,
      headSamplingRate: 0.1,
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
      },
    },
    domains: ["superhn.org"],
  },
}));
