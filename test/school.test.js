// The pult's «Школа» reads the school service's own database, read-only.
import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../school/src/db.js';
import { createStore } from '../school/src/store.js';
import { schoolSettings, schoolSummary } from '../src/school.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-07T10:00:00Z');

function school() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'school-'));
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, '.env'), 'BOT_TOKEN=secret-token\nSCHOOL_NAME="ИИ-школа"\nPUBLIC_URL=https://school.example\nPRICE_TEXT=$25 в месяц\nTRIBUTE_API_KEY=secret-key\n');
  const db = openDb(path.join(dir, 'data', 'school.db'));
  const store = createStore(db, () => NOW);
  store.upsertRubric({ slug: 'ai', title: 'ИИ', emoji: '🤖', position: 1 });
  store.upsertRubric({ slug: 'money', title: 'Деньги', emoji: '💸', position: 2 });
  const post = store.upsertPost({ slug: 'ai/one', rubric: 'ai', title: 'Промпты', html: '<p>x</p>', text: 'x', source: 'file', createdAt: NOW - DAY });
  store.touchUser({ id: 5, username: 'anya', first_name: 'Аня' });
  store.touchUser({ id: 6, first_name: 'Боря' });
  store.saveSubscription({ tgId: 5, status: 'active', expiresAt: NOW + 20 * DAY, source: 'tribute' });
  store.saveSubscription({ tgId: 6, status: 'cancelled', expiresAt: NOW + 2 * DAY, source: 'tribute' });
  store.saveSubscription({ tgId: 7, status: 'active', expiresAt: NOW - DAY, source: 'tribute' });
  const ev = (digest, name, tgId, payload) => store.recordEvent({ digest, name, tgId, body: JSON.stringify({ name, payload }) });
  ev('a', 'new_subscription', 5, { amount: 2500, currency: 'usd' });
  ev('b', 'new_subscription', 6, { price: 2500, currency: 'usd' });
  ev('c', 'cancelled_subscription', 6, {});
  store.markViewed(5, post);
  store.saveCuratorTurn(5, 'Где взять клиентов?', 'Открой материал');
  db.close();
  return dir;
}

test('schoolSettings reads only the public keys of the school .env', () => {
  const dir = school();
  assert.deepEqual(schoolSettings(dir), { SCHOOL_NAME: 'ИИ-школа', PUBLIC_URL: 'https://school.example', PRICE_TEXT: '$25 в месяц' });
});

test('schoolSummary: subscribers with access, payments, posts and questions', () => {
  const dir = school();
  const s = schoolSummary({ dir, now: NOW });
  assert.equal(s.connected, true);
  assert.equal(s.name, 'ИИ-школа');
  assert.equal(JSON.stringify(s).includes('secret'), false);
  assert.deepEqual(s.totals, { subscribers: 2, paying: 2, newMonth: 2, cancelled: 1, users: 2, posts: 1, questionsWeek: 1 });
  assert.deepEqual(s.revenue, { USD: 50 });
  assert.deepEqual(s.subscribers.map((x) => x.who).sort(), ['@anya', 'Боря']);
  assert.equal(s.payments[0].event, 'cancelled_subscription');
  assert.deepEqual(s.rubrics.map((r) => [r.slug, r.n]), [['ai', 1], ['money', 0]]);
  assert.equal(s.posts[0].views, 1);
  assert.deepEqual(s.questions.map((q) => [q.who, q.text]), [['@anya', 'Где взять клиентов?']]);
});

test('schoolSummary without a school database says so', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'school-none-'));
  assert.equal(schoolSummary({ dir }).connected, false);
});
