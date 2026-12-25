import { env } from "cloudflare:workers";
import { isOwner } from "./auth";
import { daysBetween, isRealDate, today } from "./dates";
import { addItems, parseItems, removeItem } from "./groceries";
import { getInsights } from "./insights";
import { buyItem, endItem, parsePrice } from "./stock";

type GroceryRow = { id: number; name: string };
type StockRow = { id: number; name: string; expires_on: string | null };

async function getOverview() {
	const groceries = await env.DB.prepare(
		"SELECT id, name FROM grocery_items ORDER BY id",
	).all<GroceryRow>();

	const stock = await env.DB.prepare(
		`SELECT id, name, expires_on FROM stock_items
		WHERE step = 'done' AND ended_on IS NULL
		ORDER BY expires_on IS NULL, expires_on, name`,
	).all<StockRow>();

	return {
		today: today(),
		groceries: groceries.results,
		stock: stock.results.map((item) => ({
			id: item.id,
			name: item.name,
			daysLeft: item.expires_on === null ? null : daysBetween(today(), item.expires_on),
		})),
	};
}

export function checkPurchase(price: string, expiresOn: string): string | null {
	if (price !== "" && parsePrice(price) === null) {
		return "Enter the price as a number, like 55 or 55.50.";
	}
	if (expiresOn !== "" && !isRealDate(expiresOn)) {
		return "Choose a valid expiry date.";
	}
	return null;
}

async function runAction(action: string, form: FormData): Promise<string | null> {
	const read = (name: string) => String(form.get(name) ?? "").trim();
	const id = Number(read("id"));

	if (action === "add") {
		const names = parseItems(read("names"));
		if (names.length === 0) {
			return "Type at least one item.";
		}
		await addItems(names);
	} else if (action === "remove") {
		await removeItem(id);
	} else if (action === "buy") {
		const problem = checkPurchase(read("price"), read("expiresOn"));
		if (problem) {
			return problem;
		}
		await buyItem(id, parsePrice(read("price")), read("expiresOn") || null);
	} else if (action === "finished" || action === "thrown") {
		await endItem(id, action);
	} else {
		return "Unknown action.";
	}
	return null;
}

export async function handleApi(request: Request): Promise<Response> {
	if (!(await isOwner(request))) {
		return Response.json({ error: "Not allowed" }, { status: 401 });
	}

	const { pathname } = new URL(request.url);
	if (request.method === "GET" && pathname === "/api/overview") {
		return Response.json(await getOverview());
	}

	if (request.method === "GET" && pathname === "/api/insights") {
		return Response.json(await getInsights());
	}

	if (request.method === "POST") {
		const problem = await runAction(pathname.replace("/api/", ""), await request.formData());
		return problem
			? Response.json({ error: problem }, { status: 400 })
			: Response.json(await getOverview());
	}
	return Response.json({ error: "Not found" }, { status: 404 });
}
