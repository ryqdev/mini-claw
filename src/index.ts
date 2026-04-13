import { readFileSync, writeFileSync, unlinkSync, existsSync, mkdirSync } from "fs";
import { dirname, resolve } from "path";
import { GrammyError } from "grammy";
import { bot } from "./bot";

const LOCK_FILE = resolve(process.cwd(), "data", "bot.pid");

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLock(): void {
  mkdirSync(dirname(LOCK_FILE), { recursive: true });

  if (existsSync(LOCK_FILE)) {
    const existing = parseInt(readFileSync(LOCK_FILE, "utf8").trim(), 10);
    if (!isNaN(existing) && isProcessAlive(existing)) {
      console.error(
        `Another bot instance is already running (pid ${existing}).\n` +
          `Only one Telegram poller is allowed per bot token.\n` +
          `Stop it first:  kill ${existing}`
      );
      process.exit(1);
    }
    // Stale lock — previous process died without cleanup.
  }

  writeFileSync(LOCK_FILE, String(process.pid));
}

function releaseLock(): void {
  try {
    if (existsSync(LOCK_FILE)) {
      const owner = parseInt(readFileSync(LOCK_FILE, "utf8").trim(), 10);
      if (owner === process.pid) unlinkSync(LOCK_FILE);
    }
  } catch {
    // best effort
  }
}

acquireLock();

const shutdown = async (signal: string) => {
  console.log(`\nReceived ${signal}, shutting down...`);
  try {
    await bot.stop();
  } catch {
    // ignore
  }
  releaseLock();
  process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("exit", releaseLock);

bot.catch((err) => {
  const e = err.error;
  if (e instanceof GrammyError && e.error_code === 409) {
    console.error(
      "Telegram 409 Conflict: another instance is polling with the same bot token.\n" +
        "Make sure only one process runs per token, then restart."
    );
    releaseLock();
    process.exit(1);
  }
  console.error("Bot error:", e);
});

console.log("Starting Omni Telegram bot...");
bot
  .start({
    onStart: () => {
      console.log(`Bot is running (pid ${process.pid}).`);
    },
  })
  .catch((err) => {
    if (err instanceof GrammyError && err.error_code === 409) {
      console.error(
        "Telegram 409 Conflict on startup: another instance is already polling this bot token.\n" +
          "Stop the other instance and try again."
      );
    } else {
      console.error("Failed to start bot:", err);
    }
    releaseLock();
    process.exit(1);
  });
