import './_env.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
const { run, get, kvSet, now } = await import('../src/db.js');
const agent = await import('../src/agent.js');
const mt = await import('../src/meeting.js');
const mkt = await import('../src/mkt.js');

// Без модели: каждый прогон сразу отвечает текстом из своего промпта.
let hold = null; // when set, the nekit's run waits for it: he calls meeting_finish while it runs
agent.setQueryForTests(({ prompt }) => {
  const chair = /ведёшь собрание/.test(String(prompt));
  const text = chair ? 'Итог: заявок 3 против плана 10, маркетинг держит темп, продажи отстают. Решили усилить Threads.' : 'Доклад: заявок 3, застряло одобрение постов.';
  const it = (async function* () {
    yield { type: 'system', subtype: 'init', session_id: 's1', model: 'fake', tools: [], mcp_servers: [] };
    if (chair && hold) await hold;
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

const settle = async (id, st) => { for (let i = 0; i < 100; i++) { const m = mt.meetingById(id); if (st.includes(m.status)) return m; await new Promise((r) => setTimeout(r, 30)); } return mt.meetingById(id); };

test('meeting: heads report, the nekit sums up, tasks go out, a second meeting waits', async () => {
  const stop = mt.startMeetings();
  let open; hold = new Promise((r) => { open = r; });
  try {
    const m = mt.startMeeting({ extra: 'Почему мало заявок' });
    assert.equal(m.parts.length, 2);
    assert.throws(() => mt.startMeeting(), /уже идёт/);
    const chairing = await settle(m.id, ['итог', 'готово', 'ошибка']);
    assert.ok(chairing.run_id, 'the nekit got the floor');
    assert.match(get('SELECT prompt FROM runs WHERE id = ?', chairing.run_id).prompt, /Пункт Кая: Почему мало заявок[\s\S]*Доклад: заявок 3/);
    // Некит сохраняет итог инструментом раньше, чем закончится его прогон.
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
    await assert.rejects(mt.finishMeeting({ meeting_id: m.id, summary: 'ещё раз' }), /уже сохранён/);
    const s = mt.meetingsState();
    assert.equal(s.current, null);
    assert.equal(s.recent[0].id, m.id);
    // Следующее собрание считает с конца прошлого и видит его задачи.
    assert.match(mt.facts({ since: done.finished_at }), /Задачи с прошлого собрания[\s\S]*Две серии постов в Threads, срок пт \[сделать\]/);
  } finally { hold = null; open(); stop(); }
});

test('meeting: the nekit answered without the tool, his answer becomes the summary', async () => {
  const stop = mt.startMeetings();
  try {
    const m = mt.startMeeting();
    const done = await settle(m.id, ['готово', 'ошибка']);
    assert.equal(done.status, 'готово');
    assert.match(done.summary, /Решили усилить Threads/);
  } finally { stop(); }
});

test('department meeting: its head chairs, the rest of the department reports, tasks go to them', async () => {
  const stop = mt.startMeetings();
  let open; hold = new Promise((r) => { open = r; });
  try {
    assert.deepEqual(mt.lineup('marketing').people.map((p) => p.name), ['Ника']);
    assert.equal(mt.lineup('marketing').chair.name, 'Глеб');
    assert.equal(mt.lineup('finance').people.length, 0);
    assert.throws(() => mt.startMeeting({ place: 'нет' }), /Нет такого отдела/);
    const m = mt.startMeeting({ place: 'marketing' });
    assert.equal(m.place, 'marketing');
    assert.deepEqual(m.parts.map((p) => p.name), ['Ника']);
    // Отдел и общее собрание идут независимо.
    const fin = mt.startMeeting({ place: 'finance' });
    assert.throws(() => mt.startMeeting({ place: 'marketing' }), /уже идёт/);
    const chairing = await settle(m.id, ['итог', 'готово', 'ошибка']);
    assert.equal(get('SELECT project_id FROM runs WHERE id = ?', chairing.run_id).project_id, gleb);
    assert.match(get('SELECT prompt FROM runs WHERE id = ?', chairing.run_id).prompt, /Собрание отдела «Маркетинг»[\s\S]*Доклады сотрудников отдела/);
    const done = await mt.finishMeeting({ meeting_id: m.id, summary: 'Отдел в темпе.', tasks: [{ owner: 'Ника', title: 'Дожать три заявки', mkt_dept: 'crm' }] });
    assert.match(mt.card(done), /Собрание отдела «Маркетинг» №\d+/);
    const s = mt.meetingsState();
    assert.equal(s.places.marketing.recent[0].id, m.id);
    assert.ok(!s.recent.some((x) => x.id === m.id), 'the company list keeps only company meetings');
    assert.equal(s.places.finance.chair, 'Фёдор');
    open(); hold = null;
    await settle(fin.id, ['готово', 'ошибка']);
  } finally { hold = null; open(); stop(); }
});
