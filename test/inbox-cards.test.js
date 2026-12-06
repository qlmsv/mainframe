import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Kai 6.12.2026: only a module's first message to a new lead goes by itself. Everything else is a card
// with the gist and a draft, sent only by the owner; chats he chose to ignore do not come in at all.
const { run, get, all, now } = await import('../src/db.js');
const d = await import('../src/dispatcher.js');

const notes = [];
d.onInboxUpdate((item, reason) => { notes.push({ id: item.id, reason, status: item.status, draft: item.draft }); });
const sent = [];
d.registerChatSender('whatsapp', async (item, body) => { sent.push({ chat: item.chat_id, body }); });
const settle = () => new Promise((r) => setTimeout(r, 30));

test('a WhatsApp message gets a card with the gist and a draft; nothing is sent by itself', async () => {
  d.setDecider(async () => ({ action: 'reply', summary: 'Спрашивает, когда созвон', reply_draft: 'Давайте завтра в 15:00', confidence: 0.99, urgency: 'сегодня' }));
  // Even a chat in «auto» mode is not answered automatically any more.
  run("INSERT INTO contacts (chat_id, name, mode, updated_at) VALUES ('whatsapp:111', 'Анна', 'auto', ?)", now());
  const id = d.handleChatMessage({ source: 'whatsapp', chatId: '111', name: 'Анна', text: 'Когда созвонимся?' });
  await settle();
  const item = d.getItem(id);
  assert.equal(item.status, 'routed');
  assert.equal(item.draft, 'Давайте завтра в 15:00');
  assert.equal(JSON.parse(item.decision).summary, 'Спрашивает, когда созвон');
  assert.deepEqual(sent, []);
  assert.ok(notes.some((n) => n.id === id && n.reason === 'routed'));
  d.setDecider(null);
});

test('the dispatcher is told to draft a reply even when the owner has to decide', async () => {
  let seen;
  d.setDecider(async (args) => { seen = args; return { action: 'ask', summary: 'Просит скидку', reply_draft: 'Уточню и вернусь с ответом', need: 'решить про скидку', confidence: 0.9, urgency: 'сегодня' }; });
  const id = d.handleChatMessage({ source: 'whatsapp', chatId: '112', name: 'Борис', text: 'Скидку дадите?' });
  await settle();
  assert.match(seen.system, /Сам мейнфрейм никому не отвечает/);
  assert.equal(d.getItem(id).draft, 'Уточню и вернусь с ответом');
  d.setDecider(null);
});

test('old history that arrives on linking a messenger is kept quietly, without a model call', async () => {
  let calls = 0;
  d.setDecider(async () => { calls++; return { action: 'note', summary: '-', confidence: 1, urgency: 'подождёт' }; });
  const id = d.handleChatMessage({ source: 'zalo', chatId: '9', name: 'Магазин', text: 'Скидки недели', at: now() - 3 * 86400000 });
  await settle();
  assert.equal(d.getItem(id).status, 'noted');
  assert.equal(calls, 0);
  d.setDecider(null);
});

test('a module proposal becomes a card; the owner\'s send reaches the module', async () => {
  const replied = [];
  const off = d.onReplied((item, body) => { replied.push({ id: item.id, body }); });
  d.registerFeedHook(async ({ chatId }) => (chatId === '777' ? { summary: 'Лид выбрал время', draft: 'Договорились, пн в 15:00', need: 'подтвердить' } : false));
  const id = d.handleChatMessage({ source: 'whatsapp', chatId: '777', name: 'Лид', text: 'Давайте в понедельник в 15' });
  await settle();
  const item = d.getItem(id);
  assert.equal(item.status, 'routed');
  assert.equal(item.draft, 'Договорились, пн в 15:00');
  assert.equal(JSON.parse(item.decision).need, 'подтвердить');
  assert.deepEqual(sent.filter((s) => s.chat === 'whatsapp:777'), []);
  await d.replyItem(id);
  assert.deepEqual(sent.filter((s) => s.chat === 'whatsapp:777').map((s) => s.body), ['Договорились, пн в 15:00']);
  assert.deepEqual(replied, [{ id, body: 'Договорились, пн в 15:00' }]);
  off();
});

test('proposeMessage: a module\'s own message waits for the owner as a card', async () => {
  const item = await d.proposeMessage({ source: 'whatsapp', chatId: 'whatsapp:555', name: 'Тихий лид', summary: 'Молчит сутки', draft: 'Когда вам удобно созвониться?' });
  assert.equal(item.status, 'routed');
  assert.equal(item.draft, 'Когда вам удобно созвониться?');
  assert.ok(JSON.parse(item.meta).proposal);
  assert.equal(sent.filter((s) => s.chat === 'whatsapp:555').length, 0);
  await assert.rejects(d.proposeMessage({ chatId: 'whatsapp:555', draft: ' ' }), /черновик/);
});

test('ignoring a chat: no new messages, open cards put aside, listed apart; un-ignoring brings it back', async () => {
  d.setDecider(async () => ({ action: 'ask', summary: 'Реклама', reply_draft: null, confidence: 0.9, urgency: 'подождёт' }));
  const first = d.handleChatMessage({ source: 'zalo', chatId: '42', name: 'Spam Shop', text: 'Новые телефоны!' });
  await settle();
  assert.equal(d.getItem(first).status, 'routed');
  assert.ok(d.recentChats().recent.some((c) => c.chat_id === 'zalo:42' && c.source === 'zalo' && !c.ignored));

  const r = d.setChatIgnored('zalo:42', true);
  assert.equal(r.put_aside, 1);
  assert.equal(d.getItem(first).status, 'ignored');
  assert.equal(d.handleChatMessage({ source: 'zalo', chatId: '42', name: 'Spam Shop', text: 'Ещё скидки' }), null);
  const list = d.recentChats();
  assert.ok(list.ignored.some((c) => c.chat_id === 'zalo:42' && c.ignored));
  assert.ok(!list.recent.some((c) => c.chat_id === 'zalo:42'));

  d.setChatIgnored('zalo:42', false);
  assert.equal(get("SELECT mode FROM contacts WHERE chat_id = 'zalo:42'").mode, 'ask');
  assert.ok(d.handleChatMessage({ source: 'zalo', chatId: '42', name: 'Spam Shop', text: 'Снова тут' }));
  assert.throws(() => d.setChatIgnored('nope', true), /Нет такого чата/);
  await settle();
  d.setDecider(null);
});

test('a card waiting to be sent is not put aside when its chat is ignored', async () => {
  run("INSERT INTO contacts (chat_id, name, updated_at) VALUES ('whatsapp:900', 'В очереди', ?)", now());
  const id = Number(run("INSERT INTO inbox (source, chat_id, status, draft, created_at, updated_at) VALUES ('whatsapp', 'whatsapp:900', 'routed', 'ок', ?, ?)", now(), now()).lastInsertRowid);
  d.queueInboxReply(id);
  d.setChatIgnored('whatsapp:900', true);
  assert.equal(d.getItem(id).status, 'routed');
  assert.ok(all("SELECT id FROM outbox WHERE kind = 'inbox_reply' AND status = 'pending'").length);
});

test('bot: a card with a draft has send, edit and ignore-chat buttons; /ignore lists chats with switches', async () => {
  const ui = await import('../src/botui.js');
  const id = Number(run("INSERT INTO inbox (source, chat_id, name, status, draft, decision, created_at, updated_at) VALUES ('whatsapp', 'whatsapp:111', 'Анна', 'routed', 'Привет', ?, ?, ?)",
    JSON.stringify({ action: 'reply', summary: 'Здоровается' }), now(), now()).lastInsertRowid);
  const buttons = ui.inboxCard(d.getItem(id), 'routed').kb.inline_keyboard.flat().map((b) => b.callback_data).filter(Boolean);
  for (const b of [`r:${id}`, `e:${id}`, `i:${id}`, `ig:${id}`]) assert.ok(buttons.includes(b), b);
  // Every button fits Telegram's 64-byte callback_data limit, whatever the chat id.
  const s = ui.ignoreScreen(0);
  const rows = s.kb.inline_keyboard.flat();
  assert.ok(rows.some((b) => b.text.startsWith('🔕') && b.text.includes('В очереди')), 'ignored chat is on top with 🔕');
  assert.ok(rows.some((b) => b.text.startsWith('🔔') && b.text.includes('Spam Shop')), 'a recent chat has 🔔');
  assert.ok(rows.every((b) => !b.callback_data || Buffer.byteLength(b.callback_data) <= 64));
  assert.ok(rows.some((b) => b.callback_data === 'n:inbox'));
  assert.match(s.text, /Игнорируемые чаты/);
});
