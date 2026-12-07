import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Threads comments come into Входящие; a reply goes out as a public reply under the comment.
const { get, kvGet, kvSet, now } = await import('../src/db.js');
const d = await import('../src/dispatcher.js');
const t = await import('../src/threads.js');

d.setDecider(async () => ({ action: 'reply', summary: 'Спрашивает про курс', reply_draft: 'Ссылка в профиле', confidence: 0.9, urgency: 'сегодня' }));
const iso = (ms) => new Date(ms).toISOString().replace('Z', '+0000');
const calls = [];
// A fake Graph API: one fresh post with a comment, a reply by the owner and a reply to that reply.
function fakeFetch(routes) {
  return async (url, init = {}) => {
    const u = new URL(url);
    const params = init.body ? Object.fromEntries(new URLSearchParams(init.body)) : Object.fromEntries(u.searchParams);
    calls.push({ path: u.pathname, method: init.method || 'GET', params });
    const body = routes[`${init.method || 'GET'} ${u.pathname}`];
    if (!body) return new Response(JSON.stringify({ error: { message: `no route ${u.pathname}` } }), { status: 400 });
    return new Response(JSON.stringify(typeof body === 'function' ? body(params) : body), { status: 200 });
  };
}
const fresh = now() - 5 * 60000;
const routes = {
  'GET /v1.0/me': { id: '1', username: 'kai' },
  'GET /v1.0/me/threads': { data: [{ id: 'p1', text: 'Запустил курс по агентам', timestamp: iso(now() - 3600000), permalink: 'https://www.threads.com/@kai/post/p1' }, { id: 'old', text: 'Старый пост', timestamp: iso(now() - 30 * 86400000) }] },
  'GET /v1.0/p1/conversation': { data: [
    { id: 'c1', text: 'Сколько стоит курс?', username: 'anna', timestamp: iso(fresh), replied_to: { id: 'p1' }, permalink: 'https://www.threads.com/@anna/post/c1' },
    { id: 'c2', text: 'Ссылка в профиле', username: 'kai', timestamp: iso(fresh + 1000), replied_to: { id: 'c1' }, is_reply_owned_by_me: true },
    { id: 'c3', text: 'А рассрочка есть?', username: 'anna', timestamp: iso(fresh + 2000), replied_to: { id: 'c2' } },
    { id: 'c4', text: 'Скрытый спам', username: 'spam', timestamp: iso(fresh + 3000), replied_to: { id: 'p1' }, hide_status: 'HIDDEN' },
  ] },
  'GET /v1.0/old/conversation': { data: [{ id: 'x1', text: 'не должен прийти', username: 'bob', timestamp: iso(fresh) }] },
  'POST /v1.0/me/threads': { id: 'box1' },
  'POST /v1.0/me/threads_publish': { id: 'pub1' },
};

test('comments from others under fresh posts come in once, with the post as context', async () => {
  kvSet('threads_since', now() - 86400000);
  const fetchFn = fakeFetch(routes);
  assert.equal(await t.pollThreads({ fetchFn }), 2);
  assert.equal(await t.pollThreads({ fetchFn }), 0, 'a second pass adds nothing');
  assert.ok(!calls.some((c) => c.path === '/v1.0/old/conversation'), 'posts older than two weeks are not read');
  const c1 = get("SELECT * FROM inbox WHERE source = 'threads' AND external_id = 'c1'");
  assert.equal(c1.name, '@anna');
  assert.equal(c1.chat_id, 'threads:anna');
  const meta = JSON.parse(c1.meta);
  assert.equal(meta.post_text, 'Запустил курс по агентам');
  assert.deepEqual(meta.before, [{ me: true, text: 'Запустил курс по агентам' }]);
  // A reply to the owner's reply carries that reply too.
  const c3 = JSON.parse(get("SELECT meta FROM inbox WHERE external_id = 'c3'").meta);
  assert.deepEqual(c3.before.at(-1), { me: true, text: 'Ссылка в профиле' });
  assert.equal(get("SELECT id FROM inbox WHERE external_id IN ('c2', 'c4', 'x1')"), undefined, 'own, hidden and old-post replies stay out');
});

test('comments written before the start line are not taken', async () => {
  kvSet('threads_since', now());
  const r = { ...routes, 'GET /v1.0/p1/conversation': { data: [{ id: 'c9', text: 'Давний комментарий', username: 'ivan', timestamp: iso(now() - 3600000) }] } };
  assert.equal(await t.pollThreads({ fetchFn: fakeFetch(r) }), 0);
});

test('a reply is a container under the comment, then its publication', async () => {
  calls.length = 0;
  const item = get("SELECT * FROM inbox WHERE external_id = 'c1'");
  await t.sendThreadsReply(item, 'От 300 $', { fetchFn: fakeFetch(routes) });
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ['POST /v1.0/me/threads', 'POST /v1.0/me/threads_publish']);
  assert.equal(calls[0].params.reply_to_id, 'c1');
  assert.equal(calls[0].params.text, 'От 300 $');
  assert.equal(calls[1].params.creation_id, 'box1');
  await assert.rejects(t.sendThreadsReply({ ...item, external_id: null }, 'x', { fetchFn: fakeFetch(routes) }), /комментарий/);
});

test('an API error comes back with its message', async () => {
  const fetchFn = async () => new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token' } }), { status: 401 });
  await assert.rejects(t.threadsApi('/me', { token: 'x', fetchFn }), /Threads: Invalid OAuth access token/);
});

test('the refreshed token is used until .env gets a different one', () => {
  kvSet('threads_token', null);
  assert.equal(t.currentToken('env-1'), 'env-1');
  assert.equal(t.currentToken(''), '');
  const fp = (s) => import('node:crypto').then(({ createHash }) => createHash('sha256').update(s).digest('hex').slice(0, 16));
  return fp('env-1').then((from) => {
    kvSet('threads_token', { from, token: 'refreshed', at: now() });
    assert.equal(t.currentToken('env-1'), 'refreshed');
    assert.equal(t.currentToken('env-2'), 'env-2');
    assert.equal(kvGet('threads_token').token, 'refreshed');
  });
});

test('start: the token is refreshed and kept, replies to Threads go through the API', async () => {
  kvSet('threads_token', null);
  calls.length = 0;
  const stop = t.startThreads({ envToken: 'env-3', fetchFn: fakeFetch({ ...routes, 'GET /refresh_access_token': { access_token: 'long-3', expires_in: 5184000 } }) });
  try {
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(kvGet('threads_token').token, 'long-3');
    assert.equal(t.currentToken('env-3'), 'long-3');
    assert.ok(calls.some((c) => c.path === '/v1.0/me/threads' && c.params.access_token === 'long-3'), 'the poll uses the fresh token');
  } finally { stop(); }
});
