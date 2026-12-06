// @ts-check
// "I am alive" for an outside watcher (healthchecks.io, Uptime Kuma push, Better Stack heartbeat):
// when the whole server or the process is down, the bot cannot say so itself. HEARTBEAT_URL gets a GET
// every 5 minutes while the process runs and the database takes writes; on a broken database it gets
// `<url>/fail` (the healthchecks.io convention) so the alert comes at once. No URL: nothing happens.
import { config } from './config.js';
import { get } from './db.js';
import { report } from './oops.js';

const EVERY_MS = 5 * 60000;

async function beat(url) {
  let ok = true;
  try { get('SELECT 1 AS ok'); } catch { ok = false; }
  const target = ok ? url : `${url.replace(/\/$/, '')}/fail`;
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) report('Пинг живости', new Error(`HTTP ${res.status}`));
  } catch (e) { report('Пинг живости', e); }
}

/** Starts the pings; returns a stop function. */
export function startHeartbeat(url = config.heartbeatUrl) {
  if (!url) return () => {};
  beat(url);
  const timer = setInterval(() => beat(url), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
