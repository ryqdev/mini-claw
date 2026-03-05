import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { config } from "../config.js";

const sessions = new Map<number, string>();

const TELEGRAM_MAX_LENGTH = 4096;

export async function askClaude(
  userId: number,
  prompt: string
): Promise<string[]> {
  const sessionId = sessions.get(userId);

  const env: Record<string, string | undefined> = {
    ...process.env,
    CLAUDE_AGENT_SDK_CLIENT_APP: "omni-telegram-bot/1.0",
  };
  if (config.claudeOAuthToken) {
    env.CLAUDE_CODE_OAUTH_TOKEN = config.claudeOAuthToken;
  }

  let resultText = "";
  let newSessionId: string | undefined;

  const stream = query({
    prompt,
    options: {
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      env,
      model: "claude-sonnet-4-6",
      ...(sessionId ? { resume: sessionId } : {}),
    },
  });

  for await (const message of stream) {
    console.log("[claude]", message.type, "subtype" in message ? (message as any).subtype : "");

    if (message.type === "system" && message.subtype === "init") {
      newSessionId = message.session_id;
    }

    if (message.type === "result") {
      if (message.subtype === "success") {
        resultText = message.result;
      } else {
        resultText = `Error: ${(message as any).errors?.join(", ") || "Unknown error"}`;
      }
    }
  }

  if (newSessionId) {
    sessions.set(userId, newSessionId);
  }

  if (!resultText) {
    resultText = "(No response from Claude)";
  }

  return splitMessage(resultText);
}

function splitMessage(text: string): string[] {
  if (text.length <= TELEGRAM_MAX_LENGTH) {
    return [text];
  }

  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= TELEGRAM_MAX_LENGTH) {
      chunks.push(remaining);
      break;
    }
    // Try to split at a newline near the limit
    let splitAt = remaining.lastIndexOf("\n", TELEGRAM_MAX_LENGTH);
    if (splitAt <= 0) {
      splitAt = TELEGRAM_MAX_LENGTH;
    }
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt);
  }
  return chunks;
}

export function clearSession(userId: number): boolean {
  return sessions.delete(userId);
}
