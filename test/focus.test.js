import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { db, run, all } = await import('../src/db.js');
const { modules } = await import('../src/modules.js');
const f = await import('../src/focus.js');
const mkt = await import('../src/mkt.js');
const qb = await import('../src/quickbuttons.js');

const day = (shift) => new Date(Date.now() + shift * 86400000).toLocaleDateString('sv');
// The migrated table is the plain «Мои задачи» list; older installs (the server) also carry status, who and due.
const have = new Set(all('PRAGMA table_info(todos)').map((c) => c.name));
for (const [c, def] of [['notes', 'TEXT'], ['status', "TEXT NOT NULL DEFAULT 'inbox'"], ['who', "TEXT NOT NULL DEFAULT 'owner'"], ['due', 'TEXT'], ['source', 'TEXT']]) {
  if (!have.has(c)) db.exec(`ALTER TABLE todos ADD COLUMN ${c} ${def}`);
}
const todo = (title, status, due = null, who = 'owner') => Number(run('INSERT INTO todos (title, status, who, due, created_at) VALUES (?, ?, ?, ?, ?)', title, status, who, due, Date.now()).lastInsertRowid);

test('«Что сейчас»: owner deeds only, «Сегодня» first, then the nearest due date', () => {
  todo('Позже когда-нибудь', 'week');
  todo('Через три дня', 'inbox', day(3));
  todo('Завтра', 'week', day(1));
  todo('Сегодня важное', 'today');
  todo('Делает помощник', 'today', null, 'assistant');
  todo('Уже сделано', 'done');
  todo('Ждём ответа', 'waiting');
  const titles = f.nowList().map((x) => x.title);
  assert.deepEqual(titles, ['Сегодня важное', 'Завтра', 'Через три дня', 'Позже когда-нибудь']);
});

test('«Другое» goes round, «Позже» hides for a while, «Сделал» closes the todo', () => {
  const first = f.pickNow();
  assert.equal(first.item.title, 'Сегодня важное');
  assert.equal(first.total, 4);
  assert.equal(f.pickNow(first.item.key).item.title, 'Завтра');
  const last = f.nowList().at(-1);
  assert.equal(f.pickNow(last.key).item.title, 'Сегодня важное');
  f.snooze(first.item.key, 3);
  assert.equal(f.pickNow().item.title, 'Завтра');
  const k = f.pickNow().item.key;
  assert.equal(f.doneNow(k), 'Завтра');
  assert.equal(all("SELECT status FROM todos WHERE title = 'Завтра'")[0].status, 'done');
  assert.equal(f.pickNow().item.title, 'Через три дня');
  assert.throws(() => f.doneNow('t99999'));
});

test('the card: title, a first step, minutes and three buttons; empty list points to «Ждёт тебя»', () => {
  const { item, total } = f.pickNow();
  const c = f.nowCard(item, null, total);
  assert.match(c.text, /^⚡ <b>Через три дня<\/b>\n\n👉 .+\n⏱ ~\d+ мин/);
  assert.deepEqual(c.rows[0].map((b) => b.text), ['✅ Сделал', '🔀 Другое', '⏸ Позже']);
  assert.ok(c.rows.flat().every((b) => Buffer.byteLength(b.callback_data) <= 64));
  assert.equal(f.ruleStep({ title: 'Позвонить Ивану' }).mins, 10);
  assert.match(f.ruleStep({ title: 'Написать Ивану про счёт' }).step, /чат/);
  const empty = f.nowCard(null);
  assert.match(empty.text, /дел сейчас нет/);
  assert.equal(empty.rows[0][0].callback_data, 'fw:r');
  assert.ok(!/—/.test(c.text + empty.text));
});

test('modules add deeds and close them through their own done()', () => {
  let closed = null;
  modules.push({ name: 'demo', focus: { now: () => [{ id: 7, title: 'Созвон с клиентом', today: true, due: Date.now() - 1000 }], done: (id) => { closed = id; return 'Созвон с клиентом'; } } });
  try {
    assert.equal(f.pickNow().item.key, 'demo-7');
    assert.equal(f.doneNow('demo-7'), 'Созвон с клиентом');
    assert.equal(closed, '7');
  } finally { modules.pop(); }
});

test('«Ждёт тебя»: deals and money first, one line per person, posts get «Да/Нет», max 7 lines', () => {
  const inbox = (name, chat, need, urgency = 'сегодня', module = null) => run(`INSERT INTO inbox (source, chat_id, name, text, status, decision, urgency, created_at, updated_at)
    VALUES ('telegram', ?, ?, 'текст', 'routed', ?, ?, ?, ?)`, chat, name, JSON.stringify({ need, ...(module ? { module } : {}) }), urgency, Date.now(), Date.now());
  inbox('Пётр', '1', 'Ответить про встречу');
  inbox('Пётр', '1', 'Ещё вопрос');
  inbox('Анна', '2', 'Решить: принимаешь ли перенос оплаты');
  inbox('Олег', '3', 'подтвердить время', 'сегодня', 'booking');
  const post = mkt.addPost({ network: 'threads', text: 'Текст поста', topic: 'Тема поста' });
  mkt.updatePost(post.id, { status: 'ждёт Кая' });
  const t = mkt.addTask({ dept: 'crm', title: 'Выбрать оффер' });
  mkt.updateTask(t.id, { status: 'ждёт Кая' });
  for (let i = 0; i < 5; i++) inbox(`Человек ${i}`, `x${i}`, 'Посмотреть', 'подождёт');
  const list = f.waitList();
  assert.equal(list.filter((x) => x.line.startsWith('Пётр')).length, 1);
  assert.match(list.find((x) => x.line.startsWith('Пётр')).line, /\(\+1\)/);
  assert.equal(list[0].icon, '💰');
  assert.ok(list.slice(0, 2).every((x) => ['Анна', 'Олег'].some((n) => x.line.startsWith(n))));
  const c = f.waitCard(list);
  assert.match(c.text, /^🟡 <b>Ждёт тебя: \d+<\/b>/);
  assert.equal(c.text.split('\n').filter((l) => /^\d\. /.test(l)).length, 7);
  assert.match(c.text, /ещё \d+/);
  assert.match(c.text, /Анна: Принимаешь ли перенос оплаты/);
  assert.ok(c.rows.flat().every((b) => Buffer.byteLength(b.callback_data) <= 64));
  const p = list.find((x) => x.kind === 'post');
  assert.ok(p.yes && p.no);
  assert.ok(!list.find((x) => x.kind === 'mkt').yes);
});

test('«Да» approves a post, «Позже» hides an item, items without yes/no are not decided', () => {
  const p = f.waitList().find((x) => x.kind === 'post');
  assert.equal(f.decideWait(p.key, true).toast, 'Пост одобрен');
  assert.equal(mkt.postById(Number(p.key.slice(1))).status, 'одобрен');
  assert.ok(!f.waitList().some((x) => x.key === p.key));
  const m = f.waitList().find((x) => x.kind === 'mkt');
  assert.match(f.decideWait(m.key, true).toast, /открой/);
  f.snooze(m.key, 3);
  assert.ok(!f.waitList().some((x) => x.key === m.key));
  assert.equal(f.decideWait('p999999', false).toast, 'Этого уже нет в списке');
});

test('quick buttons keep the now and wait actions', () => {
  qb.setQuickButtons([{ label: '⚡ Что сейчас', action: 'now' }, { label: '🟡 Ждёт тебя', action: 'wait' }, { label: 'x', action: 'rm -rf' }]);
  assert.deepEqual(qb.quickButtons().map((b) => b.action), ['now', 'wait']);
  assert.equal(qb.quickFor('🟡 Ждёт тебя').action, 'wait');
  qb.setQuickButtons([]);
  assert.ok(qb.DEFAULT_BUTTONS.some((b) => b.action === 'now') && qb.DEFAULT_BUTTONS.some((b) => b.action === 'wait'));
});
