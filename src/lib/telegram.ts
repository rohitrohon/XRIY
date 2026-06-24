const token = process.env.TELEGRAM_BOT_TOKEN;

/**
 * Sends a message to a specific Telegram chat ID.
 * Falls back gracefully to plain text if Markdown parsing fails.
 */
export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  parseMode: 'Markdown' | 'HTML' | 'Plain' = 'Markdown'
): Promise<boolean> {
  if (!token || token.trim() === '' || token.includes('your-telegram-bot-token')) {
    console.log(`🤖 [Telegram BOT Simulation] To: ${chatId} | Mode: ${parseMode}\nMessage: ${text}\n---`);
    return true;
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  const payload: any = {
    chat_id: chatId,
    text: text,
  };

  if (parseMode !== 'Plain') {
    payload.parse_mode = parseMode;
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      return true;
    }

    const errorText = await response.text();
    console.error(`Telegram API Error (Status ${response.status}):`, errorText);

    // If Telegram rejects the message because of Markdown formatting issues,
    // retry sending it in plain text to ensure the user gets the notification!
    if (parseMode === 'Markdown' && (errorText.includes('can\'t parse') || errorText.includes('bad request'))) {
      console.warn('⚠️ Telegram rejected Markdown format. Retrying in Plain Text mode...');
      return await sendTelegramMessage(chatId, text, 'Plain');
    }

    return false;
  } catch (error) {
    console.error('Failed to send Telegram message:', error);
    return false;
  }
}
