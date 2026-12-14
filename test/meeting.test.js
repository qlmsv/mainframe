import './_env.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
const { run, get, kvSet, now } = await import('../src/db.js');
const agent = await import('../src/agent.js');
const mt = await import('../src/meeting.js');
const mkt = await import('../src/mkt.js');

// Без модели: каждый прогон сразу отвечает текстом из своего промпта.
let holdAll = null; // when set, every turn waits for it
let hold = null; // when set, the nekit's run waits for it: he calls meeting_finish while it runs
agent.setQueryForTests(({ prompt }) => {
  const P = String(prompt), chair = /пора закрывать/.test(P);
  const text = chair ? 'Итог: заявок 3 против плана 10, маркетинг держит темп, продажи отстают. Решили усилить Threads.'
    : /Открой его/.test(P) ? 'Открываю: заявок 3 из 10. Глеб, что с Threads?' : /К тебе обратились/.test(P) ? 'Отвечаю Каю: бюджет нужен.' : /сведи сказанное/.test(P) ? 'Свожу: отстаём. Фёдор, сколько ушло?' : 'Реплика: заявок 3, застряло одобрение постов.';
  const it = (async function* () {
    yield { type: 'system', subtype: 'init', session_id: 's1', model: 'fake', tools: [], mcp_servers: [] };
    if (chair && hold) await hold;
    if (holdAll) await holdAll;
    yield { type: 'assistant', message: { content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: 's1' };
    yield { type: 'result', subtype: 'success', is_error: false, result: text, session_id: 's1', total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, num_turns: 1 };
  })();
  it.interrupt = async () => {}; it.close = () => {};
  return it;
});
after(async () => { agent.setQueryForTests(null); await agent.stopAgent(); setTimeout(() => process.exit(0), 100).unref(); });

const add = (name) => Number(run('INSERT INTO projects (name, cwd, created_at) VALUES (?, ?, ?)', name, '/tmp', now()).lastInsertRowid);
const gleb = add('Глеб'), nika = add('Ника'), fin = add('Финансист'), side = add('Сайт');
kvSet('team_meta', { [gleb]: { place: 'marketing', role: 'Руководитель маркетинга' }, [nika]: { place: 'marketing', role: 'CRM' }, [fin]: { place: 'finance', nick: 'Фёдор' }, [side]: { kind: 'project' } });

test('meeting: one head per department, the nekit and projects stay out', () => {
  const hs = mt.heads();
  assert.deepEqual(hs.map((h) => [h.name, h.dept]), [['Глеб', 'Маркетинг'], ['Фёдор', 'Деньги']]);
  assert.ok(!mt.staff().some((p) => p.id === mt.nekitProject().id || p.id === side));
});

test('meeting: facts carry the plan, the pulse and what waits for Kai', () => {
  kvSet('mkt_plan', { period: '2026-12', currency: 'USD', targets: { qualified: 10 } });
  mkt.addTask({ dept: 'head', title: 'Решить бюджет на Threads', status: 'ждёт Кая' });
  const f = mt.facts({ since: Date.now() - 86400000 });
  assert.match(f, /квалифицированные заявки 10/);
  assert.match(f, /Воронка за 7 дней/);
  assert.match(f, /Решить бюджет на Threads/);
});

const settle = async (id, ok, ms = 8000) => { const end = Date.now() + ms; for (;;) { const m = mt.meetingById(id); if (ok(m) || Date.now() > end) return m; await new Promise((r) => setTimeout(r, 25)); } };
const who = (id) => mt.messages(id).map((x) => x.author);

test('meeting chat: the chair opens, people talk in turns and hear each other, two rounds, the chair closes', async () => {
  const stop = mt.startMeetings();
  let open; hold = new Promise((r) => { open = r; });
  try {
    const m = mt.startMeeting({ extra: 'Почему мало заявок' });
    assert.deepEqual(m.parts.map((p) => p.name), ['Глеб', 'Фёдор']);
    assert.throws(() => mt.startMeeting(), /уже идёт/);
    const closing = await settle(m.id, (x) => x.turn?.kind === 'close');
    assert.deepEqual(who(m.id), ['Некит', 'Глеб', 'Фёдор', 'Некит', 'Глеб', 'Фёдор']);
    const p = get('SELECT prompt FROM runs WHERE id = ?', closing.run_id).prompt;
    assert.match(p, /Пункт Кая: Почему мало заявок[\s\S]*Глеб: Реплика[\s\S]*Некит: Свожу/);
    // Цифры идут ведущему на открытие и закрытие и каждому на первую реплику, не на каждую.
    const glebTurns = mt.messages(m.id).filter((x) => x.author === 'Глеб');
    assert.equal(glebTurns.length, 2);
    // Ведущий сохраняет итог инструментом во время закрывающей реплики.
    const done = await mt.finishMeeting({ meeting_id: m.id, summary: 'Заявок 3 из 10. Маркетинг в темпе.', asks: ['Бюджет на Threads: 1А $100, 1Б $0'],
      tasks: [{ owner: 'глеб', title: 'Две серии постов в Threads', due: 'пт', mkt_dept: 'content' }, { owner: 'Фёдор', title: 'Свести расходы' }, { owner: 'Кай', title: 'Ответить про бюджет' }] });
    assert.equal(done.status, 'готово');
    const [a, b, c] = done.tasks;
    assert.equal(get('SELECT dept, owner FROM mkt_tasks WHERE id = ?', a.mkt_id).dept, 'content');
    assert.equal(a.owner, 'Глеб');
    assert.ok(b.sent && !b.mkt_id);
    assert.ok(get("SELECT id FROM runs WHERE project_id = ? AND prompt LIKE '%Свести расходы%'", fin));
    assert.ok(!c.sent && !c.mkt_id);
    assert.match(mt.card(done), /Собрание №\d+[\s\S]*Ждёт тебя[\s\S]*Глеб: Две серии постов в Threads, до пт/);
    open(); hold = null;
    await settle(m.id, (x) => !x.turn);
    assert.equal(who(m.id).at(-1), 'Некит', 'the closing line lands in the chat too');
    await assert.rejects(mt.finishMeeting({ meeting_id: m.id, summary: 'ещё раз' }), /уже сохранён/);
    const s = mt.meetingsState();
    assert.equal(s.current, null);
    assert.equal(s.recent[0].id, m.id);
    assert.ok(s.recent[0].msgs.length >= 7);
    assert.match(mt.facts({ since: done.finished_at }), /Задачи с прошлого собрания[\s\S]*Две серии постов в Threads, срок пт \[сделать\]/);
  } finally { hold = null; open(); stop(); }
});

test('meeting chat: Kai writes in, the one he names answers next; «подвести итог» closes; no tool = the closing line is the summary', async () => {
  const stop = mt.startMeetings();
  let release;
  hold = new Promise((resolve) => { release = resolve; });
  try {
    let go; holdAll = new Promise((r) => { go = r; });
    const m = mt.startMeeting();
    mt.say(m.id, 'Фёдор, сколько ушло на рекламу?'); // пока ведущий открывает
    holdAll = null; go();
    await settle(m.id, () => mt.messages(m.id).some((x) => x.text.startsWith('Отвечаю Каю')));
    const msgs = mt.messages(m.id), k = msgs.findIndex((x) => x.author === 'Кай');
    const reply = msgs.find((x) => x.text.startsWith('Отвечаю Каю'));
    assert.equal(reply.author, 'Фёдор');
    assert.ok(msgs.indexOf(reply) > k);
    const w = mt.wrapUp(m.id);
    release();
    assert.ok(w.status !== 'идёт' || w.turn?.kind === 'close' || (w.queue.length === 1 && w.queue[0].kind === 'close'), 'only the closing line is left');
    const done = await settle(m.id, (x) => x.status !== 'идёт');
    assert.equal(done.status, 'готово');
    assert.match(done.summary, /Решили усилить Threads/);
    assert.throws(() => mt.say(m.id, 'ещё'), /закончилось/);
  } finally { hold = null; release(); stop(); }
});

test('department meeting: its head chairs, the rest of the department talks', async () => {
  const stop = mt.startMeetings();
  try {
    assert.deepEqual(mt.lineup('marketing').people.map((p) => p.name), ['Ника']);
    assert.equal(mt.lineup('marketing').chair.name, 'Глеб');
    assert.throws(() => mt.startMeeting({ place: 'нет' }), /Нет такого отдела/);
    const m = mt.startMeeting({ place: 'marketing' });
    const fin_ = mt.startMeeting({ place: 'finance' }); // отделы идут независимо
    assert.throws(() => mt.startMeeting({ place: 'marketing' }), /уже идёт/);
    const done = await settle(m.id, (x) => x.status !== 'идёт');
    assert.deepEqual([...new Set(who(m.id))], ['Глеб', 'Ника']);
    assert.match(get("SELECT prompt FROM runs WHERE prompt LIKE ? ORDER BY id DESC LIMIT 1", `%${mt.titleOf(m)}%`).prompt, /Собрание отдела «Маркетинг»/);
    assert.match(mt.card(done), /Собрание отдела «Маркетинг» №\d+/);
    const f = await settle(fin_.id, (x) => x.status !== 'идёт');
    assert.deepEqual(who(f.id), ['Фёдор'], 'alone in the department: one closing line');
    const s = mt.meetingsState();
    assert.equal(s.places.marketing.recent[0].id, m.id);
    assert.ok(!s.recent.some((x) => x.id === m.id));
    assert.equal(s.places.finance.chair, 'Фёдор');
  } finally { stop(); }
});
