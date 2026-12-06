// The Mac's SSH tunnel can go stale: after sleep or a network change the server still holds the
// forwarded ports, nothing answers behind them, and the Mac cannot bind them again. Every 30 seconds
// check that the Mac's SSH banner comes back on the forwarded port; after two bad checks in a row drop
// the stale server-side session so the Mac's tunnel reconnects by itself.
import net from 'node:net';
import { addLog } from './db.js';

const PORT = 2222;

// 'ok': an SSH banner came; 'silent': the port takes the connection but no banner comes (it stalls or
// is dropped, the stale tunnel's sign); 'closed': nothing listens, no tunnel at all.
function probe() {
  return new Promise((res) => {
    const s = net.connect({ host: '127.0.0.1', port: PORT });
    let done = false;
    const end = (v) => { if (!done) { done = true; s.destroy(); res(v); } };
    s.setTimeout(8000, () => end('silent'));
    s.once('data', (d) => end(/^SSH-/.test(String(d)) ? 'ok' : 'silent'));
    s.once('error', (e) => end(e.code === 'ECONNREFUSED' ? 'closed' : 'silent'));
    s.once('close', () => end('silent'));
  });
}

export function watchMacTunnel() {
  let silent = 0, reported = false;
  setInterval(async () => {
    const st = await probe();
    if (st !== 'silent') { silent = 0; reported = false; return; }
    if (++silent < 2) return;
    silent = 0;
    if (reported) return;
    reported = true;
    addLog('error', `Туннель Mac не отвечает больше минуты (порт ${PORT}); проверь или перезапусти подключение на Mac`);
  }, 30000).unref();
}
