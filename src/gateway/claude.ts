import { query } from "@anthropic-ai/claude-agent-sdk";
import { config } from "../config.js";
import { getMemoryPath, readMemory } from "../memory/index.js";

const sessions = new Map<number, string>();

const TELEGRAM_MAX_LENGTH = 4096;

export type ClaudeResponse = {
  chunks: string[];
  imageFiles: string[];
};

export async function askClaude(
  userId: number,
  prompt: string
): Promise<ClaudeResponse> {
  const sessionId = sessions.get(userId);

  const env: Record<string, string | undefined> = {
    ...process.env,
    CLAUDE_AGENT_SDK_CLIENT_APP: "omni-telegram-bot/1.0",
  };

  // Inject memory context into the prompt
  const memoryPath = getMemoryPath(userId);
  const memoryContent = await readMemory(userId);
  const memoryBlock = memoryContent
    ? `<memory>
以下是关于用户的记忆，存储在 ${memoryPath}：
${memoryContent}

当用户提到重要信息（如偏好、习惯、事实）时，请使用文件写入工具更新该记忆文件（Markdown 格式），以便下次对话时使用。
</memory>

`
    : `<memory>
暂无用户记忆。记忆文件路径：${memoryPath}
当用户提到重要信息（如偏好、习惯、事实）时，请创建并写入该文件（Markdown 格式）。
</memory>

`;

  const fullPrompt = memoryBlock + prompt;

  let resultText = "";
  let newSessionId: string | undefined;
  const imageFiles: string[] = [];

  const stream = query({
    prompt: fullPrompt,
    options: {
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      env,
      model: config.claudeModel,
      ...(sessionId ? { resume: sessionId } : {}),
    },
  });

  for await (const message of stream) {
    console.log("[claude]", message.type, "subtype" in message ? (message as any).subtype : "");

    if (message.type === "system" && message.subtype === "init") {
      newSessionId = message.session_id;
    }

    // Capture image file paths from Bash tool use (e.g. screencapture)
    if (message.type === "assistant") {
      const content = (message as any).message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_use" && block.name === "Bash") {
            const cmd = block.input?.command as string | undefined;
            if (cmd) {
              const match = cmd.match(/screencapture\s+.*?([^\s]+\.(?:png|jpg|jpeg|gif|bmp|webp))/i);
              if (match) {
                imageFiles.push(match[1]);
              }
            }
          }
        }
      }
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

  return { chunks: splitMessage(resultText), imageFiles };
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
