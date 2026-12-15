import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signInitData, verifyInitData } from '../src/telegram-auth.js';

const token = '123:abc';
const now = Date.parse('2026-12-06T12:00:00Z');
const fields = { auth_date: String(now / 1000 - 60), query_id: 'q', user: JSON.stringify({ id: 42, first_name: 'Аня', username: 'anya' }) };

test('accepts initData signed with the bot token', () => {
  assert.deepEqual(verifyInitData(signInitData(fields, token), token, { now }), { id: 42, username: 'anya', first_name: 'Аня' });
});

test('rejects a wrong token, tampering, stale data and junk', () => {
  const data = signInitData(fields, token);
  assert.equal(verifyInitData(data, '999:zzz', { now }), null);
  assert.equal(verifyInitData(data.replace('42', '43'), token, { now }), null);
  assert.equal(verifyInitData(data, token, { now: now + 8 * 24 * 3600 * 1000 }), null);
  assert.equal(verifyInitData('hash=zz', token, { now }), null);
  assert.equal(verifyInitData('', token, { now }), null);
});
