#!/bin/zsh
# Saves a `claude setup-token` token into the mainframe .env without showing it, and checks it.
# Paste the token (it may span several lines), then press Enter on an empty line.
ROOT="$(cd "$(dirname "$0")/.." && pwd)" || exit 1
echo "Вставь токен (⌘V) и нажми Enter два раза:"
T=""
while IFS= read -rs line; do [[ -z $line ]] && break; T+=$line; done
T=$(printf '%s' "$T" | tr -d '[:space:]│|')
if [[ $T != *sk-ant-oat01-* ]]; then echo "Это не похоже на токен Claude."; exit 1; fi
T=${T#*sk-ant-oat01-}
T="sk-ant-oat01-${T%%[^A-Za-z0-9_-]*}"
if [[ ${#T} -lt 90 ]]; then echo "Это не похоже на токен (длина ${#T}). Скопируй его целиком и запусти ещё раз."; exit 1; fi
(
  cd "$ROOT" || exit 1
  MF_NEW_CLAUDE_TOKEN="$T" node --input-type=module -e '
    import { writeEnv } from "./src/env.js";
    writeEnv({ CLAUDE_CODE_OAUTH_TOKEN: process.env.MF_NEW_CLAUDE_TOKEN });
  '
) || exit 1
echo "Записал. Проверяю…"
ARCH=$(node -p 'process.arch') || exit 1
PLATFORM=$(node -p 'process.platform') || exit 1
CLAUDE="$ROOT/node_modules/@anthropic-ai/claude-agent-sdk-$PLATFORM-$ARCH/claude"
[[ -x "$CLAUDE" ]] || CLAUDE="claude"
cd /tmp || exit 1
if CLAUDE_CODE_OAUTH_TOKEN="$T" "$CLAUDE" -p "Ответь одним словом: работает" < /dev/null 2>/dev/null | grep -qi работает; then
  echo "✅ Токен работает"
else
  echo "❌ Не удалось проверить токен Claude. Проверь, установлен ли Claude Code, или запусти claude setup-token ещё раз."
fi
