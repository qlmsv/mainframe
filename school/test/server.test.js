import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { createServer } from '../src/server.js';
import { signInitData } from '../src/telegram-auth.js';
import { BOT_TOKEN, OWNER, seedLessons, setup, subPayload, webhook } from './helpers.js';

const ctx = setup();
const { free, paid } = seedLessons(ctx.store);
const sentMedia = [];
const payments = [];
let base;
const server = createServer({
  config: ctx.config, store: ctx.store, log: () => {},
  sendLessonMedia: async (chatId, lesson) => { sentMedia.push([chatId, Number(lesson.id)]); return true; },
  onPayment: (r) => { payments.push(r); },
});

before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const initData = (id) => signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: 'Тест' }) }, BOT_TOKEN);
const call = async (path, { user, method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(base + path, {
    method, body,
    headers: { ...(user ? { Authorization: `tma ${initData(user)}` } : {}), ...headers },
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
};
const sign = (body) => crypto.createHmac('sha256', 'tribute-key').update(body).digest('hex');

test('health and the Mini App page', async () => {
  assert.deepEqual((await call('/health')).json, { ok: true });
  const page = await call('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.text, /telegram-web-app\.js/);
  assert.equal((await call('/app.js')).status, 200);
  assert.equal((await call('/../package.json')).status, 404);
  assert.equal((await call('/%2e%2e/package.json')).status, 404);
});

test('the API needs valid Telegram initData', async () => {
  assert.equal((await call('/api/me')).status, 401);
  assert.equal((await call('/api/me', { headers: { Authorization: 'tma hash=00' } })).status, 401);
});

test('without a subscription: catalog locked, free lesson open, paid lesson behind the paywall', async () => {
  const me = (await call('/api/me', { user: 1 })).json;
  assert.equal(me.access, false);
  assert.equal(me.school.payUrl, 'https://t.me/tribute/app?startapp=sABC');
  const lessons = (await call('/api/catalog', { user: 1 })).json.sections.flatMap((s) => s.lessons);
  assert.deepEqual(lessons.map((l) => [l.id, l.locked]), [[free, false], [paid, true]]);
  assert.equal((await call(`/api/lessons/${free}`, { user: 1 })).json.lesson.html, '<p>Привет</p>');
  const wall = await call(`/api/lessons/${paid}`, { user: 1 });
  assert.equal(wall.status, 402);
  assert.equal(wall.json.lesson.title, 'Первые клиенты');
  assert.equal(wall.json.lesson.html, undefined);
  assert.equal((await call(`/api/lessons/${paid}/done`, { user: 1, method: 'POST', body: '{}' })).status, 402);
  assert.equal((await call('/api/lessons/999', { user: 1 })).status, 404);
});

test('a signed Tribute webhook opens access; a bad signature changes nothing', async () => {
  const body = webhook('new_subscription', subPayload({ telegram_user_id: 2 }));
  const bad = await call('/tribute/webhook', { method: 'POST', body, headers: { 'trbt-signature': 'deadbeef' } });
  assert.equal(bad.status, 401);
  assert.equal(ctx.store.hasAccess(2), false);

  const ok = await call('/tribute/webhook', { method: 'POST', body, headers: { 'trbt-signature': sign(body), 'content-type': 'application/json' } });
  assert.deepEqual([ok.status, ok.json.action], [200, 'new']);
  assert.equal(payments.at(-1).tgId, 2);
  assert.equal((await call('/api/me', { user: 2 })).json.access, true);

  const lesson = await call(`/api/lessons/${paid}`, { user: 2 });
  assert.equal(lesson.json.lesson.sectionSlug, 'money');
  assert.equal(lesson.json.prev.id, free);
  assert.equal((await call(`/api/lessons/${paid}/done`, { user: 2, method: 'POST', body: '{"done":true}' })).status, 200);
  assert.equal((await call(`/api/lessons/${paid}`, { user: 2 })).json.lesson.done, true);
  assert.equal((await call(`/api/lessons/${paid}/done`, { user: 2, method: 'POST', body: '{nope' })).status, 400);
});

test('the owner reads everything; media goes to the chat', async () => {
  const id = ctx.store.upsertLesson({ slug: 'bot/v', section: 'money', title: 'Видео', html: '', text: '', mediaType: 'video', mediaFileId: 'F', source: 'bot' });
  assert.equal((await call(`/api/lessons/${id}/media`, { user: 1, method: 'POST', body: '{}' })).status, 402);
  assert.equal((await call(`/api/lessons/${id}/media`, { user: OWNER, method: 'POST', body: '{}' })).status, 200);
  assert.deepEqual(sentMedia, [[OWNER, id]]);
  assert.equal((await call('/api/me', { user: OWNER })).json.owner, true);
});

test('news and search', async () => {
  ctx.store.addNews({ html: '<b>Новый урок</b>', text: 'Новый урок' });
  assert.equal((await call('/api/news', { user: 1 })).json.news[0].html, '<b>Новый урок</b>');
  const found = (await call(`/api/search?q=${encodeURIComponent('клиент')}`, { user: 1 })).json.results;
  assert.deepEqual(found.map((r) => [r.title, r.locked]), [['Первые клиенты', true]]);
  assert.deepEqual((await call('/api/search?q=a', { user: 1 })).json.results, []);
});
