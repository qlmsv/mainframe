import './_env.js';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

const { defaultProject, get, run } = await import('../src/db.js');
const { stopAll, resumeAll, scheduleAutoContinuation } = await import('../src/agent.js');
const { bridgePorts } = await import('../src/bridges.js');
const { queueSend, getSend, sendOnce, registerSender, stopOutbox } = await import('../src/outbox.js');

test('pause cancels a scheduled continuation and resume does not revive it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const project = defaultProject();
  const parent = Number(run("INSERT INTO runs(project_id, status, origin, prompt, started_at) VALUES (?, 'done', 'ui', 'fixture', 0)", project.id).lastInsertRowid);
  assert.equal(scheduleAutoContinuation(project.id, parent), true);
  stopAll();
  assert.equal(scheduleAutoContinuation(project.id, parent), false);
  resumeAll();
  t.mock.timers.tick(1600);
  assert.equal(get('SELECT COUNT(*) AS n FROM runs WHERE parent_run_id = ?', parent).n, 0);
});

test('bridge watchdog recognizes normal named loopback endpoints and skips non-bridges', () => {
  assert.deepEqual(bridgePorts({
    apple: { url: 'http://127.0.0.1:8801/mcp' },
    'work.browser': { url: 'https://localhost:443/mcp' },
    disabled: { url: 'http://localhost:8803/mcp', disabled: true },
    remote: { url: 'https://example.com:8804/mcp' },
    'not-configured': { url: 'http://localhost:65536/mcp' },
  }), { apple: 8801, 'work.browser': 443 });
});

test('shutdown drains an in-flight send without starting its still-pending neighbor', async () => {
  let finishSend;
  const active = sendOnce({ kind: 'fixture', channel: 'fixture', target: 'active', text: 'test' },
    () => new Promise((resolve) => { finishSend = resolve; }));
  let pendingStarted = false;
  registerSender('fixture', async () => { pendingStarted = true; return {}; });
  const pending = queueSend({ kind: 'fixture', channel: 'fixture', target: 'pending', text: 'test', delaySec: 60 });
  const stopped = stopOutbox();
  finishSend({ providerId: 42 });
  assert.deepEqual(await active, { providerId: 42 });
  await stopped;
  assert.equal(getSend(pending.id).status, 'pending');
  assert.equal(pendingStarted, false);
});

test('semantic worker is replaced after an IPC error and is reaped on shutdown', async (t) => {
  const children = [];
  class FixtureChild extends EventEmitter {
    constructor() { super(); this.killed = false; }
    send(message, callback) {
      queueMicrotask(() => {
        if (this === children[0]) this.emit('error', new Error('IPC closed'));
        else { callback(null); this.emit('message', { id: message.id, dims: [1, 384], data: Array(384).fill(0) }); }
      });
    }
    kill() {
      this.killed = true;
      queueMicrotask(() => { this.emit('exit', 0); this.emit('close', 0); });
    }
  }
  const stub = t.mock.method(childProcess, 'fork', () => {
    const child = new FixtureChild();
    children.push(child);
    return child;
  });
  syncBuiltinESMExports();
  try {
    const { semanticSearch, semanticWarm, stopSemantic } = await import('../src/semantic.js');
    await assert.rejects(semanticSearch('Первый запрос'), /IPC closed/);
    assert.deepEqual(await semanticSearch('Повторный запрос'), []);
    assert.equal(semanticWarm(), true);
    await stopSemantic();
    assert.equal(semanticWarm(), false);
    assert.deepEqual(await semanticSearch('После остановки'), []);
    assert.equal(children.length, 2);
    assert.ok(children.every((child) => child.killed));
  } finally {
    stub.mock.restore();
    syncBuiltinESMExports();
  }
});

test('SIGTERM ends the local SSE stream and closes the service without waiting for its timeout', { timeout: 7000 }, async (t) => {
  const data = mkdtempSync(path.join(os.tmpdir(), 'mf-shutdown-test-'));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const child = childProcess.spawn(process.execPath, ['src/index.js'], {
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: data, TUNNEL: 'off', MAIL: 'off',
      CHANNEL: 'telegram', BOT_TOKEN: '', TELEGRAM_SESSION_STRING: '', TG_MCP_URL: '',
      MAC_RUNNER: '', BRIDGE_WATCH: '0', MEMORY_SLEEP: '0', PUBLIC_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL'); });
  const exited = once(child, 'exit');
  let err = '';
  child.stderr.on('data', (chunk) => { err += String(chunk); });
  await Promise.race([
    once(child.stdout, 'data'),
    exited.then(() => { throw new Error(`Fixture service exited before listening: ${err}`); }),
  ]);
  const response = await new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/events', headers: { 'x-mf-client': '1' } }, resolve);
    req.on('error', reject);
    t.after(() => req.destroy());
  });
  assert.equal(response.statusCode, 200);
  const end = once(response, 'end');
  response.resume();
  assert.equal(child.kill('SIGTERM'), true);
  await end;
  assert.deepEqual(await exited, [0, null], err);
});
