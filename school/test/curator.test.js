import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCurator, pickPosts } from '../src/curator.js';
import { agentEngine, apiEngine, pickEngine, transcript } from '../src/engines.js';
import { OWNER, seedPosts, setup } from './helpers.js';

function fakeClient(reply = 'Смотри урок «Первые клиенты».', stop = 'end_turn') {
  const calls = [];
  return { calls, beta: { messages: { create: async (req) => { calls.push(req); return { stop_reason: stop, content: [{ type: 'text', text: reply }] }; } } } };
}

test('pickPosts ranks by shared word stems, titles first', () => {
  const posts = [
    { id: 1, title: 'Промпты', text: 'про нейросети' },
    { id: 2, title: 'Нейросети для бизнеса', text: 'текст' },
    { id: 3, title: 'Другое', text: 'ничего общего' },
  ];
  assert.deepEqual(pickPosts(posts, 'Какие нейросетью пользоваться?').map((l) => l.id), [2, 1]);
  assert.deepEqual(pickPosts(posts, '??'), []);
});

test('ask sends posts in the cached system prompt, saves the turn, links mentioned posts', async () => {
  const { config, store } = setup({ ANTHROPIC_API_KEY: 'x' });
  const { paid } = seedPosts(store);
  const client = fakeClient();
  const curator = createCurator({ config, store, engine: apiEngine(config, client) });
  const answer = await curator.ask(5, 'Где взять клиентов?');
  assert.deepEqual(answer.posts, [{ id: paid, title: 'Первые клиенты' }]);
  const req = client.calls[0];
  assert.equal(req.model, 'claude-opus-5-5');
  assert.equal(req.fallbacks, 'default');
  assert.deepEqual(req.output_config, { effort: 'low' });
  assert.match(req.system[1].text, /Ищем клиентов через нейросети/);
  assert.deepEqual(req.system[1].cache_control, { type: 'ephemeral', ttl: '1h' });
  assert.deepEqual(req.messages, [{ role: 'user', content: 'Где взять клиентов?' }]);

  await curator.ask(5, 'А ещё?');
  assert.deepEqual(client.calls[1].messages.map((m) => m.role), ['user', 'assistant', 'user']);
});

test('daily limit counts questions; the owner has none', async () => {
  const { config, store } = setup({ ANTHROPIC_API_KEY: 'x', CURATOR_DAILY_LIMIT: '2' });
  const curator = createCurator({ config, store, engine: apiEngine(config, fakeClient()) });
  assert.equal(curator.remainingToday(5), 2);
  await curator.ask(5, 'раз');
  await curator.ask(5, 'два');
  assert.equal(curator.remainingToday(5), 0);
  assert.equal(curator.remainingToday(OWNER), Infinity);
});

test('a refusal becomes a polite answer; no engine means disabled', async () => {
  const { config, store } = setup();
  assert.equal(createCurator({ config, store, engine: null }).enabled, false);
  const curator = createCurator({ config, store, engine: apiEngine(config, fakeClient('', 'refusal')) });
  assert.match((await curator.ask(5, 'вопрос')).text, /не смогу ответить/);
});

test('pickEngine: the server Claude login by default, an API key when given, or off', () => {
  assert.equal(pickEngine(setup().config).name, 'claude');
  assert.equal(pickEngine(setup({ ANTHROPIC_API_KEY: 'x' }).config).name, 'api');
  assert.equal(pickEngine(setup({ ANTHROPIC_API_KEY: 'x', CURATOR_ENGINE: 'claude' }).config).name, 'claude');
  assert.equal(pickEngine(setup({ CURATOR_ENGINE: 'off' }).config), null);
  assert.equal(pickEngine(setup({ CURATOR_ENGINE: 'api' }).config), null);
});

test('transcript folds earlier turns into one prompt', () => {
  assert.equal(transcript([], 'вопрос'), 'вопрос');
  const t = transcript([{ role: 'user', content: 'раз' }, { role: 'assistant', content: 'два' }], 'три');
  assert.match(t, /Участник: раз\n\nКуратор: два/);
  assert.match(t, /три$/);
});

function fakeQuery(result = { type: 'result', subtype: 'success', is_error: false, result: 'Смотри «Первые клиенты».' }, delay = 0) {
  const calls = [];
  let running = 0;
  const query = ({ prompt, options }) => {
    calls.push({ prompt, options });
    return (async function* () {
      running++;
      calls.maxRunning = Math.max(calls.maxRunning ?? 0, running);
      await new Promise((r) => setTimeout(r, delay));
      yield { type: 'system', subtype: 'init' };
      running--;
      yield result;
    })();
  };
  return { calls, query };
}

test('agent engine runs Claude with every tool off and the posts in the system prompt', async () => {
  const { config, store } = setup();
  const { paid } = seedPosts(store);
  const fake = fakeQuery();
  const curator = createCurator({ config, store, engine: agentEngine(config, { query: fake.query }) });
  const answer = await curator.ask(5, 'Где взять клиентов?');
  assert.equal(answer.text, 'Смотри «Первые клиенты».');
  assert.deepEqual(answer.posts, [{ id: paid, title: 'Первые клиенты' }]);
  const { prompt, options } = fake.calls[0];
  assert.equal(prompt, 'Где взять клиентов?');
  assert.deepEqual(options.tools, []);
  assert.deepEqual(options.allowedTools, []);
  assert.deepEqual(options.mcpServers, {});
  assert.deepEqual(options.settingSources, []);
  assert.equal(options.maxTurns, 1);
  assert.equal(options.persistSession, false);
  assert.equal(options.env.ENABLE_CLAUDEAI_MCP_SERVERS, 'false');
  assert.match(options.systemPrompt, /Ищем клиентов через нейросети/);
  assert.match(options.cwd, /curator$/);
  await curator.ask(5, 'А ещё?');
  assert.match(fake.calls[1].prompt, /Участник: Где взять клиентов\?/);
});

test('agent engine reports an error result and limits parallel runs', async () => {
  const { config } = setup();
  const failing = agentEngine(config, { query: fakeQuery({ type: 'result', subtype: 'error_max_turns', is_error: true }).query });
  await assert.rejects(failing.complete({ system: 's', knowledge: 'k', history: [], question: 'q' }), /error_max_turns/);

  const fake = fakeQuery(undefined, 20);
  const engine = agentEngine(config, { query: fake.query, maxParallel: 2 });
  const ask = { system: 's', knowledge: 'k', history: [], question: 'q' };
  const replies = await Promise.all([1, 2, 3, 4, 5].map(() => engine.complete(ask)));
  assert.equal(replies.length, 5);
  assert.equal(fake.calls.maxRunning, 2);
});
