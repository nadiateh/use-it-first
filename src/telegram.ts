import { env } from "cloudflare:workers";

export type TelegramUpdate = {
	message?: {
		chat: { id: number };
		text?: string;
	};
	callback_query?: {
		id: string;
		data?: string;
		message?: { chat: { id: number }; message_id: number };
	};
};

export type Button = {
	text: string;
	callback_data: string;
	style?: "danger" | "success" | "primary";
};

export function escapeHtml(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function callTelegram(method: string, data: object): Promise<void> {
	const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`;
	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ parse_mode: "HTML", ...data }),
	});

	if (!response.ok) {
		console.error("Telegram error:", await response.text());
	}
}
