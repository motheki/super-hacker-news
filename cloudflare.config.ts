import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ isPreview }) => ({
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
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/fonts/*",
        "!/apple-touch-icon.png",
        "!/*.ico",
      ],
    },
    env: { ASSETS: bindings.assets(), FRONT_PAGE: bindings.kv() },
    triggers: isPreview ? undefined : [triggers.scheduled({ schedule: "* * * * *" })],
    workersDev: true,
    cache: {
      enabled: true,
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
