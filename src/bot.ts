import { spawn } from "child_process";
import { access, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { Bot, InputFile } from "grammy";
import { config } from "./config.js";
import { authMiddleware } from "./middleware/auth.js";
import { askClaude, clearSession, compactSession } from "./gateway/claude.js";
import { readMemory, appendMemory, clearMemory } from "./memory/index.js";

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "ignore" });
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`))
    );
    child.on("error", reject);
  });
}

export const bot = new Bot(config.telegramBotToken);

bot.use(authMiddleware);

bot.command("start", (ctx) =>
  ctx.reply("Hello! Send me a message and I'll forward it to Claude.")
);

bot.command("clear", async (ctx) => {
  const userId = ctx.from!.id;

  await ctx.reply("Compacting session and saving memories...");

  try {
    const memories = await compactSession(userId);
    if (memories && memories !== "NOTHING") {
      await appendMemory(userId, memories);
      await ctx.reply("Memories saved from this session.");
    }
  } catch (err: any) {
    console.error("Compact error:", err);
    await ctx.reply("Warning: could not save memories from this session.");
  }

  clearSession(userId);
  await ctx.reply("Session cleared. Next message starts a new conversation.");
});

bot.command("memory", async (ctx) => {
  const content = await readMemory(ctx.from!.id);
  if (!content) {
    await ctx.reply("No memories stored yet.");
  } else {
    await ctx.reply(`Current memory:\n\n${content}`);
  }
});

bot.command("remember", async (ctx) => {
  const text = ctx.match?.trim();
  if (!text) {
    await ctx.reply("Usage: /remember <content to remember>");
    return;
  }
  await appendMemory(ctx.from!.id, text);
  await ctx.reply(`Remembered: ${text}`);
});

bot.command("clearmemory", async (ctx) => {
  await clearMemory(ctx.from!.id);
  await ctx.reply("Memory cleared.");
});

bot.command("screenshot", async (ctx) => {
  const filePath = join(tmpdir(), `screenshot-${Date.now()}.png`);
  try {
    await run("screencapture", ["-x", filePath]);
    await ctx.replyWithPhoto(new InputFile(filePath));
  } catch (err: any) {
    console.error("Screenshot error:", err);
    await ctx.reply(`Error: ${err.message || "Failed to take screenshot."}`);
  } finally {
    unlink(filePath).catch(() => {});
  }
});

bot.on("message:text", async (ctx) => {
  await ctx.replyWithChatAction("typing");

  const typingInterval = setInterval(
    () => ctx.replyWithChatAction("typing").catch(() => {}),
    4000
  );

  try {
    const { chunks, imageFiles } = await askClaude(ctx.from.id, ctx.message.text);

    // Send any captured image files (e.g. screenshots)
    for (const filePath of imageFiles) {
      try {
        await access(filePath);
        await ctx.replyWithPhoto(new InputFile(filePath));
      } catch {
        console.warn("Image file not accessible:", filePath);
      }
    }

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
