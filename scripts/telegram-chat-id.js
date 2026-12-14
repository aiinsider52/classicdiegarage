#!/usr/bin/env node
// Finds the TELEGRAM_CHAT_ID for lead notifications.
// 1. Create a bot with @BotFather and copy its token.
// 2. Send the bot any message (or add it to the team group and write there).
// 3. Run: TELEGRAM_BOT_TOKEN=<token> node scripts/telegram-chat-id.js
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN first: TELEGRAM_BOT_TOKEN=<token> node scripts/telegram-chat-id.js");
  process.exit(1);
}

(async () => {
  const call = async (method, body) => {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
    const result = await response.json();
    if (!result.ok) throw new Error(result.description || `HTTP ${response.status}`);
    return result.result;
  };
  const bot = await call("getMe");
  const updates = await call("getUpdates");
  const chats = new Map();
  updates.forEach((update) => {
    const chat = (update.message || update.channel_post || update.my_chat_member || {}).chat;
    if (chat) chats.set(chat.id, chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(" ") || chat.username || chat.type);
  });
  console.log(`Bot: @${bot.username}`);
  if (!chats.size) {
    console.log("No messages yet. Write the bot a message in Telegram, then run this again.");
    return;
  }
  chats.forEach((name, id) => console.log(`TELEGRAM_CHAT_ID=${id}   (${name})`));
  const [firstId] = chats.keys();
  if (process.argv.includes("--test")) {
    await call("sendMessage", { chat_id: firstId, text: "✅ Classic Car die Garage: Anfragen von der Website kommen ab jetzt hier an." });
    console.log(`Test message sent to ${firstId}.`);
  }
})().catch((error) => {
  console.error(`Telegram: ${error.message}`);
  process.exit(1);
});
