#!/bin/bash
# After the repository is updated (the mainframe's scripts/update.sh pulls main), bring the school
# up to date: dependencies, tests, restart, health check.
#   bash school/deploy/update.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$DIR"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null
npm test >/dev/null 2>&1 || { echo 'Тесты школы не прошли, сервис не перезапускаю' >&2; npm test 2>&1 | tail -30 >&2; exit 1; }
grep -qE '^BOT_TOKEN=.+' .env 2>/dev/null || { echo 'Код обновлён. BOT_TOKEN в .env пока пуст, школа не запущена.'; exit 0; }
systemctl restart ai-school 2>/dev/null || sudo -n systemctl restart ai-school
port="$(grep -E '^PORT=' .env | cut -d= -f2)"; port="${port:-7790}"
for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:$port/health" >/dev/null 2>&1; then echo "Школа работает: $(git rev-parse --short HEAD)"; exit 0; fi
  sleep 1
done
echo 'Школа не ответила на /health, смотри data/school.log' >&2
tail -20 data/school.log >&2 || true
exit 1
