import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedPosts, setup } from './helpers.js';

const DAY = 24 * 3600 * 1000;

test('grantDays stacks on top of remaining time and 0 revokes', () => {
  const { store, clock } = setup();
  assert.equal(store.grantDays(7, 10), clock.t + 10 * DAY);
  assert.equal(store.grantDays(7, 5), clock.t + 15 * DAY);
  store.grantDays(7, 0);
  assert.ok(!store.hasAccess(7));
});

test('feed: newest first, by rubric, paged by cursor', () => {
  const { store, clock } = setup();
  const { free, paid } = seedPosts(store);
  const third = store.upsertPost({ slug: 'tg/1/1', rubric: 'money', title: 'Свежее', html: '', text: '', source: 'bot' });
  assert.equal(Number(store.post(third).created_at), clock.t);
  assert.deepEqual(store.feed().map((p) => Number(p.id)), [third, paid, free]);
  assert.deepEqual(store.feed({ rubric: 'money' }).map((p) => Number(p.id)), [third, paid]);
  const first = store.feed({ limit: 1 })[0];
  assert.deepEqual(store.feed({ limit: 5, before: { createdAt: Number(first.created_at), id: Number(first.id) } }).map((p) => Number(p.id)), [paid, free]);
  assert.deepEqual(store.rubrics().map((r) => [r.slug, r.count]), [['money', 2], ['about', 1]]);
});

test('a re-synced post keeps its date; setFree and deletePost', () => {
  const { store, clock } = setup();
  const { paid } = seedPosts(store);
  const before = Number(store.post(paid).created_at);
  clock.t += DAY;
  store.upsertPost({ slug: 'money/clients', rubric: 'money', title: 'Первые клиенты v2', html: '', text: '', source: 'file' });
  assert.equal(Number(store.post(paid).created_at), before);
  assert.equal(store.post(paid).title, 'Первые клиенты v2');
  assert.ok(store.setFree(paid, true));
  assert.equal(Number(store.post(paid).free), 1);
  assert.ok(store.deletePost(paid));
  assert.equal(store.post(paid), null);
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
