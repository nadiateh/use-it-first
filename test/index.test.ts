import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { parseItems } from "../src/groceries";
import { addDays, isRealDate, today } from "../src/dates";
import { describeExpiry, parsePrice } from "../src/stock";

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