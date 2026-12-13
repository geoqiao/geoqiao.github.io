import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "geoqiao-me",
		compatibilityDate: "2026-10-01",
		workersDev: false,
		previewUrls: false,
		assets: {
			htmlHandling: "auto-trailing-slash",
			notFoundHandling: "404-page",
		},
		domains: [
			"geoqiao.me",
		],
	},
});
