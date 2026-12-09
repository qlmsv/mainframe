// Мои задачи владельца (Kai 9.12.2026): свой список в базе мейнфрейма. Без Мака и Напоминаний Apple:
// пульт и Некит читают и пишут его напрямую, ничего не ходит наружу.
import { bus } from './bus.js';
import { all, get, now, run } from './db.js';

const DAY = 864e5;
export const TODO_MAX = 300;

const clean = (title) => String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, TODO_MAX);
const one = (id) => get('SELECT id, title, created_at, done_at FROM todos WHERE id = ?', Number(id));

/** Открытые задачи по порядку добавления и сделанные за сутки (их можно вернуть). */
export function listTodos(at = now()) {
  return {
    open: all('SELECT id, title, created_at FROM todos WHERE done_at IS NULL ORDER BY id'),
    done: all('SELECT id, title, created_at, done_at FROM todos WHERE done_at >= ? ORDER BY done_at DESC LIMIT 20', at - DAY),
  };
}

export function addTodo(title) {
  const t = clean(title);
  if (!t) throw new Error('Пустая задача');
  const id = Number(run('INSERT INTO todos (title, created_at) VALUES (?, ?)', t, now()).lastInsertRowid);
  bus.change('todo', id);
  return one(id);
}

/** Отметить сделанной или вернуть в список. */
export function setTodoDone(id, done = true) {
  if (!one(id)) throw new Error('Нет такой задачи');
  run('UPDATE todos SET done_at = ? WHERE id = ?', done ? now() : null, Number(id));
  bus.change('todo', Number(id));
  return one(id);
}

export function renameTodo(id, title) {
  const t = clean(title);
  if (!t) throw new Error('Пустая задача');
  if (!one(id)) throw new Error('Нет такой задачи');
  run('UPDATE todos SET title = ? WHERE id = ?', t, Number(id));
  bus.change('todo', Number(id));
  return one(id);
}

export function deleteTodo(id) {
  if (!one(id)) throw new Error('Нет такой задачи');
  run('DELETE FROM todos WHERE id = ?', Number(id));
  bus.change('todo', Number(id));
  return { ok: true };
}

