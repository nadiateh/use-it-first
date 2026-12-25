import { env } from "cloudflare:workers";
import { addDays, daysBetween, formatDays, today } from "./dates";
import { escapeHtml } from "./telegram";
import type { Button } from "./telegram";

const CURRENCY = "₱";

type RunOutRow = { id: number; name: string; bought_on: string; average_days: number };
type TotalsRow = { spent: number; items: number; unpriced: number };
type WasteRow = { name: string; thrown: number; finished: number; wasted: number };

export function predictDaysLeft(boughtOn: string, averageDays: number, date: string): number {
	return Math.round(averageDays) - daysBetween(boughtOn, date);
}

export function formatMoney(cents: number): string {
	return `${CURRENCY}${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
}

export function previousMonth(date: string): string {
	return addDays(`${date.slice(0, 7)}-01`, -1).slice(0, 7);
}

export async function buildRunOutMessage() {
	const { results } = await env.DB.prepare(
		`SELECT stock.id, stock.name, stock.bought_on, history.average_days
		FROM stock_items AS stock
		JOIN (
			SELECT name, AVG(MAX(julianday(ended_on) - julianday(bought_on), 1)) AS average_days
			FROM stock_items
			WHERE outcome = 'finished'
			GROUP BY name COLLATE NOCASE
			HAVING COUNT(*) >= 2
		) AS history ON history.name = stock.name COLLATE NOCASE
		WHERE stock.step = 'done' AND stock.ended_on IS NULL
			AND NOT EXISTS (SELECT 1 FROM grocery_items WHERE grocery_items.name = stock.name)
		GROUP BY stock.name COLLATE NOCASE
		HAVING COUNT(*) = 1`,
	).all<RunOutRow>();

	const lines: Array<string> = [];
	const buttons: Array<Array<Button>> = [];

	for (const item of results) {
		const daysLeft = predictDaysLeft(item.bought_on, item.average_days, today());
		if (daysLeft <= 3) {
			const guess = daysLeft > 0 ? `about ${formatDays(daysLeft)} left` : "may be finished already";
			lines.push(
				`• <b>${escapeHtml(item.name)}</b>: ${guess}\n   <i>usually lasts ${formatDays(Math.round(item.average_days))}</i>`,
			);
			buttons.push([
				{
					text: `🛒 Add ${item.name} to list`,
					callback_data: `restock:${item.id}`,
					style: "primary",
				},
			]);
		}
	}

	if (lines.length === 0) {
		return null;
	}
	return {
		text: `🔮 <b>These may run out soon</b>\n\n${lines.join("\n")}`,
		reply_markup: { inline_keyboard: buttons },
	};
}

export async function buildReport(month: string) {
	const totals = await env.DB.prepare(
		`SELECT COALESCE(SUM(price_cents), 0) AS spent,
			COUNT(*) AS items,
			COUNT(*) - COUNT(price_cents) AS unpriced
		FROM stock_items WHERE substr(bought_on, 1, 7) = ?`,
	)
		.bind(month)
		.first<TotalsRow>();

	const { results } = await env.DB.prepare(
		`SELECT name,
			SUM(outcome = 'thrown') AS thrown,
			SUM(outcome = 'finished') AS finished,
			SUM(CASE WHEN outcome = 'thrown' THEN COALESCE(price_cents, 0) ELSE 0 END) AS wasted
		FROM stock_items WHERE substr(ended_on, 1, 7) = ?
		GROUP BY name COLLATE NOCASE
		HAVING thrown > 0
		ORDER BY wasted DESC, thrown DESC`,
	)
		.bind(month)
		.all<WasteRow>();

	const wasted = results.reduce((sum, row) => sum + row.wasted, 0);
	const lines = [
		`📊 <b>Report for ${month}</b>`,
		"",
		`🛍️ Bought: <b>${totals?.items ?? 0}</b>`,
		`💰 Spent: <b>${formatMoney(totals?.spent ?? 0)}</b>`,
		`🗑️ Wasted: <b>${formatMoney(wasted)}</b>`,
	];

	if (totals && totals.unpriced > 0) {
		lines.push(`<i>Items without a price: ${totals.unpriced}. The real total is higher.</i>`);
	}
	if (results.length > 0) {
		lines.push("", "<b>Most wasted</b>");
		for (const row of results.slice(0, 5)) {
			lines.push(`• ${escapeHtml(row.name)}: ${row.thrown} thrown away, ${row.finished} finished`);
		}
	}
	return { text: lines.join("\n") };
}
