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
