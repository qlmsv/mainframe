import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLocalHealth } from './release-health.mjs';

// Refuse to import the application from a production checkout. The staged tree comes from
// git archive, and a temporary HOME and data directory inside it are created by update.sh.
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const scratch = path.join(root, '.release-scratch');
assert.equal(process.env.HOME, path.join(scratch, 'home'));
assert.equal(process.env.DATA_DIR, path.join(scratch, 'data'));
assert.equal(fs.realpathSync(process.env.HOME), process.env.HOME);
assert.equal(fs.realpathSync(process.env.DATA_DIR), process.env.DATA_DIR);
assert.ok(!fs.existsSync(path.join(root, '.env')) && !fs.existsSync(path.join(root, 'personal')), 'Только в изолированном дереве без личных настроек');
Object.assign(process.env, {
  PORT: '0', HOST: '127.0.0.1', MAIL: 'off', TUNNEL: 'off', WHISPER_URL: 'off',
  MEMORY_SLEEP: '0', BRIDGE_WATCH: '0', WORKSPACE_DIR: path.join(scratch, 'workspace'),
});
// Import the real application entrypoint, not a second implementation of its HTTP shell.
// It binds to port 0 (a free port); only wait for the application's listen call.
const { Server } = await import('node:http');
const listen = Server.prototype.listen;
let getServer;
const listening = new Promise((resolve) => { getServer = resolve; });
Server.prototype.listen = function (...args) {
  const result = listen.apply(this, args);
  this.once('listening', () => getServer(this));
  return result;
};
const deadline = setTimeout(() => { console.error('Проверочный пульт не запустился за 15 секунд'); process.exit(1); }, 15000);
let server;
try {
  await import('../src/index.js');
  server = await listening;
  assert.equal(server.address()?.address, '127.0.0.1');
  assert.equal((await readLocalHealth(server.address().port, { idle: true })).running, 0);
  const marketing = await fetch(`http://127.0.0.1:${server.address().port}/api/mkt`, { headers:{ 'x-mf-client':'1' }, signal:AbortSignal.timeout(2500) });
  assert.equal(marketing.status, 200);
  const board = await marketing.json();
  assert.ok(Array.isArray(board.tasks) && Array.isArray(board.overview.groups) && Array.isArray(board.overview.launches));
  assert.match(board.overview.period, /^\d{4}-\d{2}$/);
  const rejected = await fetch(`http://127.0.0.1:${server.address().port}/api/state`, { signal: AbortSignal.timeout(2500) });
  assert.equal(rejected.status, 401);
  await rejected.body?.cancel();
} finally {
  Server.prototype.listen = listen;
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
clearTimeout(deadline);
console.log('Проверочный пульт запустился; /app, /api/state и очередь отвечают');
// The normal runtime owns recurring workers even after HTTP closes. They belong only to this process.
process.exit(0);
