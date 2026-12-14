import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Входящие 7.12.2026: read marks from the pult, and one answer in a chat closes the messages before it.
const { run, get, now } = await import('../src/db.js');
const d = await import('../src/dispatcher.js');

d.setDecider(async () => ({ action: 'reply', summary: 'Вопрос', reply_draft: 'Ок', confidence: 0.9, urgency: 'сегодня' }));
const sent = [];
d.registerChatSender('whatsapp', async (item, body) => { sent.push(body); });
d.registerChatSender('threads', async (item, body) => { sent.push(body); });
const settle = () => new Promise((r) => setTimeout(r, 30));
const add = (source, chat, text) => d.handleChatMessage({ source, chatId: chat, name: chat, text });
const row = (id) => get('SELECT * FROM inbox WHERE id = ?', id);

test('new messages are unread until opened; ids and «all» mark them', async () => {
  const a = add('whatsapp', 'r1', 'Первое'), b = add('whatsapp', 'r2', 'Второе');
  await settle();
  assert.equal(row(a).read_at, null);
  assert.equal(d.markRead({ ids: [a, 'x', -1] }), 1);
  assert.ok(row(a).read_at > 0);
  assert.equal(row(b).read_at, null);
  assert.equal(d.markRead({}), 0, 'nothing given, nothing marked');
  assert.ok(d.markRead({ all: true }) >= 1);
  assert.ok(row(b).read_at > 0);
});

test('an answer in a chat closes the earlier waiting messages of that chat, not other chats', async () => {
  const first = add('whatsapp', 'c1', 'Здравствуйте');
  const other = add('whatsapp', 'c2', 'Я из другого чата');
  await settle();
  run('UPDATE inbox SET created_at = created_at - 1000 WHERE id IN (?, ?)', first, other);
  const second = add('whatsapp', 'c1', 'Есть места на завтра?');
  await settle();
  await d.replyItem(second, { text: 'Да, есть' });
  assert.equal(row(second).status, 'replied');
  assert.ok(row(second).read_at > 0, 'an answered message counts as read');
  assert.equal(row(first).status, 'noted');
  assert.equal(row(other).status, 'routed');
});

test('Threads comments are answered one by one', async () => {
  const c1 = d.handleChatMessage({ source: 'threads', chatId: 'anna', name: '@anna', text: 'Сколько стоит?', externalId: 'k1' });
  await settle();
  run('UPDATE inbox SET created_at = created_at - 1000 WHERE id = ?', c1);
  const c2 = d.handleChatMessage({ source: 'threads', chatId: 'anna', name: '@anna', text: 'А когда старт?', externalId: 'k2' });
  await settle();
  await d.replyItem(c2, { text: 'В январе' });
  assert.equal(row(c1).status, 'routed');
});

test('skipping a message marks it read', async () => {
  const id = add('whatsapp', 'c3', 'Реклама');
  await settle();
  d.ignoreItem(id);
  assert.equal(row(id).status, 'ignored');
  assert.ok(row(id).read_at > 0);
  assert.ok(now() >= row(id).read_at);
});

test('an oversized draft is never exposed as sendable list text, and the full draft can be reviewed and sent', async (t) => {
  const { config } = await import('../src/config.js');
  const delay = config.sendUndoSec;
  config.sendUndoSec = 0;
  t.after(() => { config.sendUndoSec = delay; });
  const { findRoute } = await import('../src/router.js');
  await import('../src/routes/inbox.js');
  const id = add('whatsapp', 'long-draft-test', 'Короткий вопрос');
  const boundaryId = add('whatsapp', 'boundary-draft-test', 'Другой вопрос');
  await settle();
  const draft = 'Первый абзац.\n\n' + 'Длинный текст. '.repeat(40) + 'Последние слова.';
  const boundary = 'x'.repeat(400);
  run('UPDATE inbox SET draft = ? WHERE id = ?', draft, id);
  run('UPDATE inbox SET draft = ? WHERE id = ?', boundary, boundaryId);
  const list = findRoute('GET', '/api/inbox').handler({ url: new URL('http://localhost/api/inbox?filter=all&lite=1') });
  const preview = list.find((item) => item.id === id);
  assert.equal(preview.text, 'Короткий вопрос');
  assert.equal(preview.cut, true);
  assert.equal(preview.draftCut, true);
  assert.equal(preview.draft, null);
  assert.equal(list.find((item) => item.id === boundaryId).draft, boundary);
  const detail = findRoute('GET', `/api/inbox/${id}`);
  const full = detail.handler({ p: detail.p });
  assert.equal(full.draft, draft);
  const reply = findRoute('POST', `/api/inbox/${id}/reply`);
  await assert.rejects(reply.handler({ p: reply.p, body: { text: preview.draft } }), /Подтверди текст/);
  await reply.handler({ p: reply.p, body: { text: full.draft } });
  assert.equal(sent.at(-1), draft);
});
