import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { parseItems } from "../src/groceries";
import { addDays, isRealDate, today } from "../src/dates";
import { describeExpiry, parsePrice } from "../src/stock";
import { formatMoney, predictDaysLeft, previousMonth } from "../src/insights";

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
	expect(describeExpiry(today())).toBe("🔴 use today");
	expect(describeExpiry(addDays(today(), 1))).toBe("🟠 1 day left");
	expect(describeExpiry(null)).toBe("no expiry date");
});

it("predicts when an item will run out", () => {
	expect(predictDaysLeft("2026-12-01", 35, "2026-12-31")).toBe(5);
	expect(predictDaysLeft("2026-12-01", 7, "2026-12-10")).toBe(-2);
});

it("prepares report values", () => {
	expect(formatMoney(125_050)).toBe("₱1,250.50");
	expect(previousMonth("2027-01-01")).toBe("2026-12");
});
