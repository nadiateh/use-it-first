import { env } from "cloudflare:workers";
import { addDays, daysBetween, formatDays, isRealDate, today } from "./dates";
import { escapeHtml } from "./telegram";
import type { Button } from "./telegram";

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

export async function buyItem(
	groceryId: number,
	priceCents: number | null,
	expiresOn: string | null,
): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO stock_items (name, bought_on, price_cents, expires_on, step)
			SELECT name, ?, ?, ?, 'done' FROM grocery_items WHERE id = ?`,
		).bind(today(), priceCents, expiresOn, groceryId),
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
			text: `💰 How much was <b>${escapeHtml(item.name)}</b>?\n\nSend a number, like 55 or 55.50.`,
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
		text: `📅 When does <b>${escapeHtml(item.name)}</b> expire?\n\nTap one, or send a date like <code>${addDays(today(), 10)}</code>.`,
		reply_markup: {
			inline_keyboard: [
				[choice("3 days", 3), choice("1 week", 7), choice("2 weeks", 14)],
				[choice("1 month", 30), choice("6 months", 180), choice("1 year", 365)],
				[choice("Doesn't expire", "never")],
			],
		},
	};
}

export function describeExpiry(expiresOn: string): string {
	const days = daysBetween(today(), expiresOn);
	if (days < 0) {
		return `expired ${formatDays(-days)} ago`;
	}
	return days === 0 ? "expires today" : `${formatDays(days)} left`;
}

export function groupName(expiresOn: string | null): string {
	if (expiresOn === null) {
		return "📦 No expiry date";
	}
	const days = daysBetween(today(), expiresOn);
	if (days <= 0) {
		return "🔴 Use now";
	}
	return days <= 7 ? "🟠 This week" : "🟢 Later";
}

function buildLines(items: Array<StockItem>): string {
	let currentGroup = "";
	let text = "";

	for (const item of items) {
		const group = groupName(item.expires_on);
		if (group !== currentGroup) {
			text += `\n\n<b>${group}</b>`;
			currentGroup = group;
		}
		const detail = item.expires_on === null ? "" : `: ${describeExpiry(item.expires_on)}`;
		text += `\n• ${escapeHtml(item.name)}${detail}`;
	}
	return text;
}

export async function buildStockMessage() {
	const { results } = await env.DB.prepare(
		`SELECT id, name, expires_on, step FROM stock_items
		WHERE step = 'done' AND ended_on IS NULL
		ORDER BY expires_on IS NULL, expires_on, name LIMIT 45`,
	).all<StockItem>();

	const buttons: Array<Array<Button>> = results.map((item) => [
		{ text: `Finished ${item.name}`, callback_data: `finished:${item.id}`, style: "success" },
		{ text: "Thrown away", callback_data: `thrown:${item.id}`, style: "danger" },
	]);

	const text =
		results.length === 0
			? "🏠 <b>At home</b>\n\nNothing here yet. Tap ✅ on an item in /list."
			: `🏠 <b>At home</b> (${results.length})${buildLines(results)}`;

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

	return {
		text: `☀️ <b>Good morning! Use these first</b>${buildLines(results)}\n\nUpdate them in /stock`,
	};
}
