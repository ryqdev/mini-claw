# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in this project, please report it **privately** rather than opening a public issue.

- Email: ykshang4119@gmail.com
- Alternatively, use [GitHub Private Vulnerability Reporting](https://github.com/ryqdev/mini-claw/security/advisories/new)

I will respond as soon as possible and work with you to address the issue.

## Security Considerations

### User Allowlist

This bot is designed as a **personal assistant** and relies on a Telegram user ID allowlist (`ALLOWED_USER_IDS`) as its primary security boundary. Only users whose IDs are listed can interact with the bot.

- Keep your `ALLOWED_USER_IDS` private and only add trusted users.
- Telegram user IDs are assigned by Telegram and cannot be spoofed.

### The `/exec` Command

The `/exec` command executes **arbitrary shell commands** on the host machine. While it is protected by the user allowlist, anyone with access can run any command with the bot process's permissions.

- Only grant access to users you fully trust.
- Consider running the bot with a least-privilege user account.
- Do **not** run the bot as root.

### Environment Variables

Sensitive configuration (bot token, user IDs) is stored in the `.env` file. Never commit this file or share it publicly.

### Claude Agent SDK

The bot spawns Claude Agent SDK subprocesses with `bypassPermissions` mode. Claude can read/write files and execute commands on the host. This is intentional for a personal assistant but means:

- The bot should only run on machines you own and trust.
- Do not expose the bot token publicly, as anyone with the token can attempt to message the bot.
