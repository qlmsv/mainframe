import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCurator, pickLessons } from '../src/curator.js';
import { OWNER, seedLessons, setup } from './helpers.js';

function fakeClient(reply = 'Смотри урок «Первые клиенты».', stop = 'end_turn') {
  const calls = [];
  return { calls, beta: { messages: { create: async (req) => { calls.push(req); return { stop_reason: stop, content: [{ type: 'text', text: reply }] }; } } } };
}

test('pickLessons ranks by shared word stems, titles first', () => {
  const lessons = [
    { id: 1, title: 'Промпты', text: 'про нейросети' },
    { id: 2, title: 'Нейросети для бизнеса', text: 'текст' },
    { id: 3, title: 'Другое', text: 'ничего общего' },
  ];
  assert.deepEqual(pickLessons(lessons, 'Какие нейросетью пользоваться?').map((l) => l.id), [2, 1]);
  assert.deepEqual(pickLessons(lessons, '??'), []);
});

test('ask sends lessons in the cached system prompt, saves the turn, links mentioned lessons', async () => {
  const { config, store } = setup({ ANTHROPIC_API_KEY: 'x' });
  const { paid } = seedLessons(store);
  const client = fakeClient();
  const curator = createCurator({ config, store, client });
  const answer = await curator.ask(5, 'Где взять клиентов?');
  assert.deepEqual(answer.lessons, [{ id: paid, title: 'Первые клиенты' }]);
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
  const curator = createCurator({ config, store, client: fakeClient() });
  assert.equal(curator.remainingToday(5), 2);
  await curator.ask(5, 'раз');
  await curator.ask(5, 'два');
  assert.equal(curator.remainingToday(5), 0);
  assert.equal(curator.remainingToday(OWNER), Infinity);
});

test('a refusal becomes a polite answer; no key means disabled', async () => {
  const { config, store } = setup();
  assert.equal(createCurator({ config, store }).enabled, false);
  const curator = createCurator({ config, store, client: fakeClient('', 'refusal') });
  assert.match((await curator.ask(5, 'вопрос')).text, /не смогу ответить/);
});
