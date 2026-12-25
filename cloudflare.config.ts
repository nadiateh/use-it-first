import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "use-it-first",
		compatibilityDate: "2026-12-17",
		entrypoint,
		triggers: [triggers.scheduled({ schedule: "0 23 * * *" })],
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		env: {
			DB: bindings.d1({
				name: "use-it-first-db",
				id: "9ec6c01f-b458-4cf6-b8fa-a5672ffd814e",
			}),
			TELEGRAM_BOT_TOKEN: bindings.secret(),
			WEBHOOK_SECRET: bindings.secret(),
			ALLOWED_CHAT_ID: bindings.secret(),
		},
	},
});
