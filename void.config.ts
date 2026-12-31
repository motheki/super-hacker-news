import { defineConfig } from "void/config";

const preview = process.env.CLOUDFLARE_PREVIEW_BUILD === "true";

export default defineConfig({
  // Keep the reader's own routes separate from Void's file-based routing.
  sourceDir: "server",
  inference: { build: "vp build" },
  cloudflare: {
    name: "super-hn",
    main: "src/index.ts",
    compatibility_date: "2026-12-07",
    compatibility_flags: ["global_fetch_strictly_public", "nodejs_als"],
    version_metadata: { binding: "VERSION" },
    // Preview builds have neither production KV nor a refresh schedule.
    kv_namespaces: preview ? [] : [{ binding: "SITEMAP", id: "3e0d0277719347ceaee3f6d5d73f5b0c" }],
    assets: {
      directory: "public",
      binding: "ASSETS",
      html_handling: "none",
      not_found_handling: "none",
      run_worker_first: false,
    },
    workers_dev: true,
    preview_urls: true,
    routes: preview ? [] : [{ pattern: "superhn.org", custom_domain: true }],
    ...(!preview && { triggers: { crons: ["*/2 * * * *"] } }),
    exports: { Renderer: { type: "worker", cache: { enabled: true } } },
    observability: {
      enabled: true,
      head_sampling_rate: 0.1,
      traces: { enabled: true, head_sampling_rate: 0.01 },
    },
  },
});
