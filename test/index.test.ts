import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { parseItems } from "../src/groceries";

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