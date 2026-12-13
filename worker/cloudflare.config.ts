import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "geoqiao-me-www",
		compatibilityDate: "2026-10-01",
		entrypoint: "./www-redirect.ts",
		workersDev: false,
		previewUrls: false,
		domains: [
			"www.geoqiao.me",
		],
	},
});
