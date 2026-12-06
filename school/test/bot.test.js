import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBot } from '../src/bot.js';
import { createCurator } from '../src/curator.js';
import { OWNER, seedLessons, setup } from './helpers.js';

const botInfo = { id: 1, is_bot: true, first_name: 'School', username: 'school_bot', can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false };

function harness(env = {}) {
  const ctx = setup({ ANTHROPIC_API_KEY: 'x', ...env });
  seedLessons(ctx.store);
  const asked = [];
  const client = { beta: { messages: { create: async (req) => { asked.push(req); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Открой «Первые клиенты».' }] }; } } } };
  const curator = createCurator({ config: ctx.config, store: ctx.store, client });
  const school = createBot({ config: ctx.config, store: ctx.store, curator, botInfo, log: () => {} });
  const calls = [];
  school.bot.api.config.use(async (prev, method, payload) => {
    calls.push({ method, payload });
    return { ok: true, result: method === 'sendMessage' ? { message_id: calls.length, date: 0, chat: { id: payload.chat_id, type: 'private' } } : true };
  });
  let updateId = 0;
  const msg = (from, text, extra = {}) => school.bot.handleUpdate({
    update_id: ++updateId,
    message: { message_id: updateId, date: 0, chat: { id: from, type: 'private', first_name: 'A' }, from: { id: from, is_bot: false, first_name: 'Аня' }, text, ...(text?.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}), ...extra },
  });
  const press = (from, data) => school.bot.handleUpdate({
    update_id: ++updateId,
    callback_query: { id: String(updateId), chat_instance: 'c', data, from: { id: from, is_bot: false, first_name: 'A' }, message: { message_id: 1, date: 0, chat: { id: from, type: 'private', first_name: 'A' }, text: 'x' } },
  });
  const sent = () => calls.filter((c) => c.method === 'sendMessage');
  return { ...ctx, school, calls, sent, msg, press, asked };
}

const buttons = (call) => (call.payload.reply_markup?.inline_keyboard ?? []).flat();

test('/start for a newcomer: app, pay and check buttons', async () => {
  const h = harness();
  await h.msg(5, '/start');
  const reply = h.sent()[0];
  assert.match(reply.payload.text, /Подписка: 2000 ₽ в месяц/);
  const b = buttons(reply);
  assert.equal(b[0].web_app.url, 'https://school.example.com/');
  assert.equal(b[1].url, 'https://t.me/tribute/app?startapp=sABC');
  assert.equal(b[2].callback_data, 'check-payment');
});

test('curator: paywall without access, an answer with lesson buttons with it', async () => {
  const h = harness();
  await h.msg(5, 'как найти клиентов?');
  assert.match(h.sent()[0].payload.text, /доступно участникам/);
  assert.equal(h.asked.length, 0);

  h.store.grantDays(5, 30);
  await h.msg(5, 'как найти клиентов?');
  const answer = h.sent().at(-1);
  assert.equal(answer.payload.text, 'Открой «Первые клиенты».');
  assert.match(buttons(answer)[0].web_app.url, /\?open=lesson-\d+$/);
  assert.ok(h.calls.some((c) => c.method === 'sendChatAction'));
});

test('owner adds a lesson from a post: title, body, section, media', async () => {
  const h = harness();
  await h.msg(OWNER, '/lesson');
  await h.msg(OWNER, undefined, { caption: 'Нейросети для видео\nСмотри внимательно', caption_entities: [{ type: 'bold', offset: 20, length: 6 }], video: { file_id: 'VID', file_unique_id: 'u', width: 1, height: 1, duration: 1 } });
  const ask = h.sent().at(-1);
  assert.equal(ask.payload.text, 'В какой раздел?');
  assert.deepEqual(buttons(ask).map((b) => b.callback_data), ['lesson-section:start', 'lesson-section:money']);
  await h.press(OWNER, 'lesson-section:money');
  const l = h.store.lessons().find((x) => x.title === 'Нейросети для видео');
  assert.ok(l);
  assert.equal(l.section, 'money');
  assert.equal(l.html, '<b>Смотри</b> внимательно');
  assert.deepEqual([l.media_type, l.media_file_id, l.source], ['video', 'VID', 'bot']);
});

test('owner news: saved to the feed and broadcast to subscribers only', async () => {
  const h = harness();
  h.store.grantDays(7, 30);
  h.store.touchUser({ id: 8, first_name: 'Б' });
  await h.msg(OWNER, '/news Вышел новый урок');
  assert.equal(h.store.news()[0].html, 'Вышел новый урок');
  await h.press(OWNER, 'news-broadcast');
  const broadcast = h.sent().filter((c) => c.payload.text === 'Вышел новый урок');
  assert.deepEqual(broadcast.map((c) => c.payload.chat_id), [7]);
  assert.match(h.sent().at(-1).payload.text, /Разослал: 1 из 1/);
});

test('owner-only commands are ignored for students; grant works for the owner', async () => {
  const h = harness();
  await h.msg(5, '/grant 6 30');
  assert.ok(!h.store.hasAccess(6));
  await h.msg(OWNER, '/grant 6 30');
  assert.ok(h.store.hasAccess(6));
  assert.ok(h.sent().some((c) => c.payload.chat_id === 6 && /открыт доступ/.test(c.payload.text)));
});

test('payment notices: welcome to the student, a note to the owner', async () => {
  const h = harness();
  h.store.saveSubscription({ tgId: 9, status: 'active', expiresAt: Date.now() + 1e9, price: 200000, currency: 'rub', source: 'tribute' });
  await h.school.onPayment({ action: 'new', tgId: 9 });
  assert.match(h.sent().find((c) => c.payload.chat_id === 9).payload.text, /добро пожаловать/);
  assert.match(h.sent().find((c) => c.payload.chat_id === OWNER).payload.text, /Новая подписка: 9, 2000 rub/);
});
