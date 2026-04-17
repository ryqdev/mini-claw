import { spawn } from "child_process";

function runCmd(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `${cmd} exited with code ${code}`));
    });
  });
}

function escapeAppleScriptString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export async function typeText(text: string): Promise<void> {
  const escaped = escapeAppleScriptString(text);
  const script = `tell application "System Events" to keystroke "${escaped}"`;
  await runCmd("osascript", ["-e", script]);
}

const KEY_CODES: Record<string, number> = {
  return: 36,
  enter: 76,
  tab: 48,
  space: 49,
  delete: 51,
  backspace: 51,
  forwarddelete: 117,
  escape: 53,
  esc: 53,
  up: 126,
  down: 125,
  left: 123,
  right: 124,
  home: 115,
  end: 119,
  pageup: 116,
  pagedown: 121,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97,
  f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
};

const MODIFIERS: Record<string, string> = {
  cmd: "command down",
  command: "command down",
  ctrl: "control down",
  control: "control down",
  alt: "option down",
  option: "option down",
  opt: "option down",
  shift: "shift down",
};

export async function pressKey(keySpec: string): Promise<void> {
  const parts = keySpec.toLowerCase().split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error("Empty key specification");
  const key = parts.pop()!;
  const modifiers = parts.map((m) => {
    const mod = MODIFIERS[m];
    if (!mod) throw new Error(`Unknown modifier: ${m}`);
    return mod;
  });

  const usingClause = modifiers.length ? ` using {${modifiers.join(", ")}}` : "";

  let script: string;
  if (KEY_CODES[key] !== undefined) {
    script = `tell application "System Events" to key code ${KEY_CODES[key]}${usingClause}`;
  } else if (key.length === 1) {
    const escaped = escapeAppleScriptString(key);
    script = `tell application "System Events" to keystroke "${escaped}"${usingClause}`;
  } else {
    throw new Error(`Unknown key: ${key}`);
  }

  await runCmd("osascript", ["-e", script]);
}

async function ensureCliclick(): Promise<void> {
  try {
    await runCmd("cliclick", ["-V"]);
  } catch {
    throw new Error("cliclick not found. Install with: brew install cliclick");
  }
}

export async function clickMouse(x?: number, y?: number): Promise<void> {
  await ensureCliclick();
  const target = x !== undefined && y !== undefined ? `c:${x},${y}` : "c:.";
  await runCmd("cliclick", [target]);
}

export async function moveMouse(x: number, y: number): Promise<void> {
  await ensureCliclick();
  await runCmd("cliclick", [`m:${x},${y}`]);
}

export async function getMousePosition(): Promise<{ x: number; y: number }> {
  await ensureCliclick();
  const out = await runCmd("cliclick", ["p"]);
  const match = out.trim().match(/(-?\d+),(-?\d+)/);
  if (!match) throw new Error("Could not parse mouse position");
  return { x: parseInt(match[1], 10), y: parseInt(match[2], 10) };
}
