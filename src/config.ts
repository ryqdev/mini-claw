import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Error: Missing required environment variable: ${name}`);
    console.error(`\nPlease set it via one of the following methods:`);
    console.error(`  1. Create a .env file in the same directory as the binary:`);
    console.error(`     ${name}=your-value`);
    console.error(`  2. Export it before running:`);
    console.error(`     export ${name}=your-value && ./omni`);
    process.exit(1);
  }
  return value;
}

const defaultModel = process.env.CLAUDE_MODEL || "claude-sonnet-4-6";
const userModels = new Map<number, string>();

export const config = {
  telegramBotToken: required("TELEGRAM_BOT_TOKEN"),
  allowedUserIds: new Set(
    required("ALLOWED_USER_IDS")
      .split(",")
      .map((id) => Number(id.trim()))
      .filter((id) => !isNaN(id))
  ),
  claudeModel: defaultModel,
  getUserModel(userId: number): string {
    return userModels.get(userId) || defaultModel;
  },
  setUserModel(userId: number, model: string): void {
    userModels.set(userId, model);
  },
};
