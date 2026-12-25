import { env } from "cloudflare:workers";
import { isOwner } from "./auth";
import { daysBetween, today } from "./dates";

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
		groceries: groceries.results,
		stock: stock.results.map((item) => ({
			id: item.id,
			name: item.name,
			daysLeft: item.expires_on === null ? null : daysBetween(today(), item.expires_on),
		})),
	};
}

export async function handleApi(request: Request): Promise<Response> {
	if (!(await isOwner(request))) {
		return Response.json({ error: "Not allowed" }, { status: 401 });
	}

	const { pathname } = new URL(request.url);
	if (request.method === "GET" && pathname === "/api/overview") {
		return Response.json(await getOverview());
	}
	return Response.json({ error: "Not found" }, { status: 404 });
}
