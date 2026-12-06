import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickStyles, rankTopPosts, STYLES, PIPELINE_NETWORKS, postsPrompt } from '../src/pipeline-core.js';

const H = 3600000;
const NOW = Date.parse('2026-12-06T09:00:00Z');
const long = (s) => `${s} `.repeat(30);
const chan = (username, posts) => ({ username, title: username, base: `https://t.me/${username}`, posts });
const old = (id, views) => ({ id, at: NOW - (30 + id) * H, text: long(`старый пост номер ${id}`), views });

test('networks get different styles on one day, and each network changes style the next day', () => {
  const a = pickStyles(100);
  const b = pickStyles(101);
  assert.equal(new Set(PIPELINE_NETWORKS.map((n) => a[n].id)).size, PIPELINE_NETWORKS.length);
  for (const n of PIPELINE_NETWORKS) assert.notEqual(a[n].id, b[n].id);
  assert.notEqual(pickStyles(100, PIPELINE_NETWORKS, 0).threads.id, pickStyles(100, PIPELINE_NETWORKS, 1).threads.id);
  assert.ok(STYLES.includes(pickStyles(-5).telegram));
});

test('the top post is the one far above its channel average, ads and short posts are dropped', () => {
  const channels = [
    chan('big', [old(1, 10000), old(2, 10000), old(3, 10000), { id: 9, at: NOW - 30 * H, text: long('нейросети пишут код за программистов'), views: 12000 }]),
    chan('small', [old(1, 500), old(2, 500), old(3, 500), { id: 7, at: NOW - 28 * H, text: long('агенты для отдела продаж экономят время'), views: 2000 },
      { id: 8, at: NOW - 20 * H, text: long('#реклама купите курс'), views: 9000 }, { id: 6, at: NOW - 20 * H, text: 'коротко', views: 9000 }]),
  ];
  const { picked } = rankTopPosts(channels, { now: NOW, limit: 2 });
  assert.equal(picked[0].key, 'small:7');
  assert.equal(picked[1].key, 'big:9');
  assert.equal(picked[0].link, 'https://t.me/small/7');
});

test('a post already used or the same story in another channel is taken once', () => {
  const story = long('OpenAI выпустила новую модель для агентов');
  const channels = [
    chan('a', [old(1, 100), old(2, 100), old(3, 100), { id: 5, at: NOW - 26 * H, text: story, views: 400 }]),
    chan('b', [old(1, 100), old(2, 100), old(3, 100), { id: 5, at: NOW - 26 * H, text: `${story} подробности`, views: 300 }]),
  ];
  assert.equal(rankTopPosts(channels, { now: NOW, limit: 3 }).picked.length, 1);
  assert.equal(rankTopPosts(channels, { now: NOW, limit: 3, used: [{ key: 'a:5', text: story }] }).picked.length, 0);
});

test('the posts prompt names every network with its style', () => {
  const styles = pickStyles(3);
  const p = postsPrompt({ channel: 'x', views: 10, ratio: 2, text: 'текст' }, styles);
  for (const n of PIPELINE_NETWORKS) assert.match(p, new RegExp(`- ${n}: «${styles[n].name}»`));
});
