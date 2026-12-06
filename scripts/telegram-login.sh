#!/bin/bash
# Вход в Telegram-аккаунт для экспериментов. Нужны TELEGRAM_API_ID и TELEGRAM_API_HASH в .env.
# Генератор telegram-mcp покажет QR-код и выдаст строку сессии. Скрипт сам перенесёт её в .env мейнфрейма.
set -e
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
read_setting() {
  node -e '
    try { process.loadEnvFile(".env"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    process.stdout.write(process.env[process.argv[1]] || "");
  ' "$1"
}
TELEGRAM_API_ID=$(read_setting TELEGRAM_API_ID)
TELEGRAM_API_HASH=$(read_setting TELEGRAM_API_HASH)
export TELEGRAM_API_ID TELEGRAM_API_HASH
if [ -z "$TELEGRAM_API_ID" ] || [ -z "$TELEGRAM_API_HASH" ]; then
  echo "Сначала впиши TELEGRAM_API_ID и TELEGRAM_API_HASH в .env (их выдают на https://my.telegram.org/apps)"
  exit 1
fi

echo "Как отвечать:"
echo "  • Account label: просто Enter"
echo "  • Метод входа: Enter (QR-код)"
echo "  • Telegram на телефоне: Настройки → Устройства → Подключить устройство, отсканируй QR"
echo "  • Если есть облачный пароль, введи его"
echo "  • «update your .env file?»: y"
echo

cd vendor/telegram-mcp
# The generator only updates an existing .env, so give it an empty one to write into.
: > .env
chmod 600 .env
uv run session_string_generator.py --qr || true

# The generator writes into its own folder's .env; move the string into ours.
SESSION=$(node -e '
  const { parseEnv } = require("node:util");
  const { readFileSync } = require("node:fs");
  process.stdout.write(parseEnv(readFileSync(".env", "utf8")).TELEGRAM_SESSION_STRING || "");
')
rm -f .env
cd "$ROOT"
if [ -n "$SESSION" ]; then
  MF_NEW_SESSION="$SESSION" node --input-type=module -e '
    import { writeEnv } from "./src/env.js";
    writeEnv({ TELEGRAM_SESSION_STRING: process.env.MF_NEW_SESSION });
  '
  echo
  echo "✅ Строка сессии сохранена в .env мейнфрейма. Перезапусти мейнфрейм."
else
  echo
  echo "Строка сессии не сохранилась. Если генератор её напечатал, впиши вручную в .env: TELEGRAM_SESSION_STRING=..."
fi
