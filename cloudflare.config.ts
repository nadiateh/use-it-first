import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "use-it-first",
		compatibilityDate: "2026-12-17",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		env: {
			TELEGRAM_BOT_TOKEN: bindings.secret(),
			WEBHOOK_SECRET: bindings.secret(),
		},
	},
});