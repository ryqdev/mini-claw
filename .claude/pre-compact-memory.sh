#!/bin/bash
# Pre-compact memory hook: extract key user info and save to CLAUDE.md before context compression

MEMORY_FILE="CLAUDE.md"

# Read PreCompact JSON from stdin
input=$(cat)

# Try to get transcript_path from the JSON payload
transcript_path=$(echo "$input" | python3 -c "
import json, sys
try:
    d = json.load(sys.stdin)
    print(d.get('transcript_path', ''))
except:
    print('')
" 2>/dev/null || echo "")

if [ -z "$transcript_path" ] || [ ! -f "$transcript_path" ]; then
    exit 0
fi

# Check Anthropic API key
if [ -z "${ANTHROPIC_API_KEY:-}" ]; then
    exit 0
fi

# Read last portion of transcript
content=$(tail -c 6000 "$transcript_path" | python3 -c "
import sys, json
print(json.dumps(sys.stdin.read()))
" 2>/dev/null || echo '""')

if [ "$content" = '""' ]; then
    exit 0
fi

# Call Anthropic API to extract memories
response=$(curl -sf https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d "{
    \"model\": \"claude-haiku-4-5\",
    \"max_tokens\": 512,
    \"messages\": [{
      \"role\": \"user\",
      \"content\": \"从以下 Claude Code 对话记录中，提取关于用户的重要信息（工作习惯、偏好、项目约定、个人事实等），以简洁的 Markdown bullet 格式输出。只输出值得长期记忆的内容。如果没有值得记录的新信息，只输出：无。\\n\\n对话记录：\\n$content\"
    }]
  }" 2>/dev/null || echo "")

if [ -z "$response" ]; then
    exit 0
fi

memories=$(echo "$response" | python3 -c "
import json, sys
try:
    d = json.load(sys.stdin)
    print(d['content'][0]['text'].strip())
except:
    print('')
" 2>/dev/null || echo "")

if [ -z "$memories" ] || [ "$memories" = "无" ]; then
    exit 0
fi

# Append new memories to CLAUDE.md
date=$(date +%Y-%m-%d)
{
    echo ""
    echo "## 自动记录 ($date)"
    echo "$memories"
} >> "$MEMORY_FILE"
