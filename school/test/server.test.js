import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { createServer } from '../src/server.js';
import { signInitData } from '../src/telegram-auth.js';
import { BOT_TOKEN, OWNER, seedPosts, setup, subPayload, webhook } from './helpers.js';

const ctx = setup();
const { free, paid } = seedPosts(ctx.store);
const sentMedia = [];
const payments = [];
let base;
const server = createServer({
  config: ctx.config, store: ctx.store, log: () => {},
  sendPostMedia: async (chatId, post) => { sentMedia.push([chatId, Number(post.id)]); return true; },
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
  assert.equal((await call('/api/feed', { headers: { Authorization: 'tma hash=00' } })).status, 401);
});

test('without a subscription: feed shows cards, free post opens, paid one is behind the paywall', async () => {
  const me = (await call('/api/me', { user: 1 })).json;
  assert.equal(me.access, false);
  assert.equal(me.school.payUrl, 'https://t.me/tribute/app?startapp=sABC');
  const feed = (await call('/api/feed', { user: 1 })).json;
  assert.deepEqual(feed.posts.map((p) => [p.id, p.locked, p.rubric.slug]), [[paid, true, 'money'], [free, false, 'about']]);
  assert.equal(feed.posts[0].html, undefined);
  assert.equal(feed.next, null);
  assert.equal((await call(`/api/posts/${free}`, { user: 1 })).json.post.html, '<p>Привет</p>');
  const wall = await call(`/api/posts/${paid}`, { user: 1 });
  assert.equal(wall.status, 402);
  assert.equal(wall.json.post.title, 'Первые клиенты');
  assert.equal(wall.json.post.html, undefined);
  assert.equal((await call('/api/posts/999', { user: 1 })).status, 404);
});

test('feed pages and rubric filter', async () => {
  const page = (await call('/api/feed?limit=1', { user: 1 })).json;
  assert.equal(page.posts.length, 1);
  assert.match(page.next, /^\d+:\d+$/);
  const rest = (await call(`/api/feed?limit=1&before=${page.next}`, { user: 1 })).json;
  assert.deepEqual(rest.posts.map((p) => p.id), [free]);
  assert.deepEqual((await call('/api/feed?rubric=about', { user: 1 })).json.posts.map((p) => p.id), [free]);
  const rubrics = (await call('/api/rubrics', { user: 1 })).json.rubrics;
  assert.deepEqual(rubrics.map((r) => [r.slug, r.count]), [['money', 1], ['about', 1]]);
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
  const post = (await call(`/api/posts/${paid}`, { user: 2 })).json;
  assert.equal(post.post.html, '<p>Ищем клиентов через нейросети</p>');
  assert.equal(post.post.rubric.title, 'Заработок');
  assert.deepEqual(post.more, []);
});

test('the owner reads everything; media goes to the chat', async () => {
  const id = ctx.store.upsertPost({ slug: 'tg/1/9', rubric: 'money', title: 'Видео', html: '', text: '', mediaType: 'video', mediaFileId: 'F', source: 'bot' });
  assert.equal((await call(`/api/posts/${id}/media`, { user: 1, method: 'POST', body: '{}' })).status, 402);
  assert.equal((await call(`/api/posts/${id}/media`, { user: OWNER, method: 'POST', body: '{}' })).status, 200);
  assert.equal((await call(`/api/posts/${free}/media`, { user: OWNER, method: 'POST', body: '{}' })).status, 404);
  assert.deepEqual(sentMedia, [[OWNER, id]]);
  assert.equal((await call('/api/me', { user: OWNER })).json.owner, true);
  assert.deepEqual((await call(`/api/posts/${id}`, { user: OWNER })).json.more.map((p) => p.id), [paid]);
});

test('search: titles first, text too, locks kept', async () => {
  const found = (await call(`/api/search?q=${encodeURIComponent('клиент')}`, { user: 1 })).json.results;
  assert.deepEqual(found.map((r) => [r.title, r.locked]), [['Первые клиенты', true]]);
  assert.deepEqual((await call(`/api/search?q=${encodeURIComponent('привет')}`, { user: 1 })).json.results.map((r) => r.id), [free]);
  assert.deepEqual((await call('/api/search?q=a', { user: 1 })).json.results, []);
});

test('home: start here, continue, sections without news, news apart, fresh', async () => {
  ctx.store.upsertRubric({ slug: 'news', title: 'Новости', emoji: '📰', position: 0 });
  const n = ctx.store.upsertPost({ slug: 'tg/1/50', rubric: 'news', title: 'Вышла модель', html: '', text: '', source: 'bot' });
  ctx.store.setPinned(free, true);
  await call(`/api/posts/${free}`, { user: 3 });
  const home = (await call('/api/home', { user: 3 })).json;
  assert.deepEqual(home.start.map((p) => p.id), [free]);
  assert.deepEqual(home.recent.map((p) => p.id), [free]);
  assert.ok(!home.sections.some((r) => r.slug === 'news'));
  assert.deepEqual(home.news.map((p) => p.id), [n]);
  assert.ok(!home.fresh.some((p) => p.id === n));
  // A locked material is not "viewed" by someone without access.
  await call(`/api/posts/${paid}`, { user: 3 });
  assert.deepEqual((await call('/api/home', { user: 3 })).json.recent.map((p) => p.id), [free]);
});

test('bookmarks: save, list, remove', async () => {
  assert.equal((await call(`/api/posts/${free}/bookmark`, { user: 4, method: 'POST', body: '{"on":true}' })).status, 200);
  assert.equal((await call(`/api/posts/${free}`, { user: 4 })).json.post.bookmarked, true);
  assert.deepEqual((await call('/api/my', { user: 4 })).json.bookmarks.map((p) => p.id), [free]);
  await call(`/api/posts/${free}/bookmark`, { user: 4, method: 'POST', body: '{"on":false}' });
  assert.deepEqual((await call('/api/my', { user: 4 })).json.bookmarks, []);
  assert.equal((await call('/api/posts/999/bookmark', { user: 4, method: 'POST', body: '{}' })).status, 404);
});
