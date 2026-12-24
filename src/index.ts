import { env } from "cloudflare:workers";

type TelegramUpdate = {
	message?: {
		chat: { id: number };
		text?: string;
	};
};

async function sendMessage(chatId: number, text: string): Promise<void> {
	const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chat_id: chatId, text }),
	});

	if (!response.ok) {
		console.error("Telegram error:", await response.text());
	}
}

export default {
	async fetch(request): Promise<Response> {
		if (request.method !== "POST") {
			return new Response("Use It First is running!");
		}

		const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
		if (secret !== env.WEBHOOK_SECRET) {
			return new Response("Not allowed", { status: 401 });
		}

		const update = await request.json<TelegramUpdate>();
		const message = update.message;

		if (message?.text === "/start") {
			await sendMessage(message.chat.id, "Hi! I'm Use It First, your grocery helper.");
		} else if (message?.text) {
			await sendMessage(message.chat.id, `You said: ${message.text}`);
		}

		return new Response("OK");
	},
} satisfies ExportedHandler;