import { I } from '../public/glass/icons.js';
import { request, offline } from './transport.js';
export { I, request, offline };
export const $ = (s) => document.querySelector(s);
export const MONEY_RE =
  /(?:[$€₽₫£₸]\s?\d[\d\s .,]*\d|[$€₽₫£₸]\s?\d|\b(?:USDT|USDC|USD|EUR|RUB|VND|KZT)\s?\d(?:[\d.,]|\s(?=\d))*|\d(?:[\d .,]|\s(?=\d))*(?:\s?(?:тыс\.?|млн|млрд|[kк](?![\p{L}])))?\s?(?:₽|₸|руб(?![\p{L}])\.?|рубл\p{L}*|р\.(?![\p{L}])|\$|€|₫|USDT|USDC|USD|EUR|RUB|VND|KZT|долл\p{L}*|донг\p{L}*|евро(?![\p{L}])|бакс\p{L}*|тенге(?![\p{L}])))/giu;
export const mask = (t) => (s.money ? String(t ?? '') : String(t ?? '').replace(MONEY_RE, '•••'));
export const e = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const enc = encodeURIComponent;
export const same = (id, id2) => String(id) === String(id2);
export const find = (a, id) => a?.find((x) => same(x.id, id));
export const fmt = (t, day = true) =>
  t
    ? new Date(t).toLocaleString('ru', {
        ...(day ? { day: 'numeric', month: 'short' } : {}),
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
export const s = {
  data: {},
  drafts: new Map(),
  busy: new Set(),
  filters: {},
  errors: {},
  page: {},
  money: offline,
};
export const d = s.data;
export const person = (p) => {
  if (!p) return 'Сотрудник';
  const defaults = d.state?.dashboard || {};
  const name = (x) =>
    d.team?.[x.id]?.nick ||
    ((x.is_default || x.name === 'Главная сессия') && (defaults.assistantName || d.state?.assistantName)) ||
    (defaults.projects || []).find((item) => item.name === x.name)?.title ||
    Object.values(defaults.team || {})
      .flat()
      .find((item) => item.name === x.name)?.nick ||
    x.name;
  return name(p) + ((d.projects || []).some((x) => x !== p && name(x) === name(p)) ? ' · ' + p.name : '');
};
export const amount = (v, c = 'RUB') =>
  v == null ? '—' : s.money ? Number(v).toLocaleString('ru') + ' ' + (c === 'RUB' ? '₽' : e(c)) : '••••';
let serial = 0;
const handlers = new Map();
export function register(fn) {
  handlers.set(++serial, fn);
  return serial;
}
export function clearHandlers() {
  handlers.clear();
}
const run = async (id, ...args) => {
  try {
    await handlers.get(Number(id))?.(...args);
  } catch (err) {
    notice(err.message);
  }
};
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.go) go(b.dataset.go);
  else if (b.dataset.fn) run(b.dataset.fn, b, ev);
});
document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target;
  run(f.dataset.submit, Object.fromEntries(new FormData(f)), f);
});
document.addEventListener('change', (ev) => run(ev.target.dataset.change, ev.target));
export const btn = (html, fn, cls = '', label = '') =>
  `<button type="button" class="${cls}" ${typeof fn === 'string' ? 'data-go="' + e(fn) + '"' : 'data-fn="' + register(fn) + '"'} ${label ? 'aria-label="' + e(label) + '" title="' + e(label) + '"' : ''}>${html}</button>`;
export const icon = (key, label, fn, cls = '') => btn(I(key, 21), fn, 'icon ' + cls, label);
export const form = (html, fn, cls = '') => `<form class="${cls}" data-submit="${register(fn)}">${html}</form>`;
export const submit = (title, cls = 'primary') => `<button class="${cls}" type="submit">${title}</button>`;
export const field = (label, name, value = '', attrs = '') =>
  `<label>${e(label)}<input name="${name}" value="${e(value)}" ${attrs}></label>`;
export const area = (label, name, value = '') =>
  `<label>${e(label)}<textarea rows="4" name="${name}" required>${e(value)}</textarea></label>`;
export const select = (label, name, pairs, v) =>
  `<label>${e(label)}<select name="${name}">${pairs.map(([id, t]) => `<option value="${e(id)}" ${same(v, id) ? 'selected' : ''}>${e(t)}</option>`).join('')}</select></label>`;
export const tabs = (pairs, active, to) =>
  `<div class="tabs">${pairs.map(([id, title]) => btn(e(title), to(id), same(active, id) ? 'active' : '')).join('')}</div>`;
export const empty = (text = 'Здесь пока пусто') => `<p class="empty">${e(text)}</p>`;
export const group = (title, content, more = '') =>
  `<section><header><h2>${e(mask(title))}</h2>${more}</header>${content || empty()}</section>`;
export const fold = (title, content) => `<details><summary>${e(mask(title))}</summary>${content}</details>`;
export const avatar = (title, tone = 'mint') => `<span class="avatar ${tone}">${e(title.slice(0, 1))}</span>`;
export const row = (title, sub, to, lead = '', tail = '') => {
  const html =
    lead +
    `<span class="grow"><b>${e(mask(title))}</b>${sub ? `<small>${e(mask(sub))}</small>` : ''}</span>` +
    tail;
  return to ? btn(html + I('chevR', 16), to, 'row') : `<div class="row">${html}</div>`;
};
export const tag = (t) => `<span class="tag">${e(t)}</span>`;
export const split = (list, body, chat = false) =>
  `<div class="split ${body ? 'selected' : ''}"><div class="list scroll">${list}</div>${body ? `<article class="${chat ? 'thread' : 'scroll'}">${body}</article>` : '<article class="intro"><div>' + I('layers', 36) + empty('Выбери запись слева') + '</div></article>'}</div>`;
let timer;
export function notice(t) {
  clearTimeout(timer);
  $('#notice').textContent = t;
  timer = setTimeout(() => ($('#notice').textContent = ''), 4500);
}
export const go = (...args) => s.go(...args);
export const back = () => s.back();
export const redraw = (...args) => s.redraw(...args);
export async function write(path, body = {}, method = 'POST', after = null, lock = path) {
  if (s.busy.has(lock)) return;
  s.busy.add(lock);
  try {
    const result = await request('/api/' + path, method, body);
    await after?.(result);
    await s.refresh();
    return result;
  } catch (err) {
    if (err.auth) s.login();
    else notice(err.message || 'Не удалось подтвердить действие');
  } finally {
    s.busy.delete(lock);
  }
}
export const guard = (t, action) => () => {
  if (confirm(t)) return action();
};
export const change = (key, value) => () => {
  s.filters[key] = value;
  redraw(true);
};
export function search(label, key) {
  return `<label class="search">${I('search')}<input type="search" aria-label="${e(label)}" placeholder="${e(label)}" data-search="${key}" value="${e(s.filters[key])}"></label>`;
}
export const match = (key, text) =>
  String(text)
    .toLowerCase()
    .includes((s.filters[key] || '').toLowerCase().trim());
document.addEventListener('input', (ev) => {
  const key = ev.target.dataset.search;
  if (!key) return;
  const end = ev.target.selectionStart;
  s.filters[key] = ev.target.value;
  redraw(true);
  const box = $('[data-search="' + key + '"]');
  box.focus({ preventScroll: true });
  box.setSelectionRange(end, end);
});
