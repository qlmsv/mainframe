#!/bin/bash
# Runs the Claude Code CLI on the owner's Mac for projects whose files live there (the server only
# has an empty folder at the same path). The Agent SDK talks to it over stdin/stdout, which SSH
# carries as is. The Mac reads its own Claude token from the mainframe .env, so it never
# appears on a command line. Server-side services the session needs (Telegram MCP on 8765) reach the
# Mac through its own tunnel (the mf-tunnel launch agent, -L), so concurrent sessions do not fight over a port.
# Values come from the server .env (the SDK passes its environment through): MAC_USER, and on
# a standard install the Mac side lives in ~/.mainframe-mac (scripts/install-mac.sh).
MAC_USER=${MAC_USER:?MAC_USER не задан в .env}
MAC_CLAUDE=${MAC_CLAUDE:-\$HOME/.mainframe-mac/claude}
MAC_ENV_FILE=${MAC_ENV_FILE:-\$HOME/.mainframe-mac/.env}
q() { printf '%q' "$1"; }
cmd="cd $(q "$PWD") || exit 97;"
cmd+=' export PATH=/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin;'
# Another model provider (MODEL_PROVIDER, see src/models.js): its address and key come with the
# session, and the Mac's Claude token is not used. Otherwise the Mac signs in to Claude as before.
if [ -z "${ANTHROPIC_BASE_URL:-}" ]; then
  cmd+=" T=\$(grep '^CLAUDE_CODE_OAUTH_TOKEN=' $MAC_ENV_FILE | cut -d= -f2-); [ -n \"\$T\" ] && export CLAUDE_CODE_OAUTH_TOKEN=\$T;"
else
  cmd+=" unset CLAUDE_CODE_OAUTH_TOKEN; export ANTHROPIC_API_KEY=$(q "${ANTHROPIC_API_KEY:-}");"
fi
# Keys that mcp.json names as ${VAR} (Claude Code fills them in from its environment): read from the
# Mac's own .env, so their values never travel on a command line.
for k in $(grep -o '\${[A-Z][A-Z0-9_]*}' "${MCP_CONFIG:-$(dirname "$0")/../mcp.json}" 2>/dev/null | tr -d '${}' | sort -u); do
  cmd+=" V=\$(grep '^$k=' $MAC_ENV_FILE | cut -d= -f2-); [ -n \"\$V\" ] && export $k=\$V;"
done
for k in $(compgen -e); do
  case $k in
    CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY) ;;
    API_TIMEOUT_MS|ENABLE_CLAUDEAI_MCP_SERVERS) cmd+=" export $k=$(q "${!k}");" ;;
    MAC_*) ;;
    CLAUDE_*|ANTHROPIC_*|MCP_*|DISABLE_*|MAX_THINKING_TOKENS) cmd+=" export $k=$(q "${!k}");" ;;
  esac
done
# Background agents are cut after 10 minutes without it (audit 27.11.2026): never empty on the Mac.
cmd+=" export CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS=${CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS:-14400000};"
cmd+=" export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=${CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS:-14400000};"
cmd+=" exec $MAC_CLAUDE"
for a in "$@"; do cmd+=" $(q "$a")"; done
# After a network change the Mac's tunnel needs up to a minute to come back: wait for its SSH banner
# instead of failing the task at once.
for _ in $(seq 1 36); do
  b=$(timeout 4 bash -c 'exec 3<>/dev/tcp/127.0.0.1/2222 && head -c 4 <&3' 2>/dev/null) || b=
  [ "$b" = "SSH-" ] && break
  sleep 5
done
exec ssh -p 2222 -i "$HOME/.ssh/to_mac" -T -o BatchMode=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=3 \
  -o ExitOnForwardFailure=no -o LogLevel=ERROR "$MAC_USER@127.0.0.1" "$cmd"
