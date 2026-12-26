import { env } from "cloudflare:workers";
import { handleApi } from "./api";
import { hideButtons } from "./buttons";
import { addDays, today } from "./dates";
import { addItems, buildListMessage, parseItems, removeItem } from "./groceries";
import { buildReport, buildRunOutMessage, previousMonth } from "./insights";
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
import { callTelegram, escapeHtml } from "./telegram";
import type { TelegramUpdate } from "./telegram";

const HELP = `👋 <b>Use It First</b>
Your household grocery helper.

<b>Add items</b>
<code>need rice, shampoo, eggs</code>

<b>See everything else</b>
Use the buttons below, or send /app to open the app.`;

const SHORTCUTS: Record<string, string> = {
	"🛒 List": "/list",
	"🏠 Stock": "/stock",
	"☀️ Today": "/morning",
	"📊 Report": "/report",
};

const MAIN_KEYBOARD = {
	keyboard: [
		[{ text: "🛒 List" }, { text: "🏠 Stock" }],
		[{ text: "☀️ Today" }, { text: "📊 Report" }],
	],
	resize_keyboard: true,
	is_persistent: true,
};

async function sendReminders(chatId: number | string): Promise<number> {
	const messages = [await buildMorningMessage(), await buildRunOutMessage()];
	let sent = 0;
	for (const message of messages) {
		if (message) {
			await callTelegram("sendMessage", { chat_id: chatId, ...message });
			sent += 1;
		}
	}
	return sent;
}

async function askNextQuestion(chatId: number): Promise<void> {
	const item = await getUnfinishedItem();
	const message = item ? buildQuestion(item) : await buildStockMessage();
	await callTelegram("sendMessage", { chat_id: chatId, ...message });
}

async function handleMessage(chatId: number, text: string, appUrl: string): Promise<void> {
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

	if (text === "/hide") {
		await callTelegram("sendMessage", { chat_id: chatId, text: "🙈 Buttons hidden." });
		return;
	}

	if (text === "/app") {
		await callTelegram("sendMessage", {
			chat_id: chatId,
			text: "📱 See your groceries and home stock in one place.",
			reply_markup: {
				inline_keyboard: [[{ text: "Open app", web_app: { url: appUrl }, style: "primary" }]],
			},
		});
		return;
	}

	if (text === "/morning") {
		if ((await sendReminders(chatId)) === 0) {
			await callTelegram("sendMessage", { chat_id: chatId, text: "Nothing needs attention. 🎉" });
		}
		return;
	}
	if (/^\/report( \d{4}-\d{2})?$/.test(text)) {
		const month = text.split(" ")[1] ?? today().slice(0, 7);
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildReport(month)) });
		return;
	}

	const item = await getUnfinishedItem();
	if (item && !text.startsWith("/")) {
		await saveTypedAnswer(item, text);
		await askNextQuestion(chatId);
		return;
	}
	await callTelegram("sendMessage", {
		chat_id: chatId,
		text: HELP,
		reply_markup: MAIN_KEYBOARD,
	});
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
			text: `${action === "finished" ? "✔️ Finished" : "🗑️ Thrown away"}: <b>${escapeHtml(name ?? "item")}</b>\n\nBuy it again?`,
			reply_markup: {
				inline_keyboard: [
					[{ text: "🛒 Add to list", callback_data: `again:${id}`, style: "primary" }],
				],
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
			text: `🛒 <b>${escapeHtml(name ?? "item")}</b> is on your grocery list.`,
		});
	} else if (action === "restock") {
		const name = await getStockName(id);
		if (name) {
			await addItems([name]);
		}
		await callTelegram("sendMessage", { chat_id: chatId, ...(await buildListMessage()) });
	}
}

export default {
	async fetch(request): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname.startsWith("/api/")) {
			return handleApi(request);
		}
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
			const text = message.text.trim();
			await hideButtons(message.chat.id);
			await handleMessage(message.chat.id, SHORTCUTS[text] ?? text, `${url.origin}/app/`);
		} else if (button) {
			await handleButton(button);
		}

		return new Response("OK");
	},

	async scheduled(): Promise<void> {
		await sendReminders(env.ALLOWED_CHAT_ID);

		if (today().endsWith("-01")) {
			const report = await buildReport(previousMonth(today()));
			await callTelegram("sendMessage", { chat_id: env.ALLOWED_CHAT_ID, ...report });
		}
	},
} satisfies ExportedHandler;
