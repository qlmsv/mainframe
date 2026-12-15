// Pult: меню, подсказки, тосты.
import { inTG, tg } from './base.js';
import { D, clients, empName, isHidden, isProject, roleOf, routeAvailable, stageOf } from './data.js';
import { renderDrawer } from './drawers/drawers.js';
import { $, esc, txt } from './format.js';
import { I } from './icons.js';
import { placeOf } from './parts.js';
import { MAIN, MAIN_PHONE, MENU, MORE_PHONE, PLACES, ROUTES, focusSel, goOf, markNav, render } from './render.js';
import { LS, S } from './state.js';

/* ================= Small UI ================= */
export let tt;
export function toast(msg, isError = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), isError ? 4000 : 2600);
  if (inTG) try { tg.HapticFeedback?.notificationOccurred?.(isError ? 'error' : 'success'); } catch { /* old client */ }
}
export function setEye(on, rerender = true) {
  S.money = on; LS.set('mf_money', on ? '1' : '0');
  const e = $('#eye');
  e.setAttribute('aria-pressed', on);
  e.setAttribute('aria-label', on ? 'Скрыть суммы' : 'Показать суммы');
  e.title = on ? 'Скрыть суммы' : 'Показать суммы';
  e.innerHTML = I(on ? 'eye' : 'eyeoff', 17);
  if (rerender) { render({ calm:true }); renderDrawer(); }
}
export let navigationKey = '';
export function renderNavigation() {
  const desktop = MAIN.filter(routeAvailable), phone = MAIN_PHONE.filter(routeAvailable);
  const key = desktop.join(',');
  if (navigationKey === key) return;
  navigationKey = key;
  const focus = focusSel(document.activeElement);
  $('#tabs').innerHTML = `${desktop.map((k) => `<button class="tab" type="button" data-nav="${goOf(k)}">${PLACES[k].t}</button>`).join('')}<button class="tab tab-more" type="button" data-menu="tabs" aria-haspopup="true" aria-expanded="${S.menu === 'tabs'}" aria-controls="menu" aria-label="Ещё: память, система" title="Ещё">${I('dots', 18)}</button>`;
  // Боковая панель (темы Стекло и Финансы на компьютере): иконки разделов, по наведению раскрывается с подписями.
  const rail = $('#rail');
  if (rail) rail.innerHTML = `<span class="r-logo" aria-hidden="true">${I('ai', 16)}</span>${desktop.map((k) => `<button class="rbtn" type="button" data-nav="${goOf(k)}" aria-label="${PLACES[k].t}">${I(PLACES[k].ic, 18)}<span class="rl">${PLACES[k].t}</span></button>`).join('')}<span class="r-sp"></span>${MENU.filter(([k]) => routeAvailable(k)).map(([k, t, ic]) => `<button class="rbtn" type="button" data-nav="${goOf(k)}" aria-label="${t}">${I(ic, 18)}<span class="rl">${t}</span></button>`).join('')}`;
  $('#tabbar').innerHTML = `${phone.map((k) => `<button class="tb" type="button" data-nav="${goOf(k)}">${I(PLACES[k].ic, 20)}<span>${PLACES[k].t}</span></button>`).join('')}<button class="tb" type="button" data-menu="bar" aria-haspopup="true" aria-expanded="${S.menu === 'bar'}" aria-controls="menu">${I('dots', 20)}<span>Ещё</span></button>`;
  markNav();
  if (focus) document.querySelector(`#tabs ${focus}, #tabbar ${focus}`)?.focus({ preventScroll:true });
}
export function buildNav() {
  renderNavigation();
  $('#bell').innerHTML = I('bell', 17);
  $('#inbBtn').innerHTML = I('inbox', 18);
  const u = $('#user');
  u.removeAttribute('data-nav'); u.dataset.menu = 'top';
  u.setAttribute('aria-haspopup', 'true'); u.setAttribute('aria-expanded', 'false'); u.setAttribute('aria-controls', 'menu');
  u.setAttribute('aria-label', 'Меню: память, система');
  const m = document.createElement('nav');
  m.id = 'menu'; m.className = 'menu'; m.setAttribute('aria-label', 'Ещё'); m.hidden = true;
  $('#win').appendChild(m);
}
// Темы пульта по референсам Кая: стандартное тёмное стекло, Планер, Стекло (салатовый акцент), Финансы.
// theme.js ставит сохранённую тему до отрисовки; здесь только выбор.
export const THEMES = [['base', 'Как было', '#5a4a3e'], ['planner', 'Планер', '#f3efe9'], ['glass', 'Стекло', '#d4f36a'], ['finance', 'Финансы', '#0d0d0d']];
export const themeNow = () => document.documentElement.dataset.theme || 'base';
const themeRow = () => `<div class="th-h">Тема</div><div class="th-row" role="group" aria-label="Тема">${THEMES.map(([k, t, c]) => `<button type="button" data-theme-set="${k}" aria-pressed="${themeNow() === k}"><i class="th-sw" style="background:${c}"></i>${t}</button>`).join('')}</div>`;
export function setTheme(k) {
  if (!THEMES.some(([x]) => x === k)) return;
  if (k === 'base') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = k;
  LS.set('pult-theme', k);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = { base:'#3a2f28', planner:'#f1ede6', glass:'#262824', finance:'#ffffff' }[k];
  document.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === k)));
  render({ calm:true });
}
// The avatar menu (desktop) and «Ещё» (phone) are one list, placed next to whichever opened it.
export function openMenu(from) {
  const m = $('#menu'); S.menu = from;
  // The phone «Ещё» also holds the places that did not fit the bar.
  m.innerHTML = (from === 'bar' ? MORE_PHONE : MENU).filter(([k]) => routeAvailable(k)).map(([k, t, ic]) => `<button type="button" data-nav="${goOf(k)}">${I(ic, 17)}<span>${t}</span></button>`).join('') + themeRow();
  m.hidden = false; m.className = `menu from-${from}`;
  document.body.classList.add('menu-open');
  m.style.left = m.style.top = '';
  if (from === 'tabs') { const b = $('#tabs [data-menu]').getBoundingClientRect(), w = $('#win').getBoundingClientRect(); m.style.left = `${Math.max(8, b.right - w.left - 250)}px`; m.style.top = `${b.bottom - w.top + 8}px`; }
  markNav();
  document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.menu === from)));
  m.querySelector('button')?.focus();
}
export function closeMenu(refocus = false) {
  if (!S.menu) return;
  const from = S.menu; S.menu = null; $('#menu').hidden = true;
  document.body.classList.remove('menu-open');
  document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (refocus) $(`[data-menu="${from}"]`)?.focus();
}
// Search across deals, AI employees, tasks and course leads that are loaded.
export function search(q) {
  const box = $('#sres'), inp = $('#q');
  q = q.trim().toLowerCase();
  if (!q) { box.classList.remove('on'); inp.setAttribute('aria-expanded', 'false'); return; }
  const has = (...xs) => xs.join(' ').toLowerCase().includes(q);
  // Places and sub-tabs first: «трейдинг», «память» jump straight there.
  const pls = Object.entries(ROUTES).filter(([k, r]) => routeAvailable(k) && has(r.t, PLACES[placeOf(k)]?.t || '')).slice(0, 3);
  const cs = clients().filter((c) => has(c.name, c.company, c.contact)).slice(0, 4);
  const ps = (D.projects || []).filter((p) => !isHidden(p) && has(empName(p), p.name, p.description, roleOf(p))).slice(0, 4);
  const row = (attr, ic, b, s) => `<button type="button" role="option" ${attr}><span class="p-ic" style="width:28px;height:28px">${I(ic, 13)}</span><span style="min-width:0"><b class="clamp1" style="display:block">${b}</b><small class="clamp1">${s}</small></span></button>`;
  const html = [
    ...pls.map(([k, r]) => row(`data-nav="${k}"`, PLACES[placeOf(k)]?.ic || 'grid', esc(r.t === PLACES[placeOf(k)]?.t ? r.t : `${PLACES[placeOf(k)]?.t || ''} · ${r.t}`), 'перейти')),
    ...cs.map((c) => row(`data-deal="${esc(c.id)}"`, 'deals', txt(c.name), `${esc(stageOf(c.stage).name)}${c.company ? ` · ${txt(c.company)}` : ''}`)),
    ...ps.map((p) => row(`data-proj="${esc(p.id)}"`, isProject(p) ? 'briefcase' : 'ai', esc(empName(p)), esc(roleOf(p)))),
  ].join('');
  // The last line always offers the deep search in memory and history.
  box.innerHTML = `${html || '<div class="empty" style="border:0;padding:12px">В пульте ничего не нашлось.</div>'}${row('data-recall-q', 'brain', `Искать «${esc(q)}» в памяти и переписке`, 'память, чаты, письма')}`;
  box.classList.add('on'); inp.setAttribute('aria-expanded', 'true');
}
