import { bindings, defineConfig } from "cf/config";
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
      runWorkerFirst: mode === "development" ? ["/*", "!/fonts/*", "!/*.ico", "!/*.png"] : true,
    },
    env: mode === "development" ? { ASSETS: bindings.assets() } : {},
    workersDev: true,
    cache: { enabled: false },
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
