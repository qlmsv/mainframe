import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startHeartbeat } from '../src/heartbeat.js';

test('heartbeat pings the URL at start and does nothing without one', async () => {
  const hits = [];
  const server = http.createServer((req, res) => { hits.push(req.url); res.end('OK'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const stop = startHeartbeat(`http://127.0.0.1:${server.address().port}/ping/abc`);
  for (let i = 0; i < 50 && !hits.length; i++) await new Promise((r) => setTimeout(r, 20));
  stop();
  server.close();
  assert.deepEqual(hits, ['/ping/abc']);
  assert.equal(typeof startHeartbeat(''), 'function');
});
