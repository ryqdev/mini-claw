import { spawn, exec } from "child_process";
import { access, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { Bot, InputFile } from "grammy";
import cron from "node-cron";
import { config } from "./config.js";
import { authMiddleware } from "./middleware/auth.js";
import { askClaude, clearSession, compactSession } from "./gateway/claude.js";
import { readMemory, appendMemory, clearMemory } from "./memory/index.js";
import { addCronJob, listCronJobs, removeCronJob } from "./cron/index.js";
import { splitMessage } from "./utils.js";
import {
  typeText,
  pressKey,
  clickMouse,
  moveMouse,
  getMousePosition,
} from "./input.js";

function runSpawn(cmd: string, args: string[]): Promise<void> {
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

// /exec <cmd> — run a shell command and return output
bot.command("exec", async (ctx) => {
  const cmd = ctx.match?.trim();
  if (!cmd) {
    await ctx.reply("Usage: /exec <command>");
    return;
  }

  await ctx.replyWithChatAction("typing");

  try {
    const output = await new Promise<string>((resolve, reject) => {
      exec(cmd, { timeout: 30_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        if (err && !stdout && !stderr) {
          reject(err);
          return;
        }
        const result = (stdout + stderr).trim();
        resolve(result || "(no output)");
      });
    });

    const chunks = splitMessage(output, 10);
    for (const chunk of chunks) {
      await ctx.reply(`\`\`\`\n${chunk}\n\`\`\``, { parse_mode: "Markdown" });
    }
  } catch (err: any) {
    await ctx.reply(`Error: ${err.message}`);
  }
});

// /status — system status (macOS)
bot.command("status", async (ctx) => {
  await ctx.replyWithChatAction("typing");

  const sh = (cmd: string): Promise<string> =>
    new Promise((resolve) => {
      exec(cmd, { timeout: 5000 }, (_err, stdout) => resolve(stdout?.trim() || "N/A"));
    });

  const [uptime, cpu, memPages, battery] = await Promise.all([
    sh("uptime"),
    sh("sysctl -n machdep.cpu.brand_string"),
    sh("vm_stat"),
    sh("pmset -g batt | tail -1"),
  ]);

  // Total physical memory from sysctl, used = total - free (from vm_stat)
  const totalBytes = parseInt(await sh("sysctl -n hw.memsize"), 10);
  const pageSize = parseInt(await sh("sysctl -n hw.pagesize"), 10) || 16384;
  const parsePage = (label: string): number => {
    const m = memPages.match(new RegExp(`${label}:\\s+(\\d+)`));
    return m ? parseInt(m[1], 10) : 0;
  };
  const freePages = parsePage("Pages free") + parsePage("Pages speculative") + parsePage("Pages purgeable");
  const freeBytes = freePages * pageSize;
  const totalGB = (totalBytes / 1073741824).toFixed(1);
  const usedGB = ((totalBytes - freeBytes) / 1073741824).toFixed(1);

  const lines = [
    `**CPU:** ${cpu}`,
    `**Memory:** ${usedGB} GB used / ${totalGB} GB`,
    `**Uptime:** ${uptime.replace(/.*up\s+/, "").replace(/,\s*\d+ user.*/, "")}`,
    `**Battery:** ${battery || "N/A"}`,
  ];

  await ctx.reply(lines.join("\n"), { parse_mode: "Markdown" });
});

// /model [name] — view or switch Claude model
const VALID_MODELS = [
  "claude-opus-4-6",
  "claude-sonnet-4-6",
  "claude-haiku-4-5-20251001",
];

bot.command("model", async (ctx) => {
  const userId = ctx.from!.id;
  const arg = ctx.match?.trim();

  if (!arg) {
    const current = config.getUserModel(userId);
    await ctx.reply(
      `Current model: \`${current}\`\n\nAvailable:\n${VALID_MODELS.map((m) => `- \`${m}\``).join("\n")}`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // Allow short aliases
  const aliases: Record<string, string> = {
    opus: "claude-opus-4-6",
    sonnet: "claude-sonnet-4-6",
    haiku: "claude-haiku-4-5-20251001",
  };
  const model = aliases[arg.toLowerCase()] || arg;

  if (!VALID_MODELS.includes(model)) {
    await ctx.reply(
      `Unknown model: \`${arg}\`\n\nAvailable:\n${VALID_MODELS.map((m) => `- \`${m}\``).join("\n")}`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  config.setUserModel(userId, model);
  clearSession(userId);
  await ctx.reply(`Model switched to \`${model}\`. Session cleared.`, { parse_mode: "Markdown" });
});

// /cron — manage scheduled messages
bot.command("cron", async (ctx) => {
  const userId = ctx.from!.id;
  const chatId = ctx.chat!.id;
  const arg = ctx.match?.trim() || "";

  // /cron list
  if (arg === "list" || arg === "") {
    const jobs = listCronJobs(userId);
    if (jobs.length === 0) {
      await ctx.reply("No cron jobs. Usage:\n`/cron <expr> <message>`\n`/cron list`\n`/cron del <id>`", {
        parse_mode: "Markdown",
      });
      return;
    }
    const lines = jobs.map((j) => `#${j.id}  \`${j.expression}\`  ${j.message}`);
    await ctx.reply(lines.join("\n"), { parse_mode: "Markdown" });
    return;
  }

  // /cron del <id>
  if (arg.startsWith("del ")) {
    const id = parseInt(arg.slice(4).trim(), 10);
    if (isNaN(id)) {
      await ctx.reply("Usage: `/cron del <id>`", { parse_mode: "Markdown" });
      return;
    }
    if (removeCronJob(userId, id)) {
      await ctx.reply(`Cron #${id} removed.`);
    } else {
      await ctx.reply(`Cron #${id} not found.`);
    }
    return;
  }

  // /cron <expr> <message>
  // Cron expression is the first 5 space-separated tokens, rest is the message
  const parts = arg.split(/\s+/);
  if (parts.length < 6) {
    await ctx.reply(
      "Usage: `/cron <min> <hour> <day> <month> <weekday> <message>`\n\nExamples:\n`/cron */5 * * * * check server`\n`/cron 0 9 * * * good morning`",
      { parse_mode: "Markdown" }
    );
    return;
  }

  const expression = parts.slice(0, 5).join(" ");
  const message = parts.slice(5).join(" ");

  if (!cron.validate(expression)) {
    await ctx.reply(`Invalid cron expression: \`${expression}\``, { parse_mode: "Markdown" });
    return;
  }

  const job = addCronJob(bot, userId, chatId, expression, message);
  await ctx.reply(`Cron #${job.id} created: \`${expression}\` — ${message}`, { parse_mode: "Markdown" });
});

// /type <text> — type text via the keyboard
bot.command("type", async (ctx) => {
  const text = ctx.match;
  if (!text) {
    await ctx.reply("Usage: /type <text>");
    return;
  }
  try {
    await typeText(text);
    await ctx.reply("Typed.");
  } catch (err: any) {
    await ctx.reply(`Error: ${err.message || "Failed to type."}`);
  }
});

// /key <keyspec> — press a key, optionally with modifiers (e.g. cmd+c, shift+tab)
bot.command("key", async (ctx) => {
  const spec = ctx.match?.trim();
  if (!spec) {
    await ctx.reply(
      "Usage: /key <keyspec>\nExamples: `/key return`, `/key cmd+c`, `/key shift+tab`, `/key escape`",
      { parse_mode: "Markdown" }
    );
    return;
  }
  try {
    await pressKey(spec);
    await ctx.reply(`Pressed: ${spec}`);
  } catch (err: any) {
    await ctx.reply(`Error: ${err.message || "Failed to press key."}`);
  }
});

// /click [x y] — click at coords, or at current position
bot.command("click", async (ctx) => {
  const arg = ctx.match?.trim();
  try {
    if (arg) {
      const parts = arg.split(/[\s,]+/).map(Number);
      if (parts.length !== 2 || parts.some(Number.isNaN)) {
        await ctx.reply("Usage: /click  or  /click <x> <y>");
        return;
      }
      await clickMouse(parts[0], parts[1]);
      await ctx.reply(`Clicked at ${parts[0]},${parts[1]}.`);
    } else {
      await clickMouse();
      await ctx.reply("Clicked at current position.");
    }
  } catch (err: any) {
    await ctx.reply(`Error: ${err.message || "Failed to click."}`);
  }
});

// /move <x> <y> — move mouse to coordinates
bot.command("move", async (ctx) => {
  const arg = ctx.match?.trim();
  if (!arg) {
    await ctx.reply("Usage: /move <x> <y>");
    return;
  }
  const parts = arg.split(/[\s,]+/).map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) {
    await ctx.reply("Usage: /move <x> <y>");
    return;
  }
  try {
    await moveMouse(parts[0], parts[1]);
    await ctx.reply(`Moved to ${parts[0]},${parts[1]}.`);
  } catch (err: any) {
    await ctx.reply(`Error: ${err.message || "Failed to move."}`);
  }
});

// /mousepos — report current mouse position
bot.command("mousepos", async (ctx) => {
  try {
    const { x, y } = await getMousePosition();
    await ctx.reply(`Mouse at ${x},${y}.`);
  } catch (err: any) {
    await ctx.reply(`Error: ${err.message || "Failed to read mouse position."}`);
  }
});

bot.command("screenshot", async (ctx) => {
  const filePath = join(tmpdir(), `screenshot-${Date.now()}.png`);
  try {
    await runSpawn("screencapture", ["-x", filePath]);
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
    const msg = err?.message || "";
    if (/\b(529|503)\b/.test(msg) || /overloaded/i.test(msg)) {
      await ctx.reply("Claude is overloaded right now. Please try again in a moment.");
    } else {
      await ctx.reply(`Error: ${msg || "Something went wrong."}`);
    }
  } finally {
    clearInterval(typingInterval);
  }
});
