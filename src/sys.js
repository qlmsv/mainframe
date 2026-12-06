// @ts-check
// Small system helpers shared by the bridge watchers and voice (they used to keep their own copies).
import net from 'node:net';
import { execFile } from 'node:child_process';

/**
 * True when something accepts a TCP connection on 127.0.0.1:port within `timeout` ms.
 * @param {number} port
 * @param {{ timeout?: number, signal?: AbortSignal }} [opts]
 * @returns {Promise<boolean>}
 */
export function portOpen(port, { timeout = 2500, signal } = {}) {
  return new Promise((res) => {
    if (!port || signal?.aborted) return res(false);
    const socket = net.connect({ host: '127.0.0.1', port });
    let done = false;
    const abort = () => end(false);
    const end = (up) => {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', abort);
      socket.destroy();
      res(up);
    };
    signal?.addEventListener('abort', abort, { once: true });
    socket.setTimeout(timeout, () => end(false));
    socket.once('connect', () => end(true));
    socket.once('error', () => end(false));
    socket.once('close', () => end(false));
  });
}

/**
 * Runs a program without a shell. Never rejects.
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ timeout?: number, signal?: AbortSignal, maxBuffer?: number }} [opts]
 * @returns {Promise<{ ok: boolean, out: string, err: string }>}
 */
export function run(cmd, args, { timeout = 25000, signal, maxBuffer = 4 << 20 } = {}) {
  return new Promise((res) => execFile(cmd, args, { timeout, signal, maxBuffer },
    (e, out, err) => res({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '') })));
}
