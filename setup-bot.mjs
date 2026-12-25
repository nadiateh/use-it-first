/* eslint-disable no-console */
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
		{ command: "list", description: "🛒 Grocery list" },
		{ command: "stock", description: "🏠 What you have at home" },
		{ command: "morning", description: "☀️ What needs attention today" },
		{ command: "report", description: "📊 Spending and waste this month" },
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
