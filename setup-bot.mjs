/* eslint-disable no-console */
const workerUrl = process.argv[2]?.replace(/\/$/, "");
if (!workerUrl) {
	throw new Error("Add your workers.dev address to the end of the command.");
}
async function callTelegram(method, data) {
	const response = await fetch(
		`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		},
	);
	const result = await response.json();
	console.log(method, result.ok ? "done" : result.description);
}

await callTelegram("setMyCommands", {
	commands: [
		{ command: "app", description: "📱 Open the app" },
		{ command: "list", description: "🛒 Grocery list" },
		{ command: "stock", description: "🏠 What you have at home" },
		{ command: "morning", description: "☀️ What needs attention today" },
		{ command: "report", description: "📊 Spending and waste this month" },
		{ command: "hide", description: "🙈 Hide old buttons" },
		{ command: "start", description: "👋 Help and buttons" },
	],
});

await callTelegram("setMyDescription", {
	description:
		"Tracks your groceries, reminds you what to use first, and learns when you're about to run out.",
});

await callTelegram("setMyShortDescription", {
	short_description: "Private grocery, expiry and waste tracker.",
});

await callTelegram("setChatMenuButton", {
	menu_button: { type: "web_app", text: "Open app", web_app: { url: `${workerUrl}/app/` } },
});
