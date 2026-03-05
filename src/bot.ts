import { Bot } from "grammy";
import { config } from "./config.js";
import { authMiddleware } from "./middleware/auth.js";
import { askClaude, clearSession } from "./gateway/claude.js";

export const bot = new Bot(config.telegramBotToken);

bot.use(authMiddleware);

bot.command("start", (ctx) =>
  ctx.reply("Hello! Send me a message and I'll forward it to Claude.")
);

bot.command("clear", async (ctx) => {
  clearSession(ctx.from!.id);
  await ctx.reply("Session cleared. Next message starts a new conversation.");
});

bot.on("message:text", async (ctx) => {
  await ctx.replyWithChatAction("typing");

  // Keep typing indicator alive while Claude processes
  const typingInterval = setInterval(
    () => ctx.replyWithChatAction("typing").catch(() => {}),
    4000
  );

  try {
    const chunks = await askClaude(ctx.from.id, ctx.message.text);
    for (const chunk of chunks) {
      await ctx.reply(chunk);
    }
  } catch (err: any) {
    console.error("Claude error:", err);
    await ctx.reply(`Error: ${err.message || "Something went wrong."}`);
  } finally {
    clearInterval(typingInterval);
  }
});
