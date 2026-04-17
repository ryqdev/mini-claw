# Omni

A personal Telegram bot powered by [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk), giving you a private AI assistant accessible anywhere via Telegram.

## Features

- 💬 **Chat with Claude** — Send any message and get a response powered by Claude
- 🧠 **Persistent Memory** — Claude remembers important information about you across conversations, stored as Markdown files
- 📸 **Screenshot** — Capture your screen and send it directly to the chat
- 🖱️ **Mouse & Keyboard Control** — Remotely type text, press keys, and move/click the mouse on the host machine
- 🔒 **User Allowlist** — Only authorized Telegram user IDs can interact with the bot

## Commands

| Command | Description |
|---------|-------------|
| `/start` | Welcome message |
| `/clear` | Clear the current conversation session |
| `/memory` | View your current memory |
| `/remember <text>` | Manually add something to memory |
| `/clearmemory` | Wipe all memory |
| `/screenshot` | Take a screenshot of your screen |
| `/type <text>` | Type text at the current keyboard focus |
| `/key <keyspec>` | Press a key (e.g. `return`, `escape`, `cmd+c`, `shift+tab`) |
| `/click [x y]` | Click at `(x, y)` or at the current mouse position |
| `/move <x> <y>` | Move the mouse cursor to `(x, y)` |
| `/mousepos` | Report the current mouse position |
| `/exec <cmd>` | Execute a shell command and return output |
| `/status` | Show system status (CPU, uptime, disk, battery) |
| `/model [name]` | View or switch Claude model (`opus`, `sonnet`, `haiku`) |
| `/cron <expr> <msg>` | Schedule a recurring message (standard cron syntax) |
| `/cron list` | List active cron jobs |
| `/cron del <id>` | Remove a cron job |

## How Memory Works

Each user has a dedicated Markdown file at `data/memory/<userId>.md`. Before every Claude query, the memory content is automatically injected as context. Claude can also **update the memory file on its own** when it learns something worth remembering (e.g. your preferences, habits, or facts you share).

```
data/
└── memory/
    └── 123456.md   # per-user memory file
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) v1.0+
- A Telegram Bot Token (from [@BotFather](https://t.me/BotFather))
- An Anthropic API key (for Claude)
- macOS (required for `/screenshot`, `/type`, `/key`, `/click`, `/move`, `/mousepos`)
- [`cliclick`](https://github.com/BlueM/cliclick) for mouse commands: `brew install cliclick`
- Grant **Accessibility** permission to your terminal (System Settings → Privacy & Security → Accessibility) so `osascript` and `cliclick` can synthesize input

### Installation

```bash
git clone https://github.com/ryqdev/omni.git
cd omni
bun install
```

### Configuration

Copy the example env file and fill in your values:

```bash
cp .env.example .env
```

```env
TELEGRAM_BOT_TOKEN=your-telegram-bot-token
ALLOWED_USER_IDS=123456,789012
CLAUDE_MODEL=claude-sonnet-4-6
```

- `TELEGRAM_BOT_TOKEN` — Get this from [@BotFather](https://t.me/BotFather)
- `ALLOWED_USER_IDS` — Comma-separated list of Telegram user IDs allowed to use the bot
- `CLAUDE_MODEL` — Claude model to use (default: `claude-sonnet-4-6`)

### Run

```bash
bun run start
```

## Security

> **Warning**: This bot is a personal assistant that can execute shell commands and access your filesystem. Only run it on machines you own, and only add trusted users to `ALLOWED_USER_IDS`.

- `/exec` runs **arbitrary shell commands** on the host — only add fully trusted user IDs
- `/type`, `/key`, `/click`, `/move` can drive your mouse and keyboard remotely — treat access to the bot as equivalent to physical access to the machine
- Claude Agent SDK runs with full permissions and can read/write files on the host
- Never share your `.env` file or bot token
- Do not run the bot as root

For full details, see [SECURITY.md](SECURITY.md).

## Project Structure

```
src/
├── index.ts          # Entry point
├── bot.ts            # Telegram bot commands and message handlers
├── config.ts         # Environment variable configuration
├── input.ts          # Mouse/keyboard control helpers (osascript + cliclick)
├── gateway/
│   └── claude.ts     # Claude Agent SDK integration
├── memory/
│   └── index.ts      # Memory read/write utilities
└── middleware/
    └── auth.ts       # User allowlist middleware
```
