import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "super-hn",
		compatibilityDate: "2026-09-03",
		compatibilityFlags: [
			"nodejs_compat",
			"global_fetch_strictly_public",
		],
		entrypoint: "@astrojs/cloudflare/entrypoints/server",
		workersDev: true,
		observability: {
			enabled: true,
			headSamplingRate: 1,
			traces: {
				enabled: true,
				headSamplingRate: 0.01,
			},
		},
		assets: {
			notFoundHandling: "404-page",
		},
		domains: [
			"superhn.org",
		],
		env: {
			ASSETS: bindings.assets(),
		},
	},
});
