// Pult: панели сессии, вопроса и истории.
// Pictures of an answer come through the API (with its headers), shown as local blob URLs.
import { AuthError, api, headers, load, seq } from '../api.js';
import { D, asked, empAva, empG, empName, empStatus, idsOf, isArchived, isHidden, isNekit, isProject, lastAt, projById, projIndex, roleOf, running } from '../data.js';
import { openDrawer, renderDrawer } from './drawers.js';
import { linkify } from './items.js';
import { $, clean, dShort, esc, firstLine, hm, isoDay, plural, runTitle, scrub, toTs, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, errBox, skRows, stChip } from '../parts.js';
import { render } from '../render.js';
import { S, TEAMK } from '../state.js';
import { runWhat } from '../views/crm.js';
import { chatOn, openChatList, openThread } from '../views/chat.js';

export async function loadAskPhotos(a) {
  if (!a?.photos || S.photos[a.id]) return;
  S.photos[a.id] = { busy:true };
  try {
    const urls = [];
    for (let i = 0; i < a.photos; i++) {
      const r = await fetch(`/api/runs/${a.id}/photo/${i}`, { headers: headers(), credentials:'same-origin' });
      if (!r.ok) throw new Error(String(r.status));
      urls.push(URL.createObjectURL(await r.blob()));
    }
    S.photos[a.id] = { urls };
  } catch { S.photos[a.id] = { err:true }; }
  if (S.drawer?.type === 'ask') renderDrawer();
  if (S.route === 'home') render({ calm:true });
}
// «Ждёт твоего решения» in full: what the employee did, its pictures, the answers and a free reply.
export function askDrawer(id) {
  const a = asked().find((x) => String(x.id) === String(id)); if (!a) return '';
  const p = projById(a.project_id), g = p ? empG(p, projIndex(p)) : 'amber', ph = S.photos[a.id];
  const pics = !a.photos ? '' : ph?.urls ? ph.urls.map((u, i) => `<a class="ask-img" href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Картинка ${i + 1} к вопросу"></a>`).join('')
    : ph?.err ? '<p class="muted" style="font-size:12px">Картинка не загрузилась</p>' : '<div class="sk" style="height:240px;border-radius:14px"></div>';
  return `<aside class="drawer g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="chip">${I('help', 12)}Ждёт твоего решения</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(a.title) || 'Вопрос'}</h2>
      <p>${p ? esc(empName(p)) : txt(a.project)} · ${when(a.at)}</p>
    </div>
    <div class="dr-body">
      ${pics ? `<section class="dr-s"><div class="ask-imgs">${pics}</div></section>` : ''}
      <section class="dr-s"><h3>Подробно</h3><div class="ask-text">${linkify(a.text || a.question || a.title)}</div></section>
      <section class="dr-s"><h3>Твой ответ</h3><div class="h-acts wrap">${(a.choices || []).map((c, i) => `<button class="btn ${i === 0 ? 'pri' : ''}" type="button" data-choice="${i}" data-ask="${esc(a.id)}">${txt(c)}</button>`).join('')}</div>
        ${p ? `<button class="linkbtn" type="button" data-proj="${esc(p.id)}" style="margin-top:12px">${I('history', 13)} Вся переписка: ${esc(empName(p))}</button>` : ''}</section>
    </div>
    <form class="dr-send" data-form="ask" data-id="${esc(a.id)}"><label class="vh" for="askmsg">Свой ответ</label><textarea class="inp" enterkeyhint="send" id="askmsg" name="prompt" data-keep="ask-${esc(a.id)}" required maxlength="8000" rows="2" placeholder="Или напиши своими словами, что поправить"></textarea><button class="btn pri" type="submit" aria-label="Отправить ответ">${I('send', 16)}</button></form>
  </aside>`;
}
export function projDrawer(id) {
  const p = (D.projects || []).find((x) => x.id === Number(id)); if (!p) return '';
  const g = empG(p, projIndex(p)), [k] = empStatus(p);
  const run = running().find((r) => idsOf(p).includes(r.project_id) && r.status === 'running');
  const tl = S.tl[p.id], past = S.past[p.id];
  const pastHtml = !p.session_id ? '' : !past ? `<button class="btn sm ms-past" type="button" data-past="${esc(p.id)}">${I('history', 14)}Архив Claude</button>`
    : past.busy ? skRows(2, 50) : past.err ? `<p class="muted" style="font-size:12px">Раньше: ${esc(past.err)}</p>`
      : (past.items || []).length ? `<div class="sep-l">Архив Claude</div>${past.items.map((m) => bubble(m.role === 'user' ? 'me' : 'ai', m.text)).join('')}<div class="sep-l">Дальше из мейнфрейма</div>` : '<p class="muted" style="font-size:12px;margin-bottom:8px">Архив Claude пуст</p>';
  const hist = tl ? (tl.length ? timelineEarlierHtml(p.id) + pastHtml + tl.map(runHtml).join('') : emptyBox('history', 'Переписка пустая', 'Напиши задачу ниже, и здесь появится работа'))
    : S.tlErr[p.id] ? errBox(['tl'], S.tlErr[p.id]).replace('data-retry="tl"', `data-tl="${esc(p.id)}"`) : skRows(4, 60);
  const sub = run ? `<span class="ms-live">${esc(runWhat(run) || 'работает')}<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span></span>` : k === 'wait' ? '<span class="ms-wait">ждёт твоего ответа</span>' : esc(roleOf(p));
  return `<aside class="drawer ms ms-chat g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="ms-top">
      ${S.drawer?.back ? `<button class="ibtn sm" type="button" data-back aria-label="Назад к чатам">${I('arrowL', 17)}</button>` : ''}
      ${empAva(p, g, 38)}
      <div class="ms-who"><h2 id="dr-t">${esc(empName(p))}</h2><small>${sub}</small></div>
      ${run ? `<button class="ibtn sm" type="button" data-stop="${esc(run.id)}" aria-label="Остановить работу" title="Остановить">${I('stop', 15)}</button>` : ''}
      <button class="ibtn sm" type="button" data-member-edit="${esc(p.id)}" aria-label="Изменить: ${esc(empName(p))}">${I('settings', 15)}</button>
      <button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button>
    </div>
    <div class="dr-body chat" id="chatBody" tabindex="-1">${hist}</div>
    <form class="dr-send" data-form="msg" data-id="${esc(p.id)}"><label class="vh" for="pmsg">Сообщение для ${esc(empName(p))}</label><textarea class="inp" enterkeyhint="send" id="pmsg" name="prompt" data-keep="pm-${esc(p.id)}" required maxlength="8000" rows="1" placeholder="Сообщение"></textarea>${D.state?.gpt?.connected ? '<button class="btn ms-gpt" type="submit" name="to" value="gpt" formnovalidate title="Второе мнение GPT по последнему ответу. Можно со своим вопросом в поле." aria-label="Спросить GPT">GPT</button>' : ''}<button class="btn pri" type="submit" aria-label="Отправить">${I('send', 18)}</button></form>
  </aside>`;
}
// by their last work; projects below. A search box filters by name, role or the last message.
export const shortTime = (ts) => { const t = toTs(ts); if (!t) return ''; return isoDay(t) === isoDay(Date.now()) ? hm(t) : dShort(t); };
export function messDrawer() {
  const q = String(S.ui.messQ || '').trim().toLowerCase();
  const all = (D.projects || []).filter((p) => !isHidden(p) && !isArchived(p));
  const rank = (p) => (isNekit(p) ? 0 : empStatus(p)[0] === 'ok' ? 1 : empStatus(p)[0] === 'wait' ? 2 : 3);
  const sorted = all.sort((a, b) => rank(a) - rank(b) || lastAt(b) - lastAt(a));
  const last = (p) => (p.last ? firstLine(p.last.result) || runTitle(p.last.prompt) : '');
  const match = (p) => !q || [empName(p), roleOf(p), last(p)].some((x) => String(x || '').toLowerCase().includes(q));
  const row = (p) => {
    const g = empG(p, projIndex(p)), [k] = empStatus(p), run = running().find((r) => idsOf(p).includes(r.project_id) && r.status === 'running');
    const line = run ? `<span class="ms-live">${esc(runWhat(run) || 'работает')}</span>` : k === 'wait' ? '<span class="ms-wait">ждёт твоего ответа</span>' : esc(scrub(last(p)) || roleOf(p));
    return `<button class="ms-row ${k === 'wait' ? 'unread' : ''}" type="button" data-proj="${esc(p.id)}">${empAva(p, g, 46)}<span class="ms-rt"><span class="ms-r1"><b>${esc(empName(p))}</b><small>${shortTime(lastAt(p))}</small></span><span class="ms-r2"><span class="clamp1">${line}</span>${k === 'wait' ? '<i class="ms-dot" aria-label="ждёт ответа"></i>' : ''}</span></span></button>`;
  };
  const agents = sorted.filter((p) => !isProject(p) && match(p)), projs = sorted.filter((p) => isProject(p) && match(p));
  const list = !D.projects ? skRows(6, 60) : agents.length + projs.length
    ? `${agents.map(row).join('')}${projs.length ? `<div class="ms-sec">Проекты</div>${projs.map(row).join('')}` : ''}`
    : `<p class="muted" style="padding:16px 4px">Никого не нашёл по «${esc(q)}»</p>`;
  return `<aside class="drawer ms ms-list" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="ms-top"><div class="ms-who"><h2 id="dr-t">Чаты</h2><small>${all.length} ${plural(all.length, 'чат', 'чата', 'чатов')} с командой</small></div><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
    <div class="ms-search"><label class="vh" for="msQ">Поиск по чатам</label><input class="inp" id="msQ" type="search" data-mess-q data-keep="mess-q" placeholder="Поиск" value="${esc(S.ui.messQ || '')}" autocomplete="off"></div>
    <div class="dr-body ms-body">${list}</div>
  </aside>`;
}
export const RUN_ST = { done:['ok', 'готово'], error:['bad', 'ошибка'], running:['ok', 'работает'], queued:['wait', 'в очереди'], stopped:['free', 'остановлено'] };
export const ORIGIN = { ui:'из пульта', bot:'из бота', cron:'по расписанию', inbox:'из Telegram', gpt:'вопрос GPT' };
export function bubble(who, text, id, cls = '') {
  const a = who === 'me' ? scrub(runTitle(text)) : scrub(clean(text, true));
  if (!a) return '';
  // Opened answers stay open: the chat is redrawn on every live update.
  const cut = a.length > 700 && !(id && S.expanded.has(id));
  return `<div class="bub ${who}${cls ? ` ${cls}` : ''}"><div class="${cut ? 'cut' : ''}" ${id ? `id="${id}"` : ''}>${esc(a)}</div>${cut && id ? `<button class="linkbtn" type="button" data-expand="${id}">Показать полностью</button>` : ''}</div>`;
}
export function runHtml(r) {
  const texts = (r.events || []).filter((e) => e.kind === 'text');
  const live = ['running', 'queued'].includes(r.status);
  const answer = live ? '' : r.result || texts[texts.length - 1]?.content || '';
  const err = (r.events || []).filter((e) => e.kind === 'error').pop()?.content;
  const [k, lab] = RUN_ST[r.status] || ['free', r.status];
  return `<div class="run" data-timeline-id="${esc(r.id)}"><div class="r1">${stChip(k, lab)}<span>${ORIGIN[r.origin] || ''}</span><span>· ${when(r.started_at)}</span></div>
    ${bubble('me', r.prompt)}${answer ? bubble('ai', answer, `ans${r.id}`, r.origin === 'gpt' ? 'gpt' : '') : live ? `<div class="bub ai muted">${r.origin === 'gpt' ? 'GPT думает…' : 'Работает над этим…'}</div>` : ''}
    ${r.status === 'error' && err ? `<div class="bub ai" style="color:var(--bad)">${txt(err)}</div>` : ''}</div>`;
}
const pages = new Map();
const timelinePage = (id) => {
  if (!pages.has(id)) pages.set(id, { cursor:null, busy:false, error:false, expanded:false });
  return pages.get(id);
};
const pageUrl = (id, before) => `/api/projects/${id}/timeline?paged=1${before ? `&before=${encodeURIComponent(before)}` : ''}`;
export function timelineEarlierHtml(id, attr = 'data-tl-earlier', cls = 'btn sm ms-past') {
  const { cursor, busy, error } = timelinePage(id);
  return cursor ? `<button class="${cls}" type="button" ${attr}="${esc(id)}"${busy ? ' aria-disabled="true"' : ''}>${I('history', 14)}${busy ? 'Загружаю…' : error ? 'Не загрузилось · повторить' : 'Ранние сообщения'}</button>` : '';
}
function uniqueTimeline(items) { return [...new Map(items.map((r) => [r.id, r])).values()]; }
export async function fetchRecentTimeline(id) {
  delete S.tlErr[id];
  const n = (seq[`tl${id}`] = (seq[`tl${id}`] || 0) + 1);
  try {
    const data = await api(pageUrl(id));
    if (n !== seq[`tl${id}`]) return false;
    // A backend still rolling out can return the legacy array, with no cursor.
    const fresh = Array.isArray(data) ? data : data.items;
    if (!Array.isArray(fresh)) throw new Error('Не удалось прочитать историю');
    const page = timelinePage(id), old = S.tl[id] || [], ids = new Set(fresh.map((r) => r.id));
    const first = old.findIndex((r) => ids.has(r.id));
    // If a burst displaced the whole recent page, reload from the new cursor instead of hiding a gap.
    const contiguous = page.expanded && first >= 0;
    if (!contiguous) { page.cursor = data.nextCursor ?? null; page.expanded = false; page.error = false; }
    const keep = old.filter((r) => r.tmp && !fresh.some((x) => x.prompt === r.prompt && x.started_at >= r.started_at - 5000) && Date.now() - r.started_at < 30000);
    S.tl[id] = uniqueTimeline([...(contiguous ? old.slice(0, first) : []), ...fresh, ...keep]);
  } catch (e) { if (n !== seq[`tl${id}`]) return false; if (!(e instanceof AuthError)) S.tlErr[id] = e.message; }
  return true;
}
export async function fetchEarlierTimeline(id) {
  const page = timelinePage(id), cursor = page.cursor;
  if (!cursor || page.busy) return false;
  page.busy = true; page.error = false;
  try {
    const { items, nextCursor } = await api(pageUrl(id, cursor));
    if (page.cursor !== cursor) return false;
    if (!Array.isArray(items)) throw new Error('Не удалось прочитать историю');
    S.tl[id] = uniqueTimeline([...items, ...(S.tl[id] || [])]);
    page.cursor = nextCursor ?? null; page.expanded = true;
    return true;
  } catch (e) { if (!(e instanceof AuthError) && page.cursor === cursor) page.error = true; return false; }
  finally { page.busy = false; }
}
export function timelineAnchor(body, selector) {
  const top = body?.getBoundingClientRect().top;
  const row = body && [...body.querySelectorAll(selector)].find((el) => el.getBoundingClientRect().bottom > top);
  const id = row?.getAttribute(selector.match(/\[([^\]]+)\]/)?.[1]);
  const offset = row?.getBoundingClientRect().top - top;
  return (updated) => {
    const same = updated && id != null && [...updated.querySelectorAll(selector)].find((el) => el.getAttribute(selector.match(/\[([^\]]+)\]/)?.[1]) === id);
    if (same) updated.scrollTop += same.getBoundingClientRect().top - updated.getBoundingClientRect().top - offset;
  };
}
export async function loadEarlierTimeline(id) {
  const button = $(`[data-tl-earlier="${id}"]`);
  if (!button || button.getAttribute('aria-disabled') === 'true') return;
  button.setAttribute('aria-disabled', 'true'); button.textContent = 'Загружаю…';
  await fetchEarlierTimeline(id);
  if (S.drawer?.type !== 'proj' || S.drawer.id !== id) return;
  const restore = timelineAnchor($('#chatBody'), '[data-timeline-id]');
  const focused = document.activeElement?.matches('[data-tl-earlier]');
  renderDrawer();
  const chat = $('#chatBody'); restore(chat);
  if (focused) (chat?.querySelector('[data-tl-earlier]') || chat)?.focus({ preventScroll:true });
}
export async function loadTimeline(id) {
  const had = Boolean(S.tl[id]), cb = $('#chatBody');
  const atEnd = cb ? cb.scrollHeight - cb.scrollTop - cb.clientHeight < 80 : true;
  if (!await fetchRecentTimeline(id)) return;
  if (S.drawer?.type === 'proj' && S.drawer.id === id) {
    const restore = timelineAnchor($('#chatBody'), '[data-timeline-id]');
    renderDrawer();
    const c = $('#chatBody'); if (c && (!had || atEnd)) c.scrollTop = c.scrollHeight; else restore(c);
  }
}
export function openProject(id, focus) { if (chatOn()) return openThread(id); id = Number(id); S.ui.messQ = ''; openDrawer({ type:'proj', id, focus, back:{ type:'mess' } }); loadTimeline(id); }
export function openChats() {
  if (chatOn()) return openChatList();
  S.ui.messQ = ''; openDrawer({ type:'mess', focus:'.ms-row' });
  const missing = [...TEAMK, 'state'].filter((k) => S.data[k] === undefined);
  if (missing.length) load(missing).then(() => { if (S.drawer?.type === 'mess') renderDrawer(); });
}
