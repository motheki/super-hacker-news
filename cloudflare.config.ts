import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ isPreview }) => ({
  worker: {
    name: "super-hn",
    compatibilityDate: "2026-12-07",
    compatibilityFlags: ["global_fetch_strictly_public", "nodejs_als"],
    entrypoint,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      // Serve public files directly so they retain the cache policy from public/_headers.
      runWorkerFirst: [
        "/*",
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/fonts/OFL.txt",
        "!/apple-touch-icon.png",
        "!/icon-192.png",
        "!/icon-512.png",
        "!/*.ico",
      ],
    },
    env: { ASSETS: bindings.assets() },
    workersDev: true,
    // Workers Previews reject Build Output containing production triggers.
    ...(!isPreview && { triggers: [triggers.scheduled({ schedule: "*/20 * * * *" })] }),
    // Keep host redirects and static assets outside the shared page cache.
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
