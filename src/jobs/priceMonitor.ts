import { Bot } from "grammy";
import { config } from "../config.js";

const INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

interface YahooQuote {
  symbol: string;
  regularMarketPrice: number;
  regularMarketChangePercent: number;
  regularMarketChange: number;
  currency: string;
  shortName: string;
}

async function fetchQuote(symbol: string): Promise<YahooQuote | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json() as any;
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta) throw new Error("No data in response");

    return {
      symbol: meta.symbol,
      regularMarketPrice: meta.regularMarketPrice,
      regularMarketChangePercent: meta.regularMarketChangePercent ?? 0,
      regularMarketChange: meta.regularMarketChange ?? 0,
      currency: meta.currency ?? "USD",
      shortName: meta.shortName ?? meta.symbol,
    };
  } catch (err: any) {
    console.error(`[priceMonitor] Failed to fetch ${symbol}:`, err.message);
    return null;
  }
}

function formatQuote(q: YahooQuote): string {
  const changePercent = q.regularMarketChangePercent;
  const emoji = changePercent >= 0 ? "🟢" : "🔴";
  const sign = changePercent >= 0 ? "+" : "";
  const price = q.regularMarketPrice.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
  const change = q.regularMarketChange.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
    signDisplay: "always",
  });

  return `${emoji} *${q.shortName || q.symbol}*\n   价格：\`${price} ${q.currency}\`\n   涨跌：\`${sign}${changePercent.toFixed(2)}%\` (${change})`;
}

async function buildReport(symbols: string[]): Promise<string> {
  const results = await Promise.all(symbols.map(fetchQuote));

  const lines = results
    .filter((q): q is YahooQuote => q !== null)
    .map(formatQuote);

  if (lines.length === 0) return "⚠️ 暂时无法获取行情数据，请稍后再试。";

  const now = new Date().toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
  });

  return `📊 *行情播报*\n🕐 ${now}\n\n${lines.join("\n\n")}`;
}

async function sendToAll(bot: Bot, message: string) {
  const userIds = Array.from(config.allowedUserIds);
  await Promise.all(
    userIds.map((userId) =>
      bot.api
        .sendMessage(userId, message, { parse_mode: "Markdown" })
        .catch((err: any) =>
          console.error(`[priceMonitor] Failed to send to ${userId}:`, err.message)
        )
    )
  );
}

export function startPriceMonitor(bot: Bot) {
  const rawSymbols = process.env.WATCH_SYMBOLS ?? "ETH-USD";
  const symbols = rawSymbols
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  console.log(`[priceMonitor] Watching: ${symbols.join(", ")} (every 30min)`);

  const run = async () => {
    console.log("[priceMonitor] Fetching prices...");
    const report = await buildReport(symbols);
    await sendToAll(bot, report);
  };

  // Send once immediately on startup
  run();

  // Then every 30 minutes
  setInterval(run, INTERVAL_MS);
}
