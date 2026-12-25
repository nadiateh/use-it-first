import { env } from "cloudflare:workers";
import { addDays, daysBetween, isRealDate, today } from "./dates";

type StockItem = {
	id: number;
	name: string;
	expires_on: string | null;
	step: "price" | "expiry" | "done";
};

export async function moveToStock(groceryId: number): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO stock_items (name, bought_on) SELECT name, ? FROM grocery_items WHERE id = ?",
		).bind(today(), groceryId),
		env.DB.prepare("DELETE FROM grocery_items WHERE id = ?").bind(groceryId),
	]);
}

export async function getUnfinishedItem(): Promise<StockItem | null> {
	return env.DB.prepare(
		"SELECT id, name, expires_on, step FROM stock_items WHERE step != 'done' ORDER BY id LIMIT 1",
	).first<StockItem>();
}

export async function savePrice(id: number, priceCents: number | null): Promise<void> {
	await env.DB.prepare(
		"UPDATE stock_items SET price_cents = ?, step = 'expiry' WHERE id = ? AND step = 'price'",
	)
		.bind(priceCents, id)
		.run();
}

export async function saveExpiry(id: number, expiresOn: string | null): Promise<void> {
	await env.DB.prepare(
		"UPDATE stock_items SET expires_on = ?, step = 'done' WHERE id = ? AND step = 'expiry'",
	)
		.bind(expiresOn, id)
		.run();
}

export function parsePrice(text: string): number | null {
	return /^\d+(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : null;
}

export async function saveTypedAnswer(item: StockItem, text: string): Promise<void> {
	if (item.step === "price") {
		const priceCents = parsePrice(text);
		if (priceCents !== null) {
			await savePrice(item.id, priceCents);
		}
	} else if (isRealDate(text)) {
		await saveExpiry(item.id, text);
	}
}

export function buildQuestion(item: StockItem) {
	if (item.step === "price") {
		return {
			text: `💰 How much was ${item.name}? Send a number, like 55 or 55.50.`,
			reply_markup: {
				inline_keyboard: [[{ text: "Skip", callback_data: `price:${item.id}:skip` }]],
			},
		};
	}

	const choice = (text: string, days: number | "never") => ({
		text,
		callback_data: `expiry:${item.id}:${days}`,
	});

	return {
		text: `📅 When does ${item.name} expire? Tap one, or send a date like ${addDays(today(), 10)}.`,
		reply_markup: {
			inline_keyboard: [
				[choice("3 days", 3), choice("1 week", 7), choice("2 weeks", 14)],
				[choice("1 month", 30), choice("6 months", 180), choice("1 year", 365)],
				[choice("Doesn't expire", "never")],
			],
		},
	};
}

export function describeExpiry(expiresOn: string | null): string {
	if (expiresOn === null) {
		return "no expiry date";
	}
	const days = daysBetween(today(), expiresOn);
	if (days < 0) {
		return `⚠️ expired ${expiresOn}`;
	}
	if (days === 0) {
		return "🔴 use today";
	}
	return `${days <= 3 ? "🟠" : "🟢"} ${days} day${days === 1 ? "" : "s"} left`;
}

export async function buildStockMessage() {
	const { results } = await env.DB.prepare(
		`SELECT id, name, expires_on, step FROM stock_items
		WHERE step = 'done' AND ended_on IS NULL
		ORDER BY expires_on IS NULL, expires_on, name LIMIT 45`,
	).all<StockItem>();

	const lines = results.map((item) => `• ${item.name}: ${describeExpiry(item.expires_on)}`);
	const buttons = results.map((item) => [
		{ text: `✔️ Finished ${item.name}`, callback_data: `finished:${item.id}` },
		{ text: "🗑️ Thrown away", callback_data: `thrown:${item.id}` },
	]);

	const text =
		results.length === 0
			? "You have nothing in stock. Tap ✅ on an item in /list."
			: `🏠 At home, use the top ones first:\n\n${lines.join("\n")}`;

	return { text, reply_markup: { inline_keyboard: buttons } };
}

export async function endItem(id: number, outcome: "finished" | "thrown"): Promise<void> {
	await env.DB.prepare(
		"UPDATE stock_items SET ended_on = ?, outcome = ? WHERE id = ? AND ended_on IS NULL",
	)
		.bind(today(), outcome, id)
		.run();
}

export async function getStockName(id: number): Promise<string | null> {
	return env.DB.prepare("SELECT name FROM stock_items WHERE id = ?").bind(id).first<string>("name");
}

export async function buildMorningMessage() {
	const { results } = await env.DB.prepare(
		`SELECT id, name, expires_on, step FROM stock_items
		WHERE step = 'done' AND ended_on IS NULL AND expires_on <= ?
		ORDER BY expires_on, name LIMIT 45`,
	)
		.bind(addDays(today(), 3))
		.all<StockItem>();

	if (results.length === 0) {
		return null;
	}

	const lines = results.map((item) => `• ${item.name}: ${describeExpiry(item.expires_on)}`);
	return {
		text: `☀️ Good morning! Use these first:\n\n${lines.join("\n")}\n\nUpdate them in /stock`,
	};
}
