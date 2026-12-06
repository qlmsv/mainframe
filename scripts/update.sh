#!/bin/bash
# Default: stage origin/main and verify it without touching the live service.
# --apply: explicitly activate a verified fast-forward in a standard systemd checkout.
set -euo pipefail
umask 077
apply=0
case "${1:-}" in
  ''|--check) ;;
  --apply) apply=1 ;;
  -h|--help) echo "bash scripts/update.sh [--check|--apply]"; exit 0 ;;
  *) echo 'Использование: bash scripts/update.sh [--check|--apply]' >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo 'Ожидается один режим обновления' >&2; exit 2; }
die() { printf '%s\n' "$*" >&2; exit 1; }
say() { printf '\n▸ %s\n' "$*"; }

DIR="$(cd "${MAINFRAME_DIR:-$(dirname "$0")/..}" && pwd -P)"
SERVICE="${MAINFRAME_SERVICE:-mainframe}"
SOURCE="${MAINFRAME_UPDATE_SOURCE:-origin}"
[[ "$SOURCE" != -* ]] || { echo "Неверный источник обновления" >&2; exit 2; }
cd "$DIR"
git_dir="$(git rev-parse --absolute-git-dir 2>/dev/null)" || die 'Обновление работает только из клона Git'
[ "$(git rev-parse --show-toplevel)" = "$DIR" ] || die 'Укажи корень установки Mainframe'
node_bin="$(command -v node)"
npm_bin="$(command -v npm)"
old="$(git rev-parse --verify HEAD)"
stage=''
armed=0
target=''
health=''
port=''
# Plain systemctl first: inside the service sudo is off (NoNewPrivileges) and polkit allows
# start/stop/restart of this unit; over SSH an admin falls back to sudo.
service_cmd() { systemctl "$1" "$SERVICE" 2>/dev/null || sudo -n systemctl "$1" "$SERVICE"; }
service_pid() { systemctl show "$SERVICE" --property=MainPID --value; }
live_health() { env -i PATH="$PATH" "$node_bin" "$health" "$port" "$@"; }
wait_healthy() {
  local attempts pid previous=''
  for attempts in {1..25}; do
    pid="$(service_pid)" || return 1
    if [ "$pid" != 0 ] && [ -n "$pid" ] && systemctl is-active --quiet "$SERVICE" && live_health >/dev/null 2>&1; then
      [ "$pid" != "$previous" ] || return 0
      previous="$pid"
    else
      previous=''
    fi
    sleep 1
  done
  return 1
}
clean_main() {
  [ "$(git symbolic-ref --short HEAD)" = main ] && [ "$(git rev-parse HEAD)" = "$old" ] &&
    [ -z "$(git status --porcelain --untracked-files=no)" ]
}
rollback() {
  say 'Проверка обновления не прошла. Возвращаю предыдущий код и зависимости'
  service_cmd stop || return 1
  local head
  head="$(git rev-parse HEAD)" || return 1
  if [ "$head" = "$target" ] && [ "$head" != "$old" ]; then
    [ -z "$(git status --porcelain --untracked-files=no)" ] || return 1
    git -c core.hooksPath=/dev/null switch --no-overwrite-ignore -C main "$old" || return 1
  elif [ "$head" != "$old" ]; then
    return 1
  fi
  if [ -d "$stage/previous-node_modules" ]; then
    if [ -e node_modules ]; then mv node_modules "$stage/failed-node_modules" || return 1; fi
    mv "$stage/previous-node_modules" node_modules || return 1
  fi
  service_cmd start && wait_healthy
}
on_exit() {
  local rc=$?
  trap - EXIT
  if [ "$armed" = 1 ]; then
    trap '' INT TERM
    if rollback; then
      echo 'Предыдущая версия снова отвечает. Данные не копировались и не откатывались.' >&2
    else
      printf 'Не удалось подтвердить откат. Без следующих попыток автоматически. Рабочие файлы обновления: %s\n' "$stage" >&2
      exit 1
    fi
  fi
  if [ -n "$stage" ]; then rm -rf -- "$stage"; fi
  exit "$rc"
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ "$apply" = 1 ]; then
  [ -d /run/systemd/system ] && command -v flock >/dev/null || die 'Для --apply нужна стандартная установка Linux с systemd и flock'
  [[ "$SERVICE" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]] || die 'Неверное имя службы'
  [ "$git_dir" = "$DIR/.git" ] && [ ! -L "$git_dir" ] || die 'Для --apply нужен основной клон с обычным каталогом .git'
  [ -d node_modules ] && [ ! -L node_modules ] || die 'Нет стандартного каталога node_modules'
  # Moving staged dependency directories should be rename-only, never a live copy.
  "$node_bin" --input-type=module -e 'import fs from "node:fs"; const dev = fs.statSync(".").dev; if ([ ".git", "node_modules" ].some((p) => fs.statSync(p).dev !== dev)) process.exit(1)' ||
    die 'Каталоги установки и зависимостей должны находиться на одном разделе'
  exec 9>"$git_dir/mainframe-update.lock"
  flock -n 9 || die 'Уже идёт другое обновление'
  clean_main || die 'Обновляю только чистую ветку main; локальные изменения сохранены'
  [ "$(systemctl show "$SERVICE" --property=WorkingDirectory --value)" = "$DIR" ] || die 'Служба запущена из другого каталога'
  [ "$(systemctl show "$SERVICE" --property=User --value)" = "$(id -un)" ] || die 'Запусти обновление от пользователя службы'
  exec_start="$(systemctl show "$SERVICE" --property=ExecStart --value)"
  service_node="$(printf '%s' "$exec_start" | sed -n 's/^{ path=\([^ ;]*\) ;.*/\1/p')"
  [ -x "$service_node" ] && [ "$service_node" -ef "$node_bin" ] && [[ "$exec_start" == *"$DIR/src/index.js ;"* ]] ||
    die 'ExecStart службы нестандартный или использует другой Node.js'
fi

say 'Получаю актуальный main'
# Fetch without sharing FETCH_HEAD with another release check or git pull.
# ls-remote can only return the one exact branch requested below.
target="$(git ls-remote --exit-code "$SOURCE" refs/heads/main | cut -f1)"
[[ "$target" =~ ^[0-9a-f]{40}([0-9a-f]{24})?$ ]] || die 'Не удалось определить коммит main'
git -c fetch.writeCommitGraph=false fetch --no-write-fetch-head --no-tags --no-auto-maintenance "$SOURCE" "$target"
git cat-file -e "$target^{commit}" || die 'Не удалось получить коммит main'
git merge-base --is-ancestor "$old" "$target" || die 'main разошёлся с сервером: автоматическое применение остановлено'
[ -z "$(git ls-tree --name-only "$target" -- .env .release-scratch data mcp.json node_modules personal vendor)" ] ||
  die 'main затрагивает личные настройки, данные или временные каталоги; обновление остановлено'
stage="$(mktemp -d "$git_dir/mainframe-release.XXXXXXXX")"

say "Проверяю ${target:0:12} в отдельном каталоге"
git archive "$target" | tar -xf - -C "$stage"
(
  cd "$stage"
  mkdir -p .release-scratch/{home,data}
  scratch="$(pwd -P)/.release-scratch"
  env -i PATH="$PATH" HOME="$scratch/home" "$npm_bin" ci --no-audit --no-fund
  env -i PATH="$PATH" HOME="$scratch/home" "$npm_bin" run check
  env -i PATH="$PATH" HOME="$scratch/home" DATA_DIR="$scratch/data" "$node_bin" scripts/release-smoke.mjs
)
[ "$apply" = 1 ] || { say 'Проверки прошли; рабочий сервис не трогал'; exit 0; }
[ "$target" != "$old" ] || { say 'Рабочая папка на этом коммите; службу не перезапускал'; exit 0; }

# Check only localhost. Never source .env as shell code or print its contents.
port="${MAINFRAME_PORT:-$(env -i "$node_bin" --input-type=module -e 'import fs from "node:fs"; if (fs.existsSync(".env")) process.loadEnvFile(".env"); console.log(process.env.PORT || "7777")')}"
health="$stage/scripts/release-health.mjs"
clean_main || die 'Ветка изменилась во время проверок; ничего не применено'
systemctl is-active --quiet "$SERVICE" && live_health --idle || die 'Служба не отвечает или выполняет задачи. Обновление не применено'
say "Устанавливаю ${target:0:12} и проверяю запуск службы"
armed=1
if ! service_cmd stop; then
  armed=0
  die 'Не удалось остановить службу, код не менялся'
fi
git -c core.hooksPath=/dev/null merge --ff-only --no-overwrite-ignore "$target"
mv node_modules "$stage/previous-node_modules"
mv "$stage/node_modules" node_modules
service_cmd start
wait_healthy || die 'Новая версия не ответила стабильно'
armed=0
say "Готово: ${target:0:12}, пульт и API отвечают"
