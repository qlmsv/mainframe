import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const m = await import('../src/mkt.js');

test('marketing board: a task moves through the columns, head sees every department', () => {
  const t = m.addTask({ dept: 'crm', title: 'Напомнить заявкам про созвон', owner: 'CRM-маркетинг', by: 'Руководитель маркетинга' });
  assert.equal(t.status, 'сделать');
  assert.equal(m.updateTask(t.id, { status: 'ждёт Кая' }).status, 'ждёт Кая');
  assert.throws(() => m.updateTask(t.id, { status: 'куда-то' }));
  assert.throws(() => m.addTask({ dept: 'nope', title: 'x' }));
  assert.throws(() => m.addTask({ dept: 'crm', title: '  ' }));
  m.addTask({ dept: 'growth', title: 'Выключить divan_c' });
  assert.equal(m.board({ dept: 'head' }).tasks.length, 2);
  assert.equal(m.board({ dept: 'crm' }).tasks.length, 1);
  assert.match(m.tasksText({ dept: 'head', owner: 'crm-маркетинг' }), /#\d+ \[ждёт Кая\] CRM-маркетинг/);
});

test('marketing board: reports go to the live feed, an unknown kind becomes «отчёт»', () => {
  m.addReport({ dept: 'head', kind: 'решение', text: '1А: выключить divan_c\n1Б: оставить', author: 'Руководитель маркетинга' });
  m.addReport({ dept: 'crm', kind: 'что-то', text: 'Сделано: 3 напоминания' });
  const b = m.board({ dept: 'head' });
  assert.equal(b.reports.length, 2);
  assert.ok(b.reports.some((r) => r.kind === 'отчёт'));
  assert.equal(m.board({ dept: 'crm' }).reports.length, 1);
  assert.throws(() => m.addReport({ dept: 'crm', text: '' }));
});

test('content pipeline: top of the day, styles in rotation, posts, video bank', () => {
  const a = m.addTop({ source: '@aiffring', title: 'Бесплатный гайд по Claude Code', url: 'https://t.me/aiffring/1', views: 2705, forwards: 150 });
  assert.equal(m.addTop({ source: '@aiffring', title: 'то же', url: 'https://t.me/aiffring/1' }).dup, true);
  m.addTop({ source: 'Нейроцех', title: 'Вебинар', views: 900 });
  assert.deepEqual(m.topOf().map((r) => r.id)[0], a.id);
  assert.match(m.stylesText({ kind: 'текст' }), /ещё нет/);
  const s1 = m.addStyle({ kind: 'текст', name: 'История с цифрой', how: 'начать с цифры' }).id;
  const s2 = m.addStyle({ kind: 'текст', name: 'Список из 3 шагов' }).id;
  assert.throws(() => m.addStyle({ kind: 'текст', name: 'история с цифрой' }));
  assert.throws(() => m.addStyle({ kind: 'нет', name: 'x' }));
  assert.equal(m.styles({ kind: 'текст', network: 'threads' }).next.id, s1);
  const p = m.addPost({ network: 'threads', text: 'Пост', style_id: s1, top_id: a.id });
  assert.equal(p.status, 'черновик');
  assert.equal(m.styles({ kind: 'текст', network: 'threads' }).next.id, s2);
  assert.throws(() => m.addPost({ network: 'tiktok', text: 'x' }));
  m.updatePost(p.id, { status: 'вышел', views: 120, reactions: 4 });
  const st = m.styles({ kind: 'текст' }).rows.find((r) => r.id === s1);
  assert.equal(st.out, 1); assert.equal(Math.round(st.views), 120);
  const v = m.addVideo({ title: 'Как я отвечаю клиентам с ИИ', hook: 'Я не пишу клиентам сам', points: '1\n2\n3' });
  assert.throws(() => m.addVideo({ title: 'как я отвечаю клиентам с ии' }));
  assert.equal(m.updateVideo(v.id, { status: 'снять' }).status, 'снять');
  assert.throws(() => m.updateVideo(v.id, { status: 'куда' }));
  const c = m.board({ dept: 'content' }).content;
  assert.equal(c.top.length, 2); assert.equal(c.posts.length, 1); assert.equal(c.videos.length, 1); assert.equal(c.styles.length, 2);
  assert.equal(m.board({ dept: 'crm' }).content, undefined);
});
