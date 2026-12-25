/* eslint-disable no-console */
const workerUrl = process.argv[2];

const response = await fetch(
	`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/setWebhook`,
	{
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			url: workerUrl,
			secret_token: process.env.WEBHOOK_SECRET,
		}),
	},
);

console.log(await response.json());
