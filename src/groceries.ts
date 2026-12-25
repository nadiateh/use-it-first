import { env } from "cloudflare:workers";
import type { Button } from "./telegram";

type GroceryItem = { id: number; name: string };

export function parseItems(text: string): Array<string> {
	return text
		.replace(/^need\b:?/i, "")
		.split(/[,\n]/)
		.map((item) => item.trim())
		.filter((item) => item !== "");
}

export async function addItems(names: Array<string>): Promise<void> {
	const insert = env.DB.prepare("INSERT OR IGNORE INTO grocery_items (name) VALUES (?)");
	await env.DB.batch(names.map((name) => insert.bind(name)));
}

export async function removeItem(id: number): Promise<void> {
	await env.DB.prepare("DELETE FROM grocery_items WHERE id = ?").bind(id).run();
}

export async function buildListMessage() {
	const { results } = await env.DB.prepare(
		"SELECT id, name FROM grocery_items ORDER BY id LIMIT 100",
	).all<GroceryItem>();

	const buttons: Array<Array<Button>> = results.map((item) => [
		{ text: `✅ ${item.name}`, callback_data: `bought:${item.id}`, style: "success" },
		{ text: "❌ Remove", callback_data: `remove:${item.id}`, style: "danger" },
	]);

	const text =
		results.length === 0
			? "🛒 <b>Grocery list</b>\n\nNothing here yet. Try:\n<code>need rice, shampoo, eggs</code>"
			: `🛒 <b>Grocery list</b> (${results.length})\n\nTap ✅ when you've bought an item.`;

	return { text, reply_markup: { inline_keyboard: buttons } };
}
