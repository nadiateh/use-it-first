import { env, exports } from "cloudflare:workers";
import { checkPurchase } from "../src/api";
import { createHash, isOwner } from "../src/auth";
import { expect, it } from "vite-plus/test";
import { parseItems } from "../src/groceries";
import { addDays, isRealDate, today } from "../src/dates";
import { describeExpiry, groupName, parsePrice } from "../src/stock";
import { escapeHtml, hasButtons } from "../src/telegram";
import { formatMoney, lastMonths, predictDaysLeft, previousMonth } from "../src/insights";

it("shows that the bot is running", async () => {
	const response = await exports.default.fetch("https://example.com/");
	expect(await response.text()).toBe("Use It First is running!");
});

it("rejects messages that did not come from Telegram", async () => {
	const response = await exports.default.fetch("https://example.com/", { method: "POST" });
	expect(response.status).toBe(401);
});

it("splits a message into grocery items", () => {
	expect(parseItems("Need rice, shampoo,, eggs ")).toEqual(["rice", "shampoo", "eggs"]);
});

it("reads prices and rejects other text", () => {
	expect(parsePrice("55.50")).toBe(5550);
	expect(parsePrice("cheap")).toBeNull();
});

it("handles dates correctly", () => {
	expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
	expect(isRealDate("2027-02-30")).toBe(false);
});

it("describes how soon an item expires", () => {
	expect(describeExpiry(today())).toBe("expires today");
	expect(describeExpiry(addDays(today(), 1))).toBe("1 day left");
	expect(describeExpiry(addDays(today(), -2))).toBe("expired 2 days ago");
});

it("groups items by how soon they expire", () => {
	expect(groupName(today())).toBe("🔴 Use now");
	expect(groupName(addDays(today(), 7))).toBe("🟠 This week");
	expect(groupName(addDays(today(), 8))).toBe("🟢 Later");
	expect(groupName(null)).toBe("📦 No expiry date");
});

it("makes item names safe to show in formatted messages", () => {
	expect(escapeHtml("M&M's <mini>")).toBe("M&amp;M's &lt;mini&gt;");
});

it("predicts when an item will run out", () => {
	expect(predictDaysLeft("2026-12-01", 35, "2026-12-31")).toBe(5);
	expect(predictDaysLeft("2026-12-01", 7, "2026-12-10")).toBe(-2);
});

it("prepares report values", () => {
	expect(formatMoney(125_050)).toBe("₱1,250.50");
	expect(previousMonth("2027-01-01")).toBe("2026-12");
});

async function openAppAs(userId: string, token: string): Promise<Request> {
	const fields = new URLSearchParams({
		auth_date: String(Math.floor(Date.now() / 1000)),
		user: `{"id":${userId}}`,
	});
	fields.set("hash", await createHash(fields, token));
	return new Request("https://example.com/api/overview", {
		headers: { Authorization: `tma ${fields.toString()}` },
	});
}

it("only lets the owner open the app", async () => {
	env.TELEGRAM_BOT_TOKEN = "test-token";
	env.ALLOWED_CHAT_ID = "42";

	expect(await isOwner(await openAppAs("42", "test-token"))).toBe(true);
	expect(await isOwner(await openAppAs("7", "test-token"))).toBe(false);
	expect(await isOwner(await openAppAs("42", "wrong-token"))).toBe(false);
	expect(await isOwner(new Request("https://example.com/api/overview"))).toBe(false);
});

it("checks the price and expiry date from the app", () => {
	expect(checkPurchase("55.50", "2027-01-10")).toBeNull();
	expect(checkPurchase("", "")).toBeNull();
	expect(checkPurchase("cheap", "")).toContain("number");
	expect(checkPurchase("55", "2027-02-30")).toContain("date");
});

it("lists the months for the charts", () => {
	expect(lastMonths("2027-02-15", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
});

it("knows which messages have buttons to hide", () => {
	expect(hasButtons({ reply_markup: { inline_keyboard: [[{ text: "Skip" }]] } })).toBe(true);
	expect(hasButtons({ reply_markup: { inline_keyboard: [] } })).toBe(false);
	expect(hasButtons({})).toBe(false);
});
