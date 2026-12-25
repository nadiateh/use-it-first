import { env } from "cloudflare:workers";
import { addDays, today } from "./dates";
import { addItems, buildListMessage, parseItems, removeItem } from "./groceries";
import {
	buildMorningMessage,
	buildQuestion,
	buildStockMessage,
	endItem,
	getStockName,
	getUnfinishedItem,
	moveToStock,
	saveExpiry,
	savePrice,
	saveTypedAnswer,
} from "./stock";
import { callTelegram } from "./telegram";
import type { TelegramUpdate } from "./telegram";

const HELP = `Hi! I'm Use It First, your grocery helper.

need rice, shampoo, eggs - add items
/list - show your grocery list
/stock - show what you have at home
/morning - preview your morning reminder`;

async function askNextQuestion(chatId: number): Promise<void> {
	const item = await getUnfinishedItem();
	const message = item ? buildQuestion(item) : await buildStockMessage();
	await callTelegram("sendMessage", { chat_id: chatId, ...message });
}

async function handleMessage(chatId: number, text: string): Promise<void> {
	if (/^need\b/i.test(text)) {
		const items = parseItems(text);
		if (items.length > 0) {
			await addItems(items);
		}
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildListMessage()) });
		return;
	}
	if (text === "/list") {
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildListMessage()) });
		return;
	}
	if (text === "/stock") {
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildStockMessage()) });
		return;
	}

	if (text === "/morning") {
		const reminder = (await buildMorningMessage()) ?? { text: "Nothing needs using soon. 🎉" };
		await callTelegram("sendMessage", { chat_id: chatId, ...reminder });
		return;
	}

	const item = await getUnfinishedItem();
	if (item && !text.startsWith("/")) {
		await saveTypedAnswer(item, text);
		await askNextQuestion(chatId);
		return;
	}
	await callTelegram("sendMessage", { chat_id: chatId, text: HELP });
}

async function handleButton(button: NonNullable<TelegramUpdate["callback_query"]>): Promise<void> {
	await callTelegram("answerCallbackQuery", { callback_query_id: button.id });
	if (!button.message || !button.data) {
		return;
	}

	const chatId = button.message.chat.id;
	const [action, idText, value] = button.data.split(":");
	const id = Number(idText);

	if (action === "remove" || action === "bought") {
		const alreadyAsking = await getUnfinishedItem();
		await (action === "bought" ? moveToStock(id) : removeItem(id));
		await callTelegram("editMessageText", {
			chat_id: chatId,
			message_id: button.message.message_id,
			...(await buildListMessage()),
		});
		if (action === "bought" && !alreadyAsking) {
			await askNextQuestion(chatId);
		}
	} else if (action === "price") {
		await savePrice(id, null);
		await askNextQuestion(chatId);
	} else if (action === "expiry") {
		await saveExpiry(id, value === "never" ? null : addDays(today(), Number(value)));
		await askNextQuestion(chatId);
	} else if (action === "finished" || action === "thrown") {
		await endItem(id, action);
		await callTelegram("editMessageText", {
			chat_id: chatId,
			message_id: button.message.message_id,
			...(await buildStockMessage()),
		});
		const name = await getStockName(id);
		await callTelegram("sendMessage", {
			chat_id: chatId,
			text: `${action === "finished" ? "✔️ Finished" : "🗑️ Thrown away"}: ${name}. Buy it again?`,
			reply_markup: {
				inline_keyboard: [[{ text: "🛒 Add to list", callback_data: `again:${id}` }]],
			},
		});
	} else if (action === "again") {
		const name = await getStockName(id);
		if (name) {
			await addItems([name]);
		}
		await callTelegram("editMessageText", {
			chat_id: chatId,
			message_id: button.message.message_id,
			text: `🛒 ${name} is on your grocery list.`,
		});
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

	async scheduled(): Promise<void> {
		const reminder = await buildMorningMessage();
		if (reminder) {
			await callTelegram("sendMessage", { chat_id: env.ALLOWED_CHAT_ID, ...reminder });
		}
	},
} satisfies ExportedHandler;