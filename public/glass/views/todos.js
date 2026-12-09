// Pult: «Мои задачи» на Главной (Kai 9.12.2026: «просто отдельно в пульте мои задачи пусть будут»).
// Свой список в базе мейнфрейма (/api/todos), без Мака и Напоминаний Apple. Одна разметка для
// обычной Главной (панель) и для дашборда тем Планер, Стекло и Финансы (виджет).
import { D } from '../data.js';
import { clean, esc, scrub } from '../format.js';
import { I } from '../icons.js';
import { need } from '../parts.js';

const DONE_SHOWN = 5;
const t = (s) => esc(scrub(clean(s)));

function row(x, done) {
  const name = esc(clean(x.title));
  return `<li class="td${done ? ' td-done' : ''}"><button type="button" class="td-ck" data-todo-done="${Number(x.id)}" data-to="${done ? 0 : 1}" aria-pressed="${done}" aria-label="${done ? 'Вернуть в список' : 'Готово'}: ${name}">${I('check', 12)}</button><span class="td-t">${t(x.title)}</span><button type="button" class="td-x" data-todo-del="${Number(x.id)}" aria-label="Удалить: ${name}" title="Удалить">${I('x', 13)}</button></li>`;
}

/** Открытые задачи (число в шапке). */
export const openTodos = () => D.todos?.open || [];

export function todosWidget({ dash = false } = {}) {
  const open = openTodos(), done = (D.todos?.done || []).slice(0, DONE_SHOWN);
  const form = `<form class="td-f" data-form="todo"><label class="vh" for="todoNew">Новая задача</label><input class="inp" id="todoNew" name="title" data-keep="todo-new" maxlength="300" autocomplete="off" enterkeyhint="done" placeholder="Новая задача" required><button class="td-add" type="submit" aria-label="Добавить задачу" title="Добавить">${I('plus', 15)}</button></form>`;
  const body = need(['todos'], () => (open.length || done.length
    ? `<ul class="td-l">${open.map((x) => row(x, false)).join('')}${done.map((x) => row(x, true)).join('')}</ul>`
    : `<p class="td-empty">Задач нет. Напиши первую и нажми Enter</p>`));
  const n = open.length ? `<span class="${dash ? 'dw-n' : 'muted num'}">${open.length}</span>` : '';
  return dash
    ? `<section class="dw dw-tasks" aria-labelledby="dw-tasks"><div class="dw-h"><h2 id="dw-tasks">Мои задачи</h2>${n}</div>${form}${body}</section>`
    : `<section class="panel" aria-labelledby="home-tasks"><div class="p-h"><span class="p-ic">${I('tasks', 12)}</span><div><h2 id="home-tasks">Мои задачи${n ? ` ${n}` : ''}</h2></div></div>${form}${body}</section>`;
}
