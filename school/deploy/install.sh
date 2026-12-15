#!/bin/bash
# One-time setup on the server, run over SSH by an admin (needs sudo):
#   bash school/deploy/install.sh school.13-212-219-220.sslip.io
# Creates .env from the example, the systemd unit, and a Caddy site for the Mini App.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
HOST_NAME="${1:?Укажи домен Mini App, например school.13-212-219-220.sslip.io}"
cd "$DIR"
mkdir -p data
[ -f .env ] || { cp .env.example .env; chmod 600 .env; sed -i "s#^PUBLIC_URL=.*#PUBLIC_URL=https://$HOST_NAME#" .env; echo "Создан $DIR/.env"; }
npm ci --omit=dev --ignore-scripts --no-audit --no-fund

sed "s#__DIR__#$DIR#g" deploy/ai-school.service | sudo tee /etc/systemd/system/ai-school.service >/dev/null
# Restart from the service user without sudo, like the mainframe's own rule.
sudo tee /etc/polkit-1/rules.d/51-ai-school.rules >/dev/null <<'RULE'
polkit.addRule(function(action, subject) {
  if (action.id == "org.freedesktop.systemd1.manage-units" && action.lookup("unit") == "ai-school.service" &&
      subject.user == "ubuntu" && ["start", "stop", "restart"].indexOf(action.lookup("verb")) >= 0) {
    return polkit.Result.YES;
  }
});
RULE
sudo systemctl daemon-reload
sudo systemctl enable ai-school >/dev/null

if ! grep -q "^$HOST_NAME " /etc/caddy/Caddyfile; then
  port="$(grep -E '^PORT=' .env | cut -d= -f2)"; port="${port:-7790}"
  sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-school
  printf '\n%s {\n  encode gzip\n  reverse_proxy 127.0.0.1:%s\n}\n' "$HOST_NAME" "$port" | sudo tee -a /etc/caddy/Caddyfile >/dev/null
  if ! sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
    sudo cp /etc/caddy/Caddyfile.before-school /etc/caddy/Caddyfile
    echo 'Caddyfile не прошёл проверку, вернул прежний' >&2; exit 1
  fi
  sudo systemctl reload caddy
  echo "Caddy: https://$HOST_NAME"
fi
if grep -qE '^BOT_TOKEN=.+' .env; then sudo systemctl restart ai-school && echo 'Школа запущена'; else echo "Впиши BOT_TOKEN в $DIR/.env и запусти: sudo systemctl start ai-school"; fi
