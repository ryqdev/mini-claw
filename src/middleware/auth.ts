import { Context, NextFunction } from "grammy";
import { config } from "../config.js";

export async function authMiddleware(
  ctx: Context,
  next: NextFunction
): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId || !config.allowedUserIds.has(userId)) {
    await ctx.reply("You are not authorized to use this bot.");
    return;
  }
  await next();
}
