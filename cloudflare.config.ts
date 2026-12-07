import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "super-hn",
    compatibilityDate: "2026-09-03",
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    entrypoint,
    workersDev: true,
    // Edge-cache responses by their Cloudflare-CDN-Cache-Control header; see src/lib/cache.ts.
    cache: {
      enabled: true,
    },
    observability: {
      enabled: true,
      headSamplingRate: 1,
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
      },
    },
    domains: ["superhn.org"],
  },
});
