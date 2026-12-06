import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedLessons, setup } from './helpers.js';

const DAY = 24 * 3600 * 1000;

test('grantDays stacks on top of remaining time and 0 revokes', () => {
  const { store, clock } = setup();
  const first = store.grantDays(7, 10);
  assert.equal(first, clock.t + 10 * DAY);
  assert.equal(store.grantDays(7, 5), clock.t + 15 * DAY);
  store.grantDays(7, 0);
  assert.ok(!store.hasAccess(7));
});

test('progress, neighbours and catalog', () => {
  const { store } = setup();
  const { free, paid } = seedLessons(store);
  store.setDone(1, free, true);
  store.setDone(1, free, true);
  assert.deepEqual(store.catalog(1).flatMap((s) => s.lessons.map((l) => l.done)), [true, false]);
  store.setDone(1, free, false);
  assert.deepEqual(store.catalog(1).flatMap((s) => s.lessons.map((l) => l.done)), [false, false]);
  assert.deepEqual(store.neighbours(free), { prev: null, next: { id: paid, title: 'Первые клиенты' } });
  assert.deepEqual(store.neighbours(paid).prev, { id: free, title: 'Как устроена школа' });
});

test('endingSoon lists cancelled Tribute subscriptions once', () => {
  const { store, clock } = setup();
  store.saveSubscription({ tgId: 1, status: 'cancelled', expiresAt: clock.t + DAY, source: 'tribute' });
  store.saveSubscription({ tgId: 2, status: 'active', expiresAt: clock.t + DAY, source: 'tribute' });
  store.saveSubscription({ tgId: 3, status: 'cancelled', expiresAt: clock.t + 10 * DAY, source: 'tribute' });
  assert.deepEqual(store.endingSoon(2 * DAY).map((s) => Number(s.tg_id)), [1]);
  store.markReminded(1);
  assert.deepEqual(store.endingSoon(2 * DAY), []);
});

test('curator history starts with the person and keeps the last turns', () => {
  const { store, clock } = setup();
  for (let i = 1; i <= 4; i++) store.saveCuratorTurn(9, `q${i}`, `a${i}`);
  assert.deepEqual(store.curatorHistory(9, 2).map((m) => m.content), ['q3', 'a3', 'q4', 'a4']);
  assert.equal(store.curatorQuestionsSince(9, clock.t - 1), 4);
  store.clearCurator(9);
  assert.deepEqual(store.curatorHistory(9, 2), []);
});

test('stats and user lookup by username', () => {
  const { store } = setup();
  store.touchUser({ id: 5, username: 'Kai', first_name: 'K' });
  assert.equal(Number(store.userByUsername('@kai').tg_id), 5);
  assert.equal(store.stats().users, 1);
});
