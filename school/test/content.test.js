import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseFrontmatter, syncContent } from '../src/content.js';
import { ROOT } from '../src/config.js';
import { setup } from './helpers.js';

function tmpContent(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'school-content-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}

test('frontmatter: strings, booleans, quotes, no block', () => {
  assert.deepEqual(parseFrontmatter('---\ntitle: "Пост: 1"\nfree: true\n---\nТекст'), { meta: { title: 'Пост: 1', free: true }, body: 'Текст' });
  assert.deepEqual(parseFrontmatter('Просто текст'), { meta: {}, body: 'Просто текст' });
});

test('sync: rubrics in order, posts with dates, unchanged skipped, deleted removed', () => {
  const { store } = setup();
  const dir = tmpContent({
    '02-money/_rubric.md': '---\ntitle: Заработок\nemoji: 💰\n---',
    '02-money/old.md': '---\ntitle: Старое\ndate: 2026-11-01\n---\nТекст',
    '02-money/new.md': '---\ntitle: Новое\nfree: true\ndate: 2026-12-01\n---\n**Жирный** текст',
    '01-news/_rubric.md': '---\ntitle: Новости\n---',
  });
  assert.deepEqual(syncContent(store, dir), { rubrics: 2, posts: 2, changed: 2, removed: 0 });
  assert.deepEqual(store.rubrics().map((r) => r.title), ['Новости', 'Заработок']);
  assert.deepEqual(store.feed().map((p) => [p.title, Number(p.free)]), [['Новое', 1], ['Старое', 0]]);
  assert.match(store.postBySlug('money/new').html, /<b>Жирный<\/b>/);
  assert.equal(store.postBySlug('money/new').text, 'Жирный текст');

  assert.equal(syncContent(store, dir).changed, 0);
  fs.rmSync(path.join(dir, '02-money/old.md'));
  assert.equal(syncContent(store, dir).removed, 1);
  assert.equal(store.postBySlug('money/old'), null);
});

test('posts published through the bot survive a sync', () => {
  const { store } = setup();
  const dir = tmpContent({ '01-news/_rubric.md': '---\ntitle: Новости\n---' });
  syncContent(store, dir);
  store.upsertPost({ slug: 'tg/1/2', rubric: 'news', title: 'Из бота', html: '', text: '', source: 'bot' });
  assert.equal(syncContent(store, dir).removed, 0);
  assert.ok(store.postBySlug('tg/1/2'));
});

test('the bundled content folder loads', () => {
  const { store } = setup();
  const r = syncContent(store, path.join(ROOT, 'content'));
  assert.ok(r.rubrics >= 6 && r.posts >= 1);
  assert.ok(store.posts().every((p) => p.title && p.html));
});
