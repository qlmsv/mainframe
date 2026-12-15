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
