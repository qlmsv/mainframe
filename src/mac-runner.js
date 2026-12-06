// Projects that live on the owner's Mac (server mode) and whether the Mac answers.
// Split out of agent.js (6.12.2026).
import net from 'node:net';
import { config } from './config.js';

export const isMacProject = (cwd) => Boolean(config.macRunner) && !config.serverDirs.some((d) => cwd === d || String(cwd || '').startsWith(`${d}/`));
// The Mac answers only when its SSH banner comes back: after a network change the server can still
// hold the old tunnel, which takes the connection and then drops or stalls it.
export function macOnline() {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port: config.macSshPort });
    let over = false;
    const done = (ok) => { if (!over) { over = true; sock.destroy(); resolve(ok); } };
    sock.setTimeout(5000, () => done(false));
    sock.once('data', (d) => done(/^SSH-/.test(String(d))));
    sock.once('error', () => done(false));
    sock.once('close', () => done(false));
  });
}
