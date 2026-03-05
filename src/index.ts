import { bot } from "./bot.js";
import { startPriceMonitor } from "./jobs/priceMonitor.js";

console.log("Starting Omni Telegram bot...");
bot.start({
  onStart: () => {
    console.log("Bot is running.");
    startPriceMonitor(bot);
  },
});
