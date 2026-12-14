// Runs end to end through agent.js with a fake SDK query(): queue, status, result, pause, stop.
// No model, no network: setQueryForTests swaps the SDK call.
import './_env.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const { defaultProject, get } = await import('../src/db.js');
const agent = await import('../src/agent.js');

const seen = [];
let release = null; // when set, the fake run waits for it before answering
function fakeQuery({ prompt }) {
  const text = typeof prompt === 'string' ? prompt : '';
  seen.push(text);
  async function* gen() {
    yield { type: 'system', subtype: 'init', session_id: `s-${seen.length}`, model: 'fake', tools: [], mcp_servers: [] };
    if (release) await release;
    yield { type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: `s-${seen.length}` };
    yield { type: 'result', subtype: 'success', is_error: false, result: `ответ ${seen.length}`, session_id: `s-${seen.length}`,
      total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, num_turns: 1 };
  }
  const it = gen();
  it.interrupt = async () => { await it.return(); };
  return it;
}
agent.setQueryForTests(fakeQuery);
// recallContext starts the embedding worker; like the other end-to-end tests, leave once done.
after(async () => { agent.setQueryForTests(null); await agent.stopAgent(); setTimeout(() => process.exit(0), 100).unref(); });

const waitFor = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await delay(20); }
  throw new Error('не дождался');
};
const status = (id) => get('SELECT status, result FROM runs WHERE id = ?', id);

test('a run goes queued → done and keeps the final answer', async () => {
  const p = defaultProject();
  const id = agent.startRun({ projectId: p.id, prompt: 'привет', origin: 'cron' });
  await waitFor(() => status(id)?.status === 'done');
  assert.match(status(id).result, /^ответ \d+$/);
  assert.equal(agent.activeRuns().includes(id), false);
});

test('two runs of one project go one after another', async () => {
  const p = defaultProject();
  let open; release = new Promise((r) => { open = r; });
  const a = agent.startRun({ projectId: p.id, prompt: 'первая', origin: 'cron' });
  const b = agent.startRun({ projectId: p.id, prompt: 'вторая', origin: 'cron' });
  await waitFor(() => status(a)?.status === 'running');
  assert.equal(status(b).status, 'queued');
  open(); release = null;
  await waitFor(() => status(b)?.status === 'done');
  assert.equal(status(a).status, 'done');
});

test('stopRun stops a running run', async () => {
  const p = defaultProject();
  let open; release = new Promise((r) => { open = r; });
  const id = agent.startRun({ projectId: p.id, prompt: 'долгая', origin: 'cron' });
  await waitFor(() => status(id)?.status === 'running');
  assert.equal(agent.stopRun(id), true);
  open(); release = null;
  await waitFor(() => status(id)?.status !== 'running');
  assert.equal(status(id).status, 'stopped');
});

test('stopAll pauses automation and resumeAll lifts it', () => {
  agent.stopAll();
  assert.equal(agent.isPaused(), true);
  agent.resumeAll();
  assert.equal(agent.isPaused(), false);
});

test('pult chat uses GPT without replacing the Claude session or changing other runs', async () => {
  const p = defaultProject();
  const sid = get('SELECT session_id FROM projects WHERE id = ?', p.id).session_id;
  const prompts = [];
  agent.setGptAnswerForTests(async (prompt) => { prompts.push(prompt); return 'ответ GPT'; });
  try {
    const a = agent.startRun({ projectId: p.id, prompt: 'вопрос в пульте', origin: 'ui', pultChat: true });
    await waitFor(() => status(a)?.status === 'done');
    assert.equal(status(a).result, 'ответ GPT');
    assert.deepEqual({ ...get('SELECT model, session_id FROM runs WHERE id = ?', a) }, { model: 'gpt-pult', session_id: null });
    assert.equal(get('SELECT session_id FROM projects WHERE id = ?', p.id).session_id, sid);
    const b = agent.startRun({ projectId: p.id, prompt: 'уточнение в пульте', origin: 'ui', pultChat: true });
    await waitFor(() => status(b)?.status === 'done');
    assert.match(prompts[1], /вопрос в пульте/);
    assert.match(prompts[1], /уточнение в пульте/);
    const c = agent.startRun({ projectId: p.id, prompt: 'внутренняя задача', origin: 'ui' });
    await waitFor(() => status(c)?.status === 'done');
    assert.match(status(c).result, /^ответ \d+$/);
  } finally { agent.setGptAnswerForTests(null); }
});

test('stopRun cancels a GPT chat without writing a late answer', async () => {
  const p = defaultProject();
  let started = false;
  agent.setGptAnswerForTests((_prompt, { signal }) => new Promise((_resolve, reject) => {
    started = true;
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  try {
    const id = agent.startRun({ projectId: p.id, prompt: 'останови тест', origin: 'ui', pultChat: true });
    await waitFor(() => started);
    assert.equal(agent.stopRun(id), true);
    await waitFor(() => status(id)?.status === 'stopped');
    assert.equal(status(id).result, 'Остановлено');
  } finally { agent.setGptAnswerForTests(null); }
});

test('direct Telegram bot questions use GPT even when Claude has no access', async () => {
  const { kvSet } = await import('../src/db.js');
  const p = defaultProject();
  kvSet('claude_breaker', { open: true, fails: 4 });
  agent.setGptAnswerForTests(async () => 'ответ без Claude');
  try {
    const id = agent.startRun({ projectId: p.id, prompt: 'проверка Telegram', origin: 'bot' });
    await waitFor(() => status(id)?.status === 'done');
    assert.equal(status(id).result, 'ответ без Claude');
  } finally {
    agent.setGptAnswerForTests(null);
    kvSet('claude_breaker', { open: false, fails: 0 });
  }
});

test('one-off cleanup only consumes the current automatic schedule', async () => {
  const { createTask, fireTask, updateTask, dropFiredOneOffs, stopTasks } = await import('../src/scheduler.js');
  const { run } = await import('../src/db.js');
  const row = (id) => get('SELECT * FROM tasks WHERE id = ?', id);
  try {
    const id = createTask({ name:'future', cron:'0 9 31 12 *', prompt:'test' });
    const manual = fireTask(id, true);
    await waitFor(() => status(manual)?.status === 'done');
    run('UPDATE tasks SET last_run_at = ? WHERE id = ?', Date.now() - 7200000, id);
    dropFiredOneOffs();
    assert.equal(row(id).scheduled_at, null);
    const old = fireTask(id);
    updateTask(id, { cron:'0 9 30 12 *' });
    await waitFor(() => status(old)?.status === 'done');
    dropFiredOneOffs();
    assert.equal(row(id).scheduled_at, null);
    const current = fireTask(id);
    await waitFor(() => status(current)?.status === 'done');
    assert.ok(row(id).scheduled_at);
    run('UPDATE tasks SET scheduled_at = ? WHERE id = ?', Date.now() - 7200000, id);
    dropFiredOneOffs();
    assert.equal(row(id), undefined);
  } finally { stopTasks(); }
});
