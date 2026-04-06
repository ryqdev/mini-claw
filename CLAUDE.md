# Claude Code Memory

## Workflow
- After each code change, automatically run `git commit` + `git push` without waiting for user reminder
- Commit messages in English, following Conventional Commits (feat / fix / docs / refactor / chore, etc.)
- Pass commit messages via HEREDOC, appending `Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>`
