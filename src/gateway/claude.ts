import { query } from "@anthropic-ai/claude-agent-sdk";
import { resolve, dirname } from "path";
import { config } from "../config.js";
import { readMemory } from "../memory/index.js";

// When compiled with `bun build --compile`, import.meta.url resolves to a
// virtual /$bunfs/ path, so the SDK can't find its own cli.js.  We resolve the
// path relative to the *real* binary location instead.
function getClaudeCodeExecutablePath(): string | undefined {
  const bunfs = import.meta.url.startsWith("file:///$bunfs/");
  if (!bunfs) return undefined; // running from source – let the SDK resolve it
  const binDir = dirname(process.execPath);
  return resolve(
    binDir,
    "node_modules",
    "@anthropic-ai",
    "claude-agent-sdk",
    "cli.js"
  );
}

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
  const memory = await readMemory(userId);
  const memoryBlock = `<memory>
${memory || "No memory yet."}

When the user mentions important information (preferences, habits, facts), update the memory file using the file write tool (Markdown format) for future conversations.
</memory>

`;

  const fullPrompt = memoryBlock + prompt;

  let resultText = "";
  let newSessionId: string | undefined;
  const imageFiles: string[] = [];

  const pathToClaudeCodeExecutable = getClaudeCodeExecutablePath();

  const stream = query({
    prompt: fullPrompt,
    options: {
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      env,
      model: config.getUserModel(userId),
      ...(sessionId ? { resume: sessionId } : {}),
      ...(pathToClaudeCodeExecutable ? { pathToClaudeCodeExecutable } : {}),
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

export async function compactSession(userId: number): Promise<string> {
  const sessionId = sessions.get(userId);
  if (!sessionId) return "";

  const env: Record<string, string | undefined> = {
    ...process.env,
    CLAUDE_AGENT_SDK_CLIENT_APP: "omni-telegram-bot/1.0",
  };

  const pathToClaudeCodeExecutable = getClaudeCodeExecutablePath();

  const compactPrompt = `Review our entire conversation above. Extract any important facts, user preferences, decisions, or context worth remembering for future conversations. Return ONLY a concise bullet-point list (one line per item, starting with "- "). If there is nothing worth remembering, return exactly "NOTHING".`;

  let resultText = "";

  const stream = query({
    prompt: compactPrompt,
    options: {
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      env,
      model: config.getUserModel(userId),
      resume: sessionId,
      ...(pathToClaudeCodeExecutable ? { pathToClaudeCodeExecutable } : {}),
    },
  });

  for await (const message of stream) {
    if (message.type === "result" && message.subtype === "success") {
      resultText = message.result;
    }
  }

  return resultText.trim();
}

export function clearSession(userId: number): boolean {
  return sessions.delete(userId);
}
