import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.PORT = '0';
const todos = await import('../src/todos.js');
const { run } = await import('../src/db.js');
const { startWeb } = await import('../src/web.js');

test('my tasks: add, tick, untick, rename, delete, all in the mainframe database', () => {
  run('DELETE FROM todos');
  assert.throws(() => todos.addTodo('   '), /Пустая задача/);
  const a = todos.addTodo('  Позвонить   бухгалтеру \n'), b = todos.addTodo('Оплатить сервер');
  assert.equal(a.title, 'Позвонить бухгалтеру');
  assert.deepEqual(todos.listTodos().open.map((x) => x.title), ['Позвонить бухгалтеру', 'Оплатить сервер']);
  todos.setTodoDone(a.id, true);
  let l = todos.listTodos();
  assert.deepEqual(l.open.map((x) => x.id), [b.id]);
  assert.deepEqual(l.done.map((x) => x.id), [a.id]);
  // Сделанное вчера и раньше из списка уходит.
  assert.equal(todos.listTodos(Date.now() + 2 * 864e5).done.length, 0);
  todos.setTodoDone(a.id, false);
  assert.equal(todos.listTodos().open.length, 2);
  assert.equal(todos.renameTodo(b.id, 'Оплатить AWS').title, 'Оплатить AWS');
  todos.deleteTodo(b.id);
  assert.throws(() => todos.deleteTodo(b.id), /Нет такой задачи/);
  assert.equal(todos.addTodo('x'.repeat(500)).title.length, todos.TODO_MAX);
});

test('my tasks over HTTP: the pult needs no Mac for them', async (t) => {
  run('DELETE FROM todos');
  const server = await startWeb();
  t.after(() => new Promise((done) => server.close(done)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (route, method = 'GET', body) => fetch(base + route, { method, headers: { 'x-mf-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const made = await (await call('/api/todos', 'POST', { title: 'Купить билеты' })).json();
  assert.equal(made.title, 'Купить билеты');
  assert.equal((await call('/api/todos', 'POST', { title: ' ' })).status, 400);
  assert.equal((await call(`/api/todos/${made.id}`, 'PATCH', {})).status, 400);
  assert.equal((await call('/api/todos/abc', 'PATCH', { done: true })).status, 400);
  assert.equal((await call(`/api/todos/${made.id}`, 'PATCH', { done: true })).status, 200);
  let list = await (await call('/api/todos')).json();
  assert.deepEqual([list.open.length, list.done[0].title], [0, 'Купить билеты']);
  assert.equal((await call(`/api/todos/${made.id}`, 'DELETE')).status, 200);
  list = await (await call('/api/todos')).json();
  assert.deepEqual(list, { open: [], done: [] });
  assert.equal((await call('/api/reminders')).status, 404);
});
