// Watchdog for the computer's bridges: the MCP servers from mcp.json that live on this machine's
// loopback (http://127.0.0.1:PORT/..., forwarded from the Mac by the SSH tunnel). Every minute a TCP
// check; a bridge that is down gets one restart attempt over SSH every 10 minutes (its launchd agent
// on the Mac, or the tunnel when the bridge answers on the Mac but not here); after BRIDGE_ALERT_MIN
// minutes in the daytime the owner gets one message per outage. Sessions that need the Mac get a
// short line about what is down, so the model says so instead of waiting on dead tools.
import net from 'node:net';
import { execFile } from 'node:child_process';
import { config } from './config.js';
import { kvGet, kvSet, addLog } from './db.js';
import { readMcpConfig } from './mcp.js';
import { logged } from './oops.js';

const DAY_HOURS = [9, 22];
const REPAIR_EVERY_MS = 10 * 60000;
const state = new Map(); // name -> { port, up, downSince, lastRepair }
const BRIDGE_NAME = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i;
const eligibleName = (name) => name.length <= 64 && BRIDGE_NAME.test(name);
const portNumber = (value) => {
  if (!/^\d{1,5}$/.test(String(value))) return null;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : null;
};
const macPort = () => portNumber(process.env.MAC_SSH_PORT || 2222);

export function bridgePorts(servers = readMcpConfig()) {
  const out = [];
  for (const [name, s] of Object.entries(servers)) {
    if (!eligibleName(name) || s?.disabled || typeof s?.url !== 'string') continue;
    // Match the original spelling to require an explicit port and actual loopback authority.
    const match = /^https?:\/\/(?:127\.0\.0\.1|localhost):(\d{1,5})(?:[/?#]|$)/i.exec(s.url);
    const port = match && portNumber(match[1]);
    if (!port) continue;
    try {
      const url = new URL(s.url);
      if (!url.username && !url.password && ['127.0.0.1', 'localhost'].includes(url.hostname)) out.push([name, port]);
    } catch { /* Ignore invalid configuration. */ }
  }
  return Object.fromEntries(out);
}

const probe = (port, signal) => new Promise((res) => {
  if (!port || signal.aborted) return res(false);
  const socket = net.connect({ host: '127.0.0.1', port });
  const end = (up) => { signal.removeEventListener('abort', abort); socket.destroy(); res(up); };
  const abort = () => end(false);
  signal.addEventListener('abort', abort, { once: true });
  socket.setTimeout(2500, () => end(false));
  socket.once('connect', () => end(true));
  socket.once('error', () => end(false));
  socket.once('close', () => end(false));
});

function macSsh(port) {
  const user = process.env.MAC_USER || process.env.USER;
  if (!port || !user || !/^[a-z0-9_][a-z0-9_.-]{0,63}$/i.test(user)) return null;
  return [
    '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-i', process.env.MAC_SSH_KEY || `${process.env.HOME}/.ssh/to_mac`,
    '-p', String(port), `${user}@127.0.0.1`,
  ];
}
const sh = (args, signal) => new Promise((res) => execFile('ssh', args, { timeout: 25000, signal },
  (e, out, err) => res({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '') })));

// One restart attempt: only a matching, unambiguous launchd label on the forwarded Mac.
async function repair(name, port, busyMac, signal) {
  const sshPort = macPort();
  const ssh = macSsh(sshPort);
  if (!eligibleName(name) || !portNumber(port) || !ssh || !(await probe(sshPort, signal))) return 'mac-off';
  // Name has been narrowed to a single safe token; awk uses literal suffix comparisons.
  const script = `
if nc -z -G 2 127.0.0.1 '${port}' 2>/dev/null; then echo up-on-mac; exit 0; fi
L=$(launchctl list | awk -v name='${name}' '
  BEGIN { name = tolower(name) }
  $3 ~ /^[a-zA-Z0-9_.-]+$/ {
    label = tolower($3)
    if (label ~ /(^|[._-])(mainframe|bridge|mcp)([._-]|$)/ &&
        (label == name || (length(label) > length(name) &&
         substr(label, length(label) - length(name), 1) ~ /[._-]/ &&
         substr(label, length(label) - length(name) + 1) == name))) {
      found = $3
      count++
    }
  }
  END { if (count == 1) print found }
')
if [ -n "$L" ]; then launchctl kickstart -k "gui/$(id -u)/$L" && echo "restarted:$L"; else echo no-unique-agent; fi`;
  const r = await sh([...ssh, script], signal);
  // Restart the tunnel only on the explicit probe response, and not while a session needs it.
  if (r.ok && r.out === 'up-on-mac' && !signal.aborted && !busyMac()) {
    const t = await sh([...ssh, `
T=$(launchctl list | awk '
  $3 ~ /^[a-zA-Z0-9_.-]+$/ && tolower($3) ~ /(^|[._-])(mainframe|mf)[._-].*tunnel$/ { found = $3; count++ }
  END { if (count == 1) print found }
')
if [ -n "$T" ]; then
  (sleep 2; launchctl kickstart -k "gui/$(id -u)/$T") </dev/null >/dev/null 2>&1 &
  echo "tunnel:$T"
else echo no-unique-tunnel; fi`], signal);
    return `туннель ${t.out || t.err.slice(0, 80)}`;
  }
  return r.out || r.err.slice(0, 120);
}

let watcher = null;
export function watchBridges({ notify, busyMac = () => false } = {}) {
  if (watcher || !config.bridges.watch) return;
  const controller = new AbortController();
  const { signal } = controller;
  let running = false;
  const tick = async () => {
    if (running || signal.aborted) return;
    running = true;
    try {
      const ports = bridgePorts();
      for (const name of state.keys()) if (!Object.hasOwn(ports, name)) state.delete(name);
      const h = new Date().getHours();
      const day = h >= DAY_HOURS[0] && h < DAY_HOURS[1];
      const told = new Map(Object.entries(kvGet('bridges_told', {}) || {}).filter(([name]) => Object.hasOwn(ports, name)));
      let macUp;
      for (const [name, port] of Object.entries(ports)) {
        let s = state.get(name);
        if (s?.port !== port) {
          s = { port, up: null, downSince: null, lastRepair: 0 };
          state.set(name, s);
        }
        const up = await probe(port, signal);
        if (signal.aborted) return;
        if (up) {
          if (s.up === false) addLog('system', `Мост ${name} снова отвечает`);
          if (told.delete(name)) notify?.(`✅ Мост ${name} снова на связи.`);
          Object.assign(s, { up: true, downSince: null });
          continue;
        }
        if (s.up !== false) s.downSince = Date.now();
        s.up = false;
        if (config.bridges.repair && Date.now() - s.lastRepair > REPAIR_EVERY_MS) {
          s.lastRepair = Date.now();
          repair(name, port, busyMac, signal).then((r) => {
            if (!signal.aborted && r !== 'mac-off') addLog('system', `Мост ${name} (порт ${port}) не отвечал, попытка поднять: ${r}`);
          }).catch(logged('Мосты: починка'));
        }
        // Whole-Mac outages are handled by alerts.js, not by individual bridge alerts.
        macUp ??= await probe(macPort(), signal);
        if (signal.aborted) return;
        if (macUp && day && !told.has(name) && Date.now() - s.downSince > config.bridges.alertMin * 60000) {
          told.set(name, Date.now());
          notify?.(`⚠️ Мост <b>${name}</b> на Mac не отвечает ${Math.round((Date.now() - s.downSince) / 60000)} мин, перезапуск не помог. Задачи с ним скажут, что он недоступен.`);
        }
      }
      kvSet('bridges_told', Object.fromEntries(told));
    } finally {
      running = false;
    }
  };
  const check = () => tick().catch(logged('Мосты: проверка', 'error'));
  watcher = { controller, timer: setInterval(check, 60000).unref() };
  check();
}

export function stopBridges() {
  if (!watcher) return;
  clearInterval(watcher.timer);
  watcher.controller.abort();
  watcher = null;
}

// Names of bridges known to be down right now (after at least one check).
export const bridgesDown = () => [...state].filter(([, s]) => s.up === false).map(([n]) => n);
export const bridgeStates = () => Object.fromEntries([...state].map(([n, s]) => [n, { port: s.port, up: s.up, downSince: s.downSince }]));
