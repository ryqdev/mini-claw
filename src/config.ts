import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required env var: ${name}`);
    process.exit(1);
  }
  return value;
}

export const config = {
  telegramBotToken: required("TELEGRAM_BOT_TOKEN"),
  allowedUserIds: new Set(
    required("ALLOWED_USER_IDS")
      .split(",")
      .map((id) => Number(id.trim()))
      .filter((id) => !isNaN(id))
  ),
  claudeOAuthToken: process.env.CLAUDE_CODE_OAUTH_TOKEN,
  claudeModel: process.env.CLAUDE_MODEL || "claude-sonnet-4-6",
};
