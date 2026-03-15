import { readFile, writeFile, mkdir } from "fs/promises";
import { join } from "path";

const MEMORY_DIR = join(process.cwd(), "data", "memory");

export function getMemoryPath(userId: number): string {
  return join(MEMORY_DIR, `${userId}.md`);
}

export async function readMemory(userId: number): Promise<string> {
  try {
    await mkdir(MEMORY_DIR, { recursive: true });
    const content = await readFile(getMemoryPath(userId), "utf-8");
    return content.trim();
  } catch {
    return "";
  }
}

export async function writeMemory(userId: number, content: string): Promise<void> {
  await mkdir(MEMORY_DIR, { recursive: true });
  await writeFile(getMemoryPath(userId), content, "utf-8");
}

export async function appendMemory(userId: number, text: string): Promise<void> {
  const existing = await readMemory(userId);
  const date = new Date().toISOString().split("T")[0];
  const entry = `- [${date}] ${text}`;
  const newContent = existing
    ? `${existing}\n${entry}`
    : `# Memory\n\n${entry}`;
  await writeMemory(userId, newContent);
}

export async function clearMemory(userId: number): Promise<void> {
  await mkdir(MEMORY_DIR, { recursive: true });
  await writeFile(getMemoryPath(userId), "", "utf-8");
}
