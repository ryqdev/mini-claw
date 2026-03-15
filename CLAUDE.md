# Claude Code Memory

## 工作习惯
- 每次修改代码后，自动执行 `git commit` + `git push`，无需用户单独提醒
- commit message 使用英文，遵循 Conventional Commits 规范（feat / fix / docs / refactor / chore 等）
- 使用 HEREDOC 方式传递 commit message，末尾附上 `Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>`
