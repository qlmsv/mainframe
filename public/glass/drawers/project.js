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
  const pastHtml = !past ? `<button class="btn sm ms-past" type="button" data-past="${esc(p.id)}">${I('history', 14)}Показать раньше</button>`
    : past.busy ? skRows(2, 50) : past.err ? `<p class="muted" style="font-size:12px">Раньше: ${esc(past.err)}</p>`
      : (past.items || []).length ? `<div class="sep-l">Раньше в этой сессии</div>${past.items.map((m) => bubble(m.role === 'user' ? 'me' : 'ai', m.text)).join('')}<div class="sep-l">Дальше из мейнфрейма</div>` : '<p class="muted" style="font-size:12px;margin-bottom:8px">Раньше ничего нет</p>';
  const hist = tl ? (tl.length ? pastHtml + tl.map(runHtml).join('') : emptyBox('history', 'Переписка пустая', 'Напиши задачу ниже, и здесь появится работа'))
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
    <div class="dr-body chat" id="chatBody">${hist}</div>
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
  return `<div class="run"><div class="r1">${stChip(k, lab)}<span>${ORIGIN[r.origin] || ''}</span><span>· ${when(r.started_at)}</span></div>
    ${bubble('me', r.prompt)}${answer ? bubble('ai', answer, `ans${r.id}`, r.origin === 'gpt' ? 'gpt' : '') : live ? `<div class="bub ai muted">${r.origin === 'gpt' ? 'GPT думает…' : 'Работает над этим…'}</div>` : ''}
    ${r.status === 'error' && err ? `<div class="bub ai" style="color:var(--bad)">${txt(err)}</div>` : ''}</div>`;
}
export async function loadTimeline(id) {
  delete S.tlErr[id];
  const had = Boolean(S.tl[id]), cb = $('#chatBody');
  const atEnd = cb ? cb.scrollHeight - cb.scrollTop - cb.clientHeight < 80 : true;
  const n = (seq[`tl${id}`] = (seq[`tl${id}`] || 0) + 1);
  try { const tl = await api(`/api/projects/${id}/timeline`); if (n !== seq[`tl${id}`]) return; S.tl[id] = Array.isArray(tl) ? tl : []; }
  catch (e) { if (n !== seq[`tl${id}`]) return; if (!(e instanceof AuthError)) S.tlErr[id] = e.message; }
  if (S.drawer?.type === 'proj' && S.drawer.id === id) {
    renderDrawer();
    const c = $('#chatBody'); if (c && (!had || atEnd)) c.scrollTop = c.scrollHeight;
  }
}
export function openProject(id, focus) { if (chatOn()) return openThread(id); id = Number(id); S.ui.messQ = ''; openDrawer({ type:'proj', id, focus, back:{ type:'mess' } }); loadTimeline(id); }
export function openChats() {
  if (chatOn()) return openChatList();
  S.ui.messQ = ''; openDrawer({ type:'mess', focus:'.ms-row' });
  const missing = [...TEAMK, 'state'].filter((k) => S.data[k] === undefined);
  if (missing.length) load(missing).then(() => { if (S.drawer?.type === 'mess') renderDrawer(); });
}
