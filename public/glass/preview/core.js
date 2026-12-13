import { I } from '../icons.js';
import { request, synthetic } from './transport.js';
export { I, request, synthetic };
export const $ = (s) => document.querySelector(s);
export const state = {
  data: {},
  drafts: new Map(),
  pending: new Set(),
  forms: new Map(),
  history: new Map(),
  scroll: new Map(),
  filters: {},
  errors: {},
  ticket: 0,
  showMoney: false,
};
export const data = state.data;
export const MONEY_RE =
  /(?:[$€₽₫£₸]\s?\d[\d\s .,]*\d|[$€₽₫£₸]\s?\d|\b(?:USDT|USDC|USD|EUR|RUB|VND|KZT)\s?\d(?:[\d.,]|\s(?=\d))*|\d(?:[\d .,]|\s(?=\d))*(?:\s?(?:тыс\.?|млн|млрд|[kк](?![\p{L}])))?\s?(?:₽|₸|руб(?![\p{L}])\.?|рубл\p{L}*|р\.(?![\p{L}])|\$|€|₫|USDT|USDC|USD|EUR|RUB|VND|KZT|долл\p{L}*|донг\p{L}*|евро(?![\p{L}])|бакс\p{L}*|тенге(?![\p{L}])))/giu;
export const mask = (value) =>
  state.showMoney ? String(value ?? '') : String(value ?? '').replace(MONEY_RE, '•••');
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const encode = encodeURIComponent;
export const byId = (rows, id) => (rows || []).find((x) => String(x.id) === String(id));
export const isWaiting = (v) => String(v).startsWith('ждёт ');
export const showStatus = (v) => (isWaiting(v) ? 'На согласовании' : v || '—');
export const stamp = (time, short = false) =>
  time
    ? new Date(time).toLocaleString('ru', {
        ...(short ? {} : { day: 'numeric', month: 'short' }),
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
export const number = (v) => (v == null ? '—' : Number(v).toLocaleString('ru'));
export const money = (value, currency = 'RUB') =>
  value == null ? '—' : state.showMoney ? number(value) + ' ' + (currency === 'RUB' ? '₽' : currency) : '•••';
export function member(p) {
  if (!p) return 'Переписка недоступна';
  const meta = data.team || {},
    cfg = data.state?.dashboard || {};
  const name = (x) =>
    meta[x.id]?.nick ||
    ((x.is_default || x.name === 'Главная сессия') && (cfg.assistantName || data.state?.assistantName)) ||
    (cfg.projects || []).find((y) => y.name === x.name)?.title ||
    Object.values(cfg.team || {})
      .flat()
      .find((y) => y.name === x.name)?.nick ||
    x.name;
  const n = name(p);
  return n + ((data.projects || []).some((x) => x !== p && name(x) === n) ? ' · ' + p.name : '');
}
export const navigate = (...args) => state.navigate(...args);
export const render = (...args) => state.render(...args);
let serial = 0;
const handlers = new Map();
export const action = (fn) => {
  handlers.set(++serial, fn);
  return serial;
};
export function resetActions() {
  const keep = new Set(
    [...document.querySelectorAll('.pv-compose [data-action],.pv-compose [data-submit],.pv-compose [data-change]')]
      .flatMap((el) => [el.dataset.action, el.dataset.submit, el.dataset.change])
      .filter(Boolean)
      .map(Number),
  );
  for (const key of handlers.keys()) if (!keep.has(key)) handlers.delete(key);
}
async function invoke(id, ...args) {
  try {
    await handlers.get(Number(id))?.(...args);
  } catch (error) {
    if (error.auth) state.login();
    else notice(error.message);
  }
}
export function button(label, fn, kind = '', title = '') {
  const attrs = typeof fn === 'string' ? 'data-route="' + esc(fn) + '"' : 'data-action="' + action(fn) + '"';
  return `<button type="button" class="pv-button ${kind}" ${attrs} ${title ? 'aria-label="' + esc(title) + '" title="' + esc(title) + '"' : ''}>${label}</button>`;
}
export const icon = (name, title, fn) => button(I(name, 20), fn, 'pv-icon', title);
export const submit = (label, kind = 'pv-primary') =>
  `<button type="submit" class="pv-button ${kind}">${label}</button>`;
export function form(key, fields, fn, cls = '') {
  return `<form data-form="${esc(key)}" data-submit="${action((values, el) => fn(values, el))}" class="${cls}">${fields}</form>`;
}
export const field = (label, name, value = '', attrs = '') =>
  `<label class="pv-field">${esc(label)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
export const textarea = (label, name, value = '') =>
  `<label class="pv-field">${esc(label)}<textarea name="${name}" rows="4">${esc(value)}</textarea></label>`;
export const select = (label, name, items, value) =>
  `<label class="pv-field">${esc(label)}<select name="${name}">${items.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
export const pill = (name, kind = '') => `<span class="pv-pill ${kind}">${esc(name)}</span>`;
export const avatar = (name, kind = '') => `<span class="pv-avatar ${kind}">${esc(name.slice(0, 1))}</span>`;
export const empty = (text = 'Пока пусто') => `<p class="pv-empty">${esc(text)}</p>`;
export const prose = (value) => `<div class="pv-prose">${esc(mask(value))}</div>`;
export const section = (title, body, extra = '') =>
  `<section class="pv-card"><header><h2>${esc(title)}</h2>${extra}</header>${body || empty()}</section>`;
export const fold = (title, html) => `<details class="pv-fold"><summary>${esc(title)}</summary>${html}</details>`;
export const row = (title, sub, fn = null, leading = '', trailing = '') => {
  const contents =
    leading +
    `<span class="pv-grow"><b>${esc(mask(title))}</b>${sub != null && sub !== '' ? '<small>' + esc(mask(sub)) + '</small>' : ''}</span>` +
    trailing;
  return fn ? button(contents + I('chevR', 15), fn, 'pv-row') : `<div class="pv-row">${contents}</div>`;
};
export const tabs = (items, key, path) =>
  `<div class="pv-tabs">${items.map(([id, title]) => button(esc(title), path(id), id === key ? 'pv-selected' : '')).join('')}</div>`;
export const split = (list, detail, conversation = false) =>
  `<div class="pv-split ${detail ? 'pv-detail' : ''}"><div class="pv-list pv-scroll" data-scroll="list">${list}</div>${detail ? `<article class="${conversation ? 'pv-thread' : 'pv-object pv-scroll'}" data-scroll="object">${detail}</article>` : '<div class="pv-idle">' + I('layers', 36) + empty('Выбери запись, чтобы открыть') + '</div>'}</div>`;
export const page = (html) => `<div class="pv-content pv-scroll" data-scroll="page">${html}</div>`;
export const columns = (left, right) => `<div class="pv-columns"><div>${left}</div><div>${right}</div></div>`;
export const confirmAction = (title, fn) => () => {
  if (confirm(title)) return fn();
};
export function notice(message) {
  $('#pv-notice').textContent = message;
  clearTimeout(state.noticeTimer);
  if (message) state.noticeTimer = setTimeout(() => notice(''), 6000);
}
export async function mutation(path, body = {}, method = 'POST', done = null) {
  const key = method + ':' + path;
  if (state.pending.has(key)) return;
  state.pending.add(key);
  try {
    const r = await request('/api/' + path, { method, body });
    await done?.(r);
    notice('Запрос принят');
    await state.refresh();
    return r;
  } catch (error) {
    if (error.auth) state.login();
    else notice(error.message);
  } finally {
    state.pending.delete(key);
  }
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.dataset.route) navigate(button.dataset.route);
  else if (button.dataset.action) invoke(button.dataset.action, button, event);
});
document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.dataset.submit) return;
  event.preventDefault();
  invoke(form.dataset.submit, Object.fromEntries(new FormData(form)), form);
});
document.addEventListener('change', (event) => {
  if (event.target.dataset.change) invoke(event.target.dataset.change, event.target);
});
document.addEventListener('input', (event) => {
  const form = event.target.form;
  if (!form?.dataset.form || form.dataset.form === 'composer') return;
  state.forms.set(form.dataset.form, Object.fromEntries(new FormData(form)));
});
export function preserveForms() {
  document.querySelectorAll('form[data-form]').forEach((form) => {
    const saved = state.forms.get(form.dataset.form);
    if (!saved) return;
    for (const [name, value] of Object.entries(saved)) {
      const el = form.elements.namedItem(name);
      if (el && el.type !== 'file') el.value = value;
    }
  });
}
export const filterSearch = (key, label) =>
  `<label class="pv-search">${I('search', 17)}<input type="search" aria-label="${esc(label)}" placeholder="${esc(label)}" data-filter="${key}" value="${esc(state.filters[key] || '')}"></label>`;
export const matches = (key, text) =>
  String(text)
    .toLowerCase()
    .includes((state.filters[key] || '').trim().toLowerCase());
document.addEventListener('input', (event) => {
  const key = event.target.dataset.filter;
  if (!key) return;
  const selection = event.target.selectionStart;
  state.filters[key] = event.target.value;
  render();
  const el = document.querySelector('[data-filter="' + key + '"]');
  el.focus({ preventScroll: true });
  el.setSelectionRange(selection, selection);
});
