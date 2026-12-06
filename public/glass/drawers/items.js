// Pult: панели записи, заметки, документа и поиска.
import { AuthError, api } from '../api.js';
import { inTG, tg } from '../base.js';
import { D, empName, projById } from '../data.js';
import { openDrawer, renderDrawer } from './drawers.js';
import { clean, cronHuman, dayWord, esc, hm, scrub, toTs, txt, txtLines, when } from '../format.js';
import { I } from '../icons.js';
import { skRows } from '../parts.js';
import { render } from '../render.js';
import { S } from '../state.js';

/* ================= Calendar and scheduled-task drawers ================= */
export const dayLabel = (d) => { const s = new Date(d).toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' }); return s[0].toUpperCase() + s.slice(1); };
// The back arrow in a drawer that was opened from a day.
export const backBtn = () => (S.drawer?.back ? `<button class="ibtn sm" type="button" data-back aria-label="${S.drawer.back.type === 'deal' ? 'Назад к сделке' : 'Назад к дню'}">${I('arrowL', 16)}</button>` : '');
export const drClose = `<button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button>`;
// A meeting from the Mac calendar or a scheduled AI task.
export function itemDrawer(d) {
  if (d.kind === 'meet') {
    const e = (D.agenda?.events || []).find((x) => String(x.id) === String(d.id)); if (!e) return '';
    const at = toTs(e.start);
    return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
      <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('calendar', 12)}Встреча</span></span>${drClose}</div>
        <h2 id="dr-t">${txt(e.title) || 'Встреча'}</h2><p>${at ? `${dayLabel(at)}, ${esc(e.time ? String(e.time).replace('-', '–') : hm(at))}` : ''}</p></div>
      <div class="dr-body"><section class="dr-s"><div class="kv"><span class="k">${I('clock', 14)}Когда</span><span>${at ? when(at) : 'не указано'}</span><span class="k">${I('calendar', 14)}Откуда</span><span>Календарь на Mac</span></div></section></div>
    </aside>`;
  }
  const t = (D.tasks || []).find((x) => String(x.id) === String(d.id)); if (!t) return '';
  const p = projById(t.project_id);
  return `<aside class="drawer g-purple" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('clock', 12)}По расписанию</span></span>${drClose}</div>
      <h2 id="dr-t">${txt(t.name)}</h2><p>${txt(cronHuman(t.cron))}${t.enabled ? '' : ' · выключена'}</p>
      <div class="acts"><button class="btn" type="button" data-sched-edit="${esc(t.id)}">${I('settings', 15)}Изменить</button><button class="btn" type="button" data-sched-run="${esc(t.id)}">${I('send', 15)}Запустить сейчас</button>${p ? `<button class="btn" type="button" data-proj="${esc(p.id)}">${I('ai', 15)}${esc(empName(p))}</button>` : ''}</div></div>
    <div class="dr-body"><section class="dr-s"><div class="kv">
      <span class="k">${I('clock', 14)}Следующий раз</span><span>${t.next_run ? when(t.next_run) : 'не запланирован'}</span>
      <span class="k">${I('history', 14)}Как часто</span><span>${txt(cronHuman(t.cron))}</span>
      <span class="k">${I('ai', 14)}Кто делает</span><span>${p ? esc(empName(p)) : 'не указано'}</span>
    </div></section></div>
  </aside>`;
}
// Answer text with clickable http(s) links. The text is escaped first, so a link can never break out of href.
export function linkify(text) {
  const t = esc(scrub(clean(String(text || '').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 $2'), true)));
  return t.replace(/https?:\/\/[^\s<"']+/g, (u) => { const m = /(?:[.,;:!?)»]|&quot;|&#39;)+$/.exec(u); const url = m ? u.slice(0, m.index) : u; return `<a href="${url}" target="_blank" rel="noopener">${url}</a>${m ? m[0] : ''}`; });
}
// Telegram's own confirm inside the Mini App (some clients ignore window.confirm there).
export function ask(text) {
  if (inTG && tg.showConfirm) return new Promise((r) => tg.showConfirm(text, (ok) => r(Boolean(ok))));
  // The pult's own dialog (Enter = yes, Esc = no); the button says what happens.
  const verb = /удал/i.test(text) ? 'Удалить' : /отвяз/i.test(text) ? 'Отвязать' : /останов/i.test(text) ? 'Остановить' : /выключ/i.test(text) ? 'Выключить' : 'Да';
  const danger = verb !== 'Да';
  return new Promise((res) => {
    const prev = document.activeElement;
    const host = document.createElement('div');
    host.className = 'cfm';
    host.innerHTML = `<div class="cfm-s"></div><div class="cfm-box" role="alertdialog" aria-modal="true" aria-labelledby="cfm-t"><p id="cfm-t">${esc(text)}</p><div class="cfm-a"><button class="btn" type="button" data-cfm="0">Отмена</button><button class="btn pri ${danger ? 'danger' : ''}" type="button" data-cfm="1">${verb}</button></div></div>`;
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
      else if (e.key === 'Tab') { const b = [...host.querySelectorAll('button')]; const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); }
    };
    function done(v) { document.removeEventListener('keydown', key, true); host.remove(); prev?.focus?.({ preventScroll:true }); res(v); }
    host.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-cfm]'); if (b) done(b.dataset.cfm === '1'); else if (e.target.classList.contains('cfm-s')) done(false); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(host);
    host.querySelector(danger ? '[data-cfm="0"]' : '[data-cfm="1"]').focus();
  });
}
export async function runRecall(q) {
  const mine = { q, busy:true, items:[] };
  S.recall = mine; render({ calm:true });
  let next;
  try { const items = await api(`/api/recall?q=${encodeURIComponent(q)}`); next = { q, items: Array.isArray(items) ? items : [] }; }
  catch (e) { next = { q, items:[], err: e instanceof AuthError ? 'Нет доступа' : e.message }; }
  if (S.recall !== mine) return; // a newer search (or «Скрыть») won
  S.recall = next;
  if (S.route === 'memory') render({ calm:true });
}
// A search hit: memory notes open from the loaded notes, the rest through /api/recall/open.
export async function openRecall(ref) {
  const mem = /^mem:(.+?)(?:\.md)?$/.exec(ref);
  if (mem && (D.memory?.notes || []).some((n) => n.name === mem[1])) return openDrawer({ type:'note', id: mem[1] });
  openDrawer({ type:'doc', ref, busy:true });
  try { const d = await api(`/api/recall/open?ref=${encodeURIComponent(ref)}`); if (S.drawer?.ref === ref) { S.drawer = { type:'doc', ref, doc:d }; renderDrawer(); } }
  catch (e) { if (S.drawer?.ref === ref) { S.drawer = { type:'doc', ref, err:e.message }; renderDrawer(); } }
}
export function noteDrawer(name) {
  const n = (D.memory?.notes || []).find((x) => x.name === name); if (!n) return '';
  const types = D.memory?.types || {};
  return `<aside class="drawer g-purple" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('brain', 12)}${esc(types[n.type] || n.type || 'Заметка')}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(n.title || n.name)}</h2><p>${txt(n.description)}</p>
      <div class="acts"><button class="btn" type="button" data-note-del="${esc(n.name)}">${I('x', 15)}Удалить заметку</button>${n.always ? '<span class="chip">всегда в голове</span>' : ''}${n.updated ? `<span class="chip">обновлена ${dayWord(n.updated)}</span>` : ''}</div></div>
    <div class="dr-body"><div class="prose">${txtLines(n.body) || '<span class="muted">Текста нет</span>'}</div></div>
  </aside>`;
}
export function docDrawer(d) {
  const doc = d.doc;
  return `<aside class="drawer g-teal" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('search', 12)}${esc(doc?.kindName || doc?.kind || 'Из истории')}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${doc ? txt(doc.title || doc.chat) : 'Открываю…'}</h2><p>${doc ? `${esc(doc.who || '')}${doc.at ? ` · ${when(doc.at)}` : ''}` : ''}</p></div>
    <div class="dr-body">${d.err ? `<div class="err" style="margin-top:14px"><span class="e-ic">${I('alert', 15)}</span><b>Не открылось</b><span>${esc(d.err)}</span></div>` : doc ? `<div class="prose">${txtLines(doc.body || doc.text || doc.snip)}</div>` : skRows(5, 30)}</div>
  </aside>`;
}
export async function loadPast(id) {
  S.past[id] = { busy:true }; renderDrawer();
  try { S.past[id] = await api(`/api/projects/${id}/past?limit=60`); }
  catch (e) { S.past[id] = { err: e.message }; }
  renderDrawer();
}
