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
  assert.deepEqual(parseFrontmatter('---\ntitle: "Урок: 1"\nfree: true\n---\nТекст'), { meta: { title: 'Урок: 1', free: true }, body: 'Текст' });
  assert.deepEqual(parseFrontmatter('Просто текст'), { meta: {}, body: 'Просто текст' });
});

test('sync: sections and lessons in order, unchanged files skipped, deleted files removed', () => {
  const { store } = setup();
  const dir = tmpContent({
    '02-money/_section.md': '---\ntitle: Деньги\nemoji: 💰\n---',
    '02-money/02-b.md': '---\ntitle: Второй\n---\nТекст два',
    '02-money/01-a.md': '---\ntitle: Первый\nfree: true\n---\n**Жирный** текст',
    '01-start/_section.md': '---\ntitle: Старт\n---',
  });
  assert.deepEqual(syncContent(store, dir), { sections: 2, lessons: 2, changed: 2, removed: 0 });
  const catalog = store.catalog(1);
  assert.deepEqual(catalog.map((s) => s.title), ['Старт', 'Деньги']);
  assert.deepEqual(catalog[1].lessons.map((l) => [l.title, l.free]), [['Первый', true], ['Второй', false]]);
  assert.match(store.lessonBySlug('money/a').html, /<b>Жирный<\/b>/);
  assert.equal(store.lessonBySlug('money/a').text, 'Жирный текст');

  assert.equal(syncContent(store, dir).changed, 0);
  fs.rmSync(path.join(dir, '02-money/02-b.md'));
  assert.equal(syncContent(store, dir).removed, 1);
  assert.equal(store.lessonBySlug('money/b'), null);
});

test('lessons added through the bot survive a sync', () => {
  const { store } = setup();
  const dir = tmpContent({ '01-start/_section.md': '---\ntitle: Старт\n---' });
  syncContent(store, dir);
  store.upsertLesson({ slug: 'bot/1', section: 'start', title: 'Из бота', html: '', text: '', source: 'bot' });
  assert.equal(syncContent(store, dir).removed, 0);
  assert.ok(store.lessonBySlug('bot/1'));
});

test('the bundled content folder loads', () => {
  const { store } = setup();
  const r = syncContent(store, path.join(ROOT, 'content'));
  assert.ok(r.sections >= 5 && r.lessons >= 1);
  assert.ok(store.lessons().every((l) => l.title && l.html));
});
