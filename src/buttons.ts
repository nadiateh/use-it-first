import { env } from "cloudflare:workers";
import { callTelegram } from "./telegram";

export async function hideButtons(chatId: number): Promise<void> {
	const { results } = await env.DB.prepare(
		`DELETE FROM button_messages
		WHERE message_id IN (
			SELECT message_id FROM button_messages ORDER BY message_id DESC LIMIT 20
		)
		RETURNING message_id`,
	).all<{ message_id: number }>();

	await Promise.all(
		results.map((row) =>
			callTelegram("editMessageReplyMarkup", {
				chat_id: chatId,
				message_id: row.message_id,
				reply_markup: { inline_keyboard: [] },
			}),
		),
	);
}
