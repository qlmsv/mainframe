import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { createSession, readSession, listSessions, revokeSession } = await import('../src/web-sessions.js');

test('browser credentials are individual, revocable, scoped to the installation key and expire', () => {
  const a = createSession('Chrome', 'test-version', 1000);
  const b = createSession('Safari', 'test-version', 1001);
  const aid = readSession(a.cookie, 'test-version', 1002);
  const bid = readSession(b.cookie, 'test-version', 1002);
  assert.ok(aid && bid && aid !== bid);
  assert.equal(readSession(a.cookie, 'other-version', 1002), null);
  assert.equal(readSession(a.cookie, 'test-version', 1000 + a.maxAge * 1000), null);
  assert.deepEqual(listSessions(aid, 1002).map(({ device, current }) => [device, current]), [['Safari', false], ['Chrome', true]]);
  assert.equal(revokeSession(aid), true);
  assert.equal(readSession(a.cookie, 'test-version', 1002), null);
  assert.equal(readSession(b.cookie, 'test-version', 1002), bid);
});
