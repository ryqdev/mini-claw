import { bot } from "./bot.js";

console.log("Starting Omni Telegram bot...");
bot.start({
  onStart: () => console.log("Bot is running."),
});
