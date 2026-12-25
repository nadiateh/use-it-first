import { env } from "cloudflare:workers";

const ONE_DAY_IN_SECONDS = 24 * 60 * 60;

async function sign(key: BufferSource, text: string): Promise<ArrayBuffer> {
	const cryptoKey = await crypto.subtle.importKey(
		"raw",
		key,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(text));
}

export async function createHash(fields: URLSearchParams, botToken: string): Promise<string> {
	const lines: Array<string> = [];
	for (const [key, value] of fields) {
		if (key !== "hash") {
			lines.push(`${key}=${value}`);
		}
	}
	const text = lines.toSorted().join("\n");

	const secretKey = await sign(new TextEncoder().encode("WebAppData"), botToken);
	const bytes = new Uint8Array(await sign(secretKey, text));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function isOwner(request: Request): Promise<boolean> {
	const initData = request.headers.get("Authorization")?.replace("tma ", "") ?? "";
	const fields = new URLSearchParams(initData);

	if (fields.get("hash") !== (await createHash(fields, env.TELEGRAM_BOT_TOKEN))) {
		return false;
	}

	const age = Date.now() / 1000 - Number(fields.get("auth_date"));
	if (!(age <= ONE_DAY_IN_SECONDS)) {
		return false;
	}

	const user: unknown = JSON.parse(fields.get("user") ?? "{}");
	return (
		typeof user === "object" &&
		user !== null &&
		"id" in user &&
		String(user.id) === env.ALLOWED_CHAT_ID
	);
}
