import { env } from "cloudflare:workers";
import { addItems, buildListMessage, parseItems, removeItem } from "./groceries";
import { callTelegram } from "./telegram";
import type { TelegramUpdate } from "./telegram";

const HELP = `Hi! I'm Use It First, your grocery helper.

need rice, shampoo, eggs - add items
/list - show your grocery list`;

async function handleMessage(chatId: number, text: string): Promise<void> {
	if (/^need\b/i.test(text)) {
		const items = parseItems(text);
		if (items.length > 0) {
			await addItems(items);
		}
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildListMessage()) });
	} else if (text === "/list") {
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildListMessage()) });
	} else {
		await callTelegram("sendMessage", { chat_id: chatId, text: HELP });
	}
}

async function handleButton(button: NonNullable<TelegramUpdate["callback_query"]>): Promise<void> {
	if (button.message && button.data?.startsWith("remove:")) {
		await removeItem(Number(button.data.replace("remove:", "")));
		await callTelegram("editMessageText", {
			chat_id: button.message.chat.id,
			message_id: button.message.message_id,
			...(await buildListMessage()),
		});
	}
	await callTelegram("answerCallbackQuery", { callback_query_id: button.id });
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
		const button = update.callback_query;
		const chatId = message?.chat.id ?? button?.message?.chat.id;

		if (String(chatId) !== env.ALLOWED_CHAT_ID) {
			if (message) {
				await callTelegram("sendMessage", {
					chat_id: chatId,
					text: `This bot is private. Your chat ID is ${chatId}.`,
				});
			}
			return new Response("OK");
		}

		if (message?.text) {
			await handleMessage(message.chat.id, message.text.trim());
		} else if (button) {
			await handleButton(button);
		}

		return new Response("OK");
	},
} satisfies ExportedHandler;