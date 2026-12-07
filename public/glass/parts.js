// Pult: shared pieces of markup.
import { DEPT_NAMES } from './base.js';
import { dashboard, empAva, empG, empName, empStatus, listOf, projIndex, roleOf, routeAvailable, sameName, teamOf } from './data.js';
import { esc, lineSvg, scrub, txt } from './format.js';
import { I } from './icons.js';
import { PLACES } from './render.js';
import { S } from './state.js';

/* ================= Shared pieces ================= */
export function tile(o) {
  const tag = o.nav ? 'a' : 'div';
  return `<${tag} class="tile ${o.dark ? 'dark' : ''} ${o.nav ? 'link' : ''}" ${o.nav ? `href="#${o.nav}" data-nav="${o.nav}"` : ''}>
    <div class="t-h">${o.ic && !o.icr ? `<span class="t-ic" style="--c:${o.c}">${I(o.ic, 12)}</span>` : ''}<span>${o.lab}</span>${o.icr ? `<span class="t-icr">${I(o.ic, 13)}</span>` : ''}</div>
    <div class="t-v">${o.val}</div>
    ${o.meter != null ? `<div class="meter" role="progressbar" aria-label="${esc(String(o.lab).replace(/<[^>]*>/g, ''))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${o.meter}"><i style="width:${o.meter}%"></i></div>` : ''}
    <div class="t-c">${o.cap}</div>
    ${o.spark ? `<div class="t-sp">${lineSvg(o.spark, { w:100, h:30, color:o.c || 'currentColor', fill:.25, sw:1.6 })}</div>` : ''}
  </${tag}>`;
}
// A panel shown as one header line that opens on tap (Kai 7.12.2026: less on screen at once).
// Takes the usual <section class="panel"><div class="p-h">…</div>…</section> and makes it a <details>.
export function foldPanel(html, open = false) {
  const t = document.createElement('template'); t.innerHTML = html.trim();
  const sec = t.content.firstElementChild, head = sec?.querySelector(':scope > .p-h');
  if (!sec || !head) return html;
  const d = document.createElement('details'), sum = document.createElement('summary');
  d.className = `${sec.className} fold-p`; if (open) d.open = true;
  sum.className = 'p-h'; sum.append(...head.childNodes);
  sum.insertAdjacentHTML('beforeend', `<span class="fold-i" aria-hidden="true">${I('chevR', 14)}</span>`);
  head.remove(); d.append(sum, ...sec.childNodes);
  return d.outerHTML;
}
export const ph = (title, sub, acts = '') => `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div><div class="acts">${acts}</div></div>`;
export const btn = (label, ic, attr = '', pri = false, sm = false) => `<button class="btn ${pri ? 'pri' : ''} ${sm ? 'sm' : ''}" type="button" ${attr}>${ic ? I(ic, 15) : ''}${label}</button>`;
export const num = (n) => `<span class="num">${Number(n || 0).toLocaleString('ru')}</span>`;
export const skLine = (w = '70%', h = 22) => `<span class="sk sk-line" style="display:block;width:${w};height:${h}px"></span>`;
export const skRows = (n = 4, h = 44) => `<div class="sk-col" aria-label="Загружаю">${[...Array(n)].map(() => `<div class="sk" style="height:${h}px"></div>`).join('')}</div>`;
export const emptyBox = (ic, title, line, action = '') => `<div class="empty"><span class="e-ic">${I(ic, 15)}</span><b>${title}</b><span>${line}</span>${action}</div>`;
export const errBox = (keys, msg) => `<div class="err" role="alert"><span class="e-ic">${I('alert', 15)}</span><b>Не загрузилось</b><span>${esc(msg || 'Мейнфрейм не ответил')}</span><button class="btn sm" type="button" data-retry="${keys.join(',')}">${I('refresh', 14)}Повторить</button></div>`;
// Three states for every list: skeleton while loading, error with retry, or the content.
export function need(keys, fn, sk = skRows()) {
  const missing = keys.filter((k) => S.data[k] === undefined);
  const failed = missing.filter((k) => S.err[k]);
  if (failed.length) return errBox(failed, S.err[failed[0]]);
  if (missing.length) return sk;
  return fn();
}
// A KPI value: skeleton, dash on error, or the value.
export const kv = (keys, fn) => { const m = keys.filter((k) => S.data[k] === undefined); return m.some((k) => S.err[k]) ? '<span class="muted">нет</span>' : m.length ? skLine('60%') : fn(); };
export const kc = (keys, fn) => { const m = keys.filter((k) => S.data[k] === undefined); return m.some((k) => S.err[k]) ? 'не загрузилось' : m.length ? '&nbsp;' : fn(); };
export const stChip = (k, lab) => `<span class="st ${esc(k)}">${txt(lab)}</span>`;
export const placeOf = (route) => String(route || '').split('/')[0];
// The head of a place: its title, the sub-tab pills and the row of employees who lead it.
export function phPlace(sub, acts = '') {
  const pl = PLACES[placeOf(S.route)];
  return `${ph(pl.t, sub, acts)}${subnav()}${DEPT_NAMES[placeOf(S.route)] ? teamRow(placeOf(S.route)) : ''}`;
}
export function subnav() {
  const pl = PLACES[placeOf(S.route)];
  const subs = pl?.subs?.filter(([r]) => routeAvailable(r));
  if (!subs?.length || subs.length === 1 && subs[0][0] === S.route) return '';
  return `<nav class="subs" aria-label="${esc(pl.t)}: разделы">${subs.map(([r, t]) => `<button type="button" data-nav="${r}" ${r === S.route ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
}
// One line of chips: who leads the section, with a status dot. A tap opens the chat with them.
export function teamChip(p) {
  const g = empG(p, projIndex(p)), [k, lab] = empStatus(p);
  return `<button class="tchip" type="button" data-proj="${esc(p.id)}" title="${esc(empName(p))}: ${esc(scrub(roleOf(p)))}" aria-label="${esc(empName(p))}, ${esc(scrub(roleOf(p)))}, ${lab}">${empAva(p, g, 28)}<span class="tch-t"><b>${esc(empName(p))}</b><small>${esc(scrub(roleOf(p)))}</small></span><i class="dot ${k}" aria-hidden="true" title="${lab}"></i></button>`;
}
export function teamStrip(ps, label, all = true) {
  const sk = `<div class="tstrip">${[...Array(4)].map(() => '<div class="sk" style="height:48px;width:170px;border-radius:999px;flex:none"></div>').join('')}</div>`;
  // Nobody assigned to the section: no strip at all, not a «Сотрудников нет» line (audit 6.12.2026).
  if (S.data.projects && !ps().length) return '';
  return `<section class="team-row" aria-label="${label}"><div class="tstrip">${need(['projects'], () => ps().map(teamChip).join(''), sk)}${all ? `<button class="pill-sm tch-all" type="button" data-nav="team">Вся команда ${I('chevR', 12)}</button>` : ''}</div></section>`;
}
export const teamRow = (place) => teamStrip(() => {
  const names = listOf(dashboard().rows?.[place]), staff = teamOf(place);
  return names.length ? staff.filter((p) => names.some((n) => sameName(n, p.name))) : staff;
}, 'Кто ведёт этот раздел');
