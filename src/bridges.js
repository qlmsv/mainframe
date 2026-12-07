// The computer's bridges: the MCP servers from mcp.json that live on this machine's loopback
// (http://127.0.0.1:PORT/..., forwarded from the Mac by the SSH tunnel). Kai 7.12.2026: nothing
// knocks on the Mac in the background. The bridges are checked only when a session needs the Mac
// (agent.js), so the model hears what is down instead of waiting on dead tools; the pult shows the
// result of the last such check.
import { portOpen } from './sys.js';
import { addLog } from './db.js';
import { readMcpConfig } from './mcp.js';

const state = new Map(); // name -> { port, up, downSince, checkedAt }
const BRIDGE_NAME = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i;
const eligibleName = (name) => name.length <= 64 && BRIDGE_NAME.test(name);
const portNumber = (value) => {
  if (!/^\d{1,5}$/.test(String(value))) return null;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : null;
};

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

// One TCP check of every bridge, now. Called before a session that needs the Mac.
export async function checkBridges() {
  const ports = bridgePorts();
  for (const name of state.keys()) if (!Object.hasOwn(ports, name)) state.delete(name);
  await Promise.all(Object.entries(ports).map(async ([name, port]) => {
    const up = await portOpen(port, { timeout: 2500 });
    const was = state.get(name);
    const s = was?.port === port ? was : { port, up: null, downSince: null };
    if (up && s.up === false) addLog('system', `Мост ${name} снова отвечает`);
    Object.assign(s, { up, downSince: up ? null : s.downSince || Date.now(), checkedAt: Date.now() });
    state.set(name, s);
  }));
}

// Names of bridges known to be down right now (after at least one check).
export const bridgesDown = () => [...state].filter(([, s]) => s.up === false).map(([n]) => n);
export const bridgeStates = () => Object.fromEntries([...state].map(([n, s]) => [n, { port: s.port, up: s.up, downSince: s.downSince, checkedAt: s.checkedAt }]));
