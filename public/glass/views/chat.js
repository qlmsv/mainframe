// Pult: новый чат (12.12.2026). Беседы слева (главная сессия, агенты, проекты), лента справа: ответ печатается,
// шаги агента свёрнуты под ответом, Markdown через marked 18 (MIT, vendor/), кнопки из ответа, цитата, пересылка,
// вложения. Очередь, уведомления и прежние адреса открывают тот же компонент по точным ID.
// API те же, что у старого чата: /api/projects/:id/timeline, /message, /past, /gpt, /api/runs/:id/stop, /api/upload.
import { Marked, Renderer } from '../vendor/marked.esm.js';
import { chatTarget } from '../context.js';
import { closeDrawer } from '../drawers/drawers.js';
import { AuthError, api, headers, load } from '../api.js';
import { D, asked, empAva, empG, empName, isArchived, isHidden, isNekit, isProject, lastAt, nekit, projIndex, roleOf, running } from '../data.js';
import { $, clean, dShort, esc, firstLine, hm, isoDay, plural, runTitle, scrub, toTs } from '../format.js';
import { I } from '../icons.js';
import { fetchEarlierTimeline, fetchRecentTimeline, timelineAnchor, timelineEarlierHtml } from '../drawers/project.js';
import { render, setRoute } from '../render.js';
import { S } from '../state.js';
import { toast } from '../ui.js';

// Compatibility for an older cached entry: every entry now uses this component.
export const chatOn = () => true;
const C = (S.chat = { sel:null, requested:null, view:'list', q:'', drafts:{}, fwd:null, shown:{}, open:new Set(), sig:'', lsig:'', focusRun:null, anchorPending:false, returnTo:null, loadTicket:0, sending:new Set() });
const draft = (id = C.sel) => (C.drafts[id] ||= { text:'', quote:null, files:[], revision:0 });
const changedDraft = () => { draft().revision++; };
const sendingUI = () => { document.querySelectorAll('[data-c2form] [type=submit], [data-c2-say], [data-c2-gpt]').forEach((b) => { b.disabled = C.sending.has(C.sel); }); };
export const chatName = (p) => isHidden(p) ? `${empName(p)} · ${p.name}` : empName(p);
const phone = () => matchMedia('(max-width:760px)').matches;

/* ---------- Markdown ---------- */
const safeUrl = (u) => { const s = String(u || '').trim(); return /^(https?:|mailto:|tel:|#|\/(?!\/))/i.test(s) ? s : ''; };
const md = new Marked({ gfm:true, breaks:true, async:false });
md.use({ renderer: {
  // Raw HTML in an answer is shown as text, never run.
  html: (t) => esc(t.text || t.raw || ''),
  link(t) { const text = this.parser.parseInline(t.tokens), u = safeUrl(t.href); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text; },
  image(t) {
    const u = safeUrl(t.href) || (/^data:image\//i.test(t.href || '') ? t.href : '');
    if (!u) return esc(t.text || '');
    // Outside pictures are a link: the pult loads images only from itself.
    return /^(data:|\/)/i.test(u) ? `<img src="${esc(u)}" alt="${esc(t.text || '')}" loading="lazy">` : `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Картинка${t.text ? `: ${esc(t.text)}` : ''}</a>`;
  },
  code: (t) => `<div class="c2-code"><div class="c2-code-h"><span>${esc(t.lang || '')}</span><button type="button" data-c2-code>${I('copy', 13)}Копировать</button></div><pre><code>${esc(t.text)}</code></pre></div>`,
  table(t) { return `<div class="c2-tbl">${Renderer.prototype.table.call(this, t)}</div>`; },
} });
const mdHtml = (s) => { try { return md.parse(scrub(s)); } catch { return `<p>${esc(s)}</p>`; } };

/* ---------- What an answer carries besides text ---------- */
const PHOTO = /^\s*\[\[(?:фото|photo):\s*(.+?)\s*\]\]\s*$/i;
export function extract(text) {
  const choices = [], copies = []; let photos = 0, react = '';
  const body = String(text || '').split('\n').filter((line) => {
    const l = line.trim();
    const b = l.match(/^\[\[(?:кнопки|buttons):\s*(.+?)\]\]$/i); if (b) { choices.push(...b[1].split('|').map((x) => x.trim()).filter(Boolean).slice(0, 6)); return false; }
    const c = l.match(/^\[\[(?:копировать|copy):\s*(.+?)\s*\|\s*(.+)\]\]$/i); if (c) { copies.push({ label:c[1], text:c[2] }); return false; }
    if (PHOTO.test(l)) { photos++; return false; }
    const r = l.match(/^\[\[(?:реакция|react):\s*(.*)\]\]$/i); if (r) { react = r[1].trim(); return false; }
    if (/^\[\[(?:тихо|quiet)\]\]$/i.test(l)) return false;
    return true;
  }).join('\n').trim();
  return { body, choices, copies, photos, react };
}
// While an answer is still typing, a half-written [[…]] line is not shown.
const liveBody = (s) => extract(String(s).replace(/\n?\[\[[^\]\n]*$/, '')).body;

/* ---------- Steps ---------- */
const TOOL = [[/^(Read|NotebookRead)$/, 'Читает файл'], [/^(Edit|Write|MultiEdit|NotebookEdit)$/, 'Правит файл'], [/^Bash$/, 'Работает в терминале'],
  [/^(Grep|Glob|LS)$/, 'Ищет в файлах'], [/^WebSearch$/, 'Ищет в интернете'], [/^WebFetch$/, 'Читает страницу'], [/^(Task|Agent)$/, 'Поручает помощнику'],
  [/^TodoWrite$/, 'Составляет план'], [/^Skill$/, 'Берёт навык'], [/^mcp__browser__/, 'Работает в браузере'], [/^mcp__telegram__/, 'Telegram'], [/^mcp__mainframe__/, 'Мейнфрейм'], [/^mcp__/, 'Инструмент']];
const toolOf = (e) => { try { const j = JSON.parse(e.content); return { name: String(j.name || ''), input: typeof j.input === 'string' ? j.input : JSON.stringify(j.input || '') }; } catch { return { name: String(e.content || ''), input:'' }; } };
export function toolLabel(name) {
  const hit = TOOL.find(([re]) => re.test(name)); if (!hit) return name;
  const act = /^mcp__[^_]+(?:_[^_]+)*__(.+)$/.exec(name)?.[1];
  return act && hit[1] !== 'Работает в браузере' ? `${hit[1]}: ${act.replace(/_/g, ' ')}` : hit[1];
}
const dur = (a, b) => { const s = Math.max(0, Math.round((toTs(b) - toTs(a)) / 1000)); return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин${s % 60 ? ` ${s % 60} с` : ''}`; };

/* ---------- Threads ---------- */
export function threads() {
  const q = C.q.trim().toLowerCase();
  const last = (p) => (p.last ? firstLine(clean(p.last.result)) || runTitle(p.last.prompt) : '');
  return (D.projects || []).filter((p) => !isArchived(p))
    .filter((p) => !q || [chatName(p), roleOf(p), last(p)].some((x) => String(x || '').toLowerCase().includes(q)))
    .sort((a, b) => (isNekit(b) - isNekit(a)) || lastAt(b) - lastAt(a)).map((p) => ({ p, last: last(p) }));
}
const runOf = (p) => running().find((r) => r.project_id === p.id && ['running', 'queued'].includes(r.status));
const shortTime = (ts) => { const t = toTs(ts); if (!t) return ''; return isoDay(t) === isoDay(Date.now()) ? hm(t) : dShort(t); };
const dots = '<span class="c2-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
function rowsHtml() {
  if (!D.projects) return '<div class="sk-col">' + '<div class="sk" style="height:52px"></div>'.repeat(6) + '</div>';
  const all = threads(); if (!all.length) return `<p class="muted c2-none">Никого не нашёл по «${esc(C.q)}»</p>`;
  const row = ({ p, last }) => {
    const g = empG(p, projIndex(p)), run = runOf(p), k = asked().some((a) => a.project_id === p.id) ? 'wait' : run ? 'ok' : 'free';
    const line = run || k === 'ok' ? `<span class="c2-live">${run?.status === 'queued' ? 'в очереди' : 'печатает'}${dots}</span>` : k === 'wait' ? '<span class="c2-wait">ждёт твоего ответа</span>' : esc(scrub(last) || roleOf(p));
    return `<button class="c2-row${k === 'wait' ? ' unread' : ''}" type="button" data-c2t="${p.id}" aria-current="${String(C.sel === p.id && (!phone() || C.view === 'th'))}">${empAva(p, g, 40)}<span class="c2-rt"><span class="c2-r1"><b>${esc(chatName(p))}</b><small>${shortTime(lastAt(p))}</small></span><span class="c2-r2"><span class="clamp1">${line}</span>${k === 'wait' ? '<i class="c2-dot" aria-label="ждёт ответа"></i>' : ''}</span></span></button>`;
  };
  const ag = all.filter((x) => !isProject(x.p)), pr = all.filter((x) => isProject(x.p));
  return `${ag.map(row).join('')}${pr.length ? `<div class="c2-sec">Проекты</div>${pr.map(row).join('')}` : ''}`;
}

/* ---------- One run: the message, the typing answer, the steps ---------- */
const ACTS = []; // copy texts and button texts of the shown feed, by index
const actIdx = (v) => ACTS.push(v) - 1;
const ATT = /\n*Вложения \(открой через Read[^\n]*\n((?:- .+\n?)+)[\s\S]*$/;
function userHtml(r) {
  let t = String(r.prompt || '');
  if (r.origin === 'cron' || /^\[Задача по расписанию/.test(t)) return `<div class="c2-sys">${I('clock', 12)}${esc(runTitle(t))}</div>`;
  const files = (ATT.exec(t)?.[1] || '').split('\n').map((x) => x.replace(/^- /, '').trim()).filter(Boolean);
  t = t.replace(ATT, '').replace(/^\[[^\]]*\]\s*/, '').trim();
  const q = /^((?:> ?.*\n?)+)\n*/.exec(t); let quote = '';
  if (q) { quote = q[1].replace(/^> ?/gm, '').trim(); t = t.slice(q[0].length); }
  const bg = ['inbox', 'system', 'marketing'].includes(r.origin), id = `c2p${r.id}`, cut = t.length > 600 && !S.expanded.has(id);
  return `<div class="c2-me${bg ? ' bg' : ''}">${quote ? `<div class="c2-q">${esc(scrub(quote))}</div>` : ''}${t ? `<div id="${id}" class="c2-mt${cut ? ' cut' : ''}">${esc(scrub(t))}</div>` : ''}${cut ? `<button class="linkbtn" type="button" data-expand="${id}">Показать полностью</button>` : ''}${files.length ? `<div class="c2-files">${files.map((f) => `<span>${I('clip', 12)}${esc(f.split('/').pop())}</span>`).join('')}</div>` : ''}<small>${shortTime(r.started_at)}</small></div>`;
}
function stepsHtml(r, texts) {
  const ev = (r.events || []).filter((e) => e.kind === 'tool' || (e.kind === 'text' && texts.includes(e)));
  if (!ev.length) return '';
  const tools = ev.filter((e) => e.kind === 'tool').length;
  const live = ['running', 'queued'].includes(r.status);
  const head = `${I('steps', 14)}${tools ? `${tools} ${plural(tools, 'шаг', 'шага', 'шагов')}` : 'Ход работы'}${!live && r.finished_at ? ` · ${dur(r.started_at, r.finished_at)}` : ''}`;
  const li = ev.map((e) => {
    if (e.kind === 'text') return `<li class="note">${esc(scrub(clean(e.content)).slice(0, 400))}</li>`;
    const t = toolOf(e), inp = String(t.input || '').replace(/\s+/g, ' ').slice(0, 160);
    return `<li><b>${esc(toolLabel(t.name))}</b>${inp ? `<code>${esc(scrub(inp))}</code>` : ''}</li>`;
  }).join('');
  return `<details class="c2-steps" data-steps="${r.id}"${C.open.has(r.id) ? ' open' : ''}><summary>${head}</summary><ol>${li}</ol></details>`;
}
function photosHtml(r, n) {
  if (!n) return '';
  const ph = S.photos[`r${r.id}`];
  if (!ph) { loadPhotos(r, n); return '<div class="c2-imgs"><div class="sk" style="height:180px"></div></div>'; }
  return ph.urls?.length ? `<div class="c2-imgs">${ph.urls.map((u, i) => `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Картинка ${i + 1}"></a>`).join('')}</div>` : '';
}
async function loadPhotos(r, n) {
  const k = `r${r.id}`; if (S.photos[k]) return; S.photos[k] = { busy:true };
  const urls = [];
  for (let i = 0; i < n; i++) {
    try { const res = await fetch(`/api/runs/${r.id}/photo/${i}`, { headers: headers(), credentials:'same-origin' }); if (!res.ok) break; urls.push(URL.createObjectURL(await res.blob())); } catch { break; }
  }
  S.photos[k] = { urls }; C.sig = ''; patchThread();
}
export function workPhrase(r) {
  if (r.status === 'queued') return 'Ждёт своей очереди';
  const last = [...(r.events || [])].reverse().find((e) => e.kind === 'tool' || e.kind === 'text');
  if (!last) return 'Думает';
  return last.kind === 'tool' ? toolLabel(toolOf(last).name) : 'Пишет ответ';
}
function runHtml(r, isLast) {
  const texts = (r.events || []).filter((e) => e.kind === 'text');
  const live = ['running', 'queued'].includes(r.status);
  const full = live ? texts.map((e) => e.content).join('\n\n') : (r.result || texts[texts.length - 1]?.content || '');
  const x = live ? { body: liveBody(full), choices:[], copies:[], photos:0, react:'' } : extract(full);
  const err = r.status === 'error' ? (r.events || []).filter((e) => e.kind === 'error').pop()?.content || r.result : '';
  if (C.shown[r.id] === undefined) C.shown[r.id] = live ? 0 : x.body.length;
  const shown = Math.min(C.shown[r.id], x.body.length), typing = shown < x.body.length;
  if (typing) queueMicrotask(tick);
  const midTexts = live ? [] : texts.slice(0, -1);
  const pending = asked().find((a) => String(a.id) === String(r.id) && a.project_id === C.sel);
  if (pending) x.choices = pending.choices || x.choices;
  const used = (!isLast && !pending) || S.gone.has(`a${r.id}`);
  const choices = x.choices.length && !used ? `<div class="c2-choices">${x.choices.map((c, i) => `<button class="${i === 0 ? 'pri' : ''}" type="button" data-c2-say="${actIdx(c)}" data-run="${r.id}"${used ? ' disabled' : ''}>${esc(c)}</button>`).join('')}</div>` : '';
  const copies = x.copies.length ? `<div class="c2-choices">${x.copies.map((c) => `<button type="button" data-c2-copy="${actIdx(c.text)}">${I('copy', 13)}${esc(c.label)}</button>`).join('')}</div>` : '';
  const acts = !live && x.body ? `<div class="c2-acts"><button type="button" data-c2-quote="${actIdx(x.body)}" aria-label="Ответить на это сообщение" title="Ответить">${I('reply', 15)}</button><button type="button" data-c2-fwd="${r.id}" data-t="${actIdx(x.body)}" aria-label="Переслать другому агенту" title="Переслать">${I('fwd', 15)}</button><button type="button" data-c2-copy="${actIdx(x.body)}" aria-label="Скопировать" title="Скопировать">${I('copy', 15)}</button></div>` : '';
  const fwd = C.fwd?.run === r.id ? fwdHtml() : '';
  const work = live ? `<div class="c2-work" role="status"><span class="c2-orb" aria-hidden="true"></span><span class="c2-shim">${esc(workPhrase(r))}</span><button type="button" data-stop="${r.id}" aria-label="Остановить" title="Остановить">${I('stop', 13)}</button></div>` : '';
  const ai = x.body || err || x.react || live || choices || x.photos ? `<div class="c2-ai${r.origin === 'gpt' ? ' gpt' : ''}">
      ${photosHtml(r, x.photos)}
      ${x.body ? `<div class="c2-md${typing ? ' typing' : ''}" data-md="${r.id}">${mdHtml(x.body.slice(0, shown))}</div>` : ''}
      ${x.react && !x.body ? `<div class="c2-react">${esc(x.react)}</div>` : ''}
      ${err ? `<div class="c2-err">Не получилось: ${esc(scrub(clean(err)).slice(0, 400))}</div>` : ''}
      ${r.status === 'stopped' ? '<div class="c2-sys">Остановлено</div>' : ''}
      ${work}${choices}${copies}${stepsHtml(r, midTexts)}${acts}${fwd}</div>` : '';
  return `<div class="c2-run${String(C.focusRun) === String(r.id) ? ' is-target' : ''}" data-run="${r.id}" tabindex="-1">${r.origin === 'gpt' ? '' : userHtml(r)}${ai}</div>`;
}
function fwdHtml() {
  const list = threads().filter(({ p }) => p.id !== C.sel);
  return `<div class="c2-fwd" role="menu" aria-label="Кому переслать"><b>Переслать</b>${list.map(({ p }) => `<button type="button" role="menuitem" data-c2-fwdto="${p.id}">${empAva(p, empG(p, projIndex(p)), 24)}<span>${esc(chatName(p))}</span></button>`).join('')}<button type="button" class="c2-fwdx" data-c2-fwdx>Отмена</button></div>`;
}
// The typing effect: the answer comes from the mainframe in whole blocks, here it is shown letter by letter.
let ticking = false;
function tick() {
  if (ticking) return; ticking = true;
  const step = () => {
    let more = false;
    document.querySelectorAll('.c2-md.typing').forEach((el) => {
      const id = Number(el.dataset.md), r = (S.tl[C.sel] || []).find((x) => x.id === id); if (!r) return;
      const texts = (r.events || []).filter((e) => e.kind === 'text');
      const live = ['running', 'queued'].includes(r.status);
      const body = live ? liveBody(texts.map((e) => e.content).join('\n\n')) : extract(r.result || texts[texts.length - 1]?.content || '').body;
      const left = body.length - (C.shown[id] || 0);
      if (left <= 0) { el.classList.remove('typing'); return; }
      C.shown[id] = (C.shown[id] || 0) + Math.max(3, Math.ceil(left / 24));
      el.innerHTML = mdHtml(body.slice(0, C.shown[id]));
      if (C.shown[id] >= body.length) el.classList.remove('typing'); else more = true;
      const b = $('#c2Body'); if (b && b.dataset.end === '1') b.scrollTop = b.scrollHeight;
    });
    if (more) requestAnimationFrame(step); else ticking = false;
  };
  requestAnimationFrame(step);
}
function feedHtml(p) {
  ACTS.length = 0;
  const tl = S.tl[p.id], past = S.past[`c2${p.id}`];
  if (!tl) return S.tlErr[p.id] ? `<div class="err" role="alert"><b>Не загрузилось</b><span>${esc(S.tlErr[p.id])}</span><button class="btn sm" type="button" data-c2t="${p.id}">Повторить</button></div>` : '<div class="sk-col"><div class="sk" style="height:60px;width:60%;margin-left:auto"></div><div class="sk" style="height:120px"></div><div class="sk" style="height:60px;width:50%;margin-left:auto"></div></div>';
  const pastHtml = !past ? (p.session_id ? `<button class="c2-past" type="button" data-c2-past="${p.id}">${I('history', 13)}Архив Claude</button>` : '')
    : past.busy ? '<div class="sk" style="height:40px"></div>' : past.err ? `<p class="muted c2-none">${esc(past.err)}</p>`
      : (past.items || []).length ? `${past.items.map((m) => (m.role === 'user' ? `<div class="c2-me old"><div class="c2-mt">${esc(scrub(runTitle(m.text)))}</div></div>` : `<div class="c2-ai old"><div class="c2-md">${mdHtml(extract(m.text).body)}</div></div>`)).join('')}<div class="c2-cut">Дальше из мейнфрейма</div>` : '';
  if (!tl.length) return `${pastHtml}<div class="c2-hello">${empAva(p, empG(p, projIndex(p)), 56)}<b>${esc(chatName(p))}</b><span>${esc(roleOf(p))}</span><small>Напиши задачу ниже: ответ появится здесь, шаги работы под ним.</small></div>`;
  const lastId = tl[tl.length - 1].id;
  return timelineEarlierHtml(p.id, 'data-c2-earlier', 'c2-past') + pastHtml + tl.map((r) => runHtml(r, r.id === lastId)).join('');
}
function barHtml(p) {
  const run = runOf(p), k = asked().some((a) => a.project_id === p.id) ? 'wait' : run ? 'ok' : 'free';
  const sub = run || k === 'ok' ? `<span class="c2-live">${run?.status === 'queued' ? 'в очереди' : 'печатает'}${dots}</span>` : k === 'wait' ? '<span class="c2-wait">ждёт твоего ответа</span>' : esc(roleOf(p));
  const engine = D.state?.gpt?.webChat ? `GPT${D.state.gpt.model ? ` · ${esc(D.state.gpt.model)}` : ''}` : esc(D.state?.model?.name || 'Claude');
  return `<button class="ibtn sm c2-back${C.returnTo ? ' c2-source' : ''}" type="button" data-c2-back aria-label="${C.returnTo === 'home' ? 'Назад к решениям' : 'К списку бесед'}">${I('arrowL', 17)}${C.returnTo === 'home' ? '<span>Решения</span>' : ''}</button>${empAva(p, empG(p, projIndex(p)), 34)}<div class="c2-who"><b id="c2-t">${esc(chatName(p))}</b><small>${engine} · ${sub}</small></div><details class="c2-tools"><summary class="ibtn sm" aria-label="Меню чата">${I('dots', 15)}</summary><div class="c2-tools-menu"><button type="button" data-member-edit="${p.id}">Настройки беседы</button><button type="button" data-c2-clarify>Уточнить ответ</button>${D.state?.gpt?.connected ? '<button type="button" data-c2-gpt>Второе мнение GPT</button>' : ''}<p>Новый чат пока недоступен: история и контекст общие для этой беседы.</p></div></details>`;
}
function sendHtml(p) {
  return `<form class="c2-send" data-c2form>
    <div class="c2-pre" id="c2Pre">${preHtml()}</div>
    <div class="c2-box"><label class="c2-attach ibtn sm" title="Приложить файл" aria-label="Приложить файл">${I('clip', 17)}<input type="file" multiple data-c2-file hidden></label>
    <label class="vh" for="c2msg">Сообщение</label><textarea id="c2msg" name="prompt" rows="1" maxlength="8000" enterkeyhint="send" data-keep="c2-${p.id}" placeholder="Сообщение" autocomplete="off">${esc(draft(p.id).text)}</textarea>
    <button class="c2-go" type="submit" aria-label="Отправить"${C.sending.has(p.id) ? ' disabled' : ''}>${I('send', 17)}</button></div></form>`;
}
function preHtml() {
  const q = draft().quote ? `<div class="c2-chip q">${I('reply', 13)}<span class="clamp1">${esc(scrub(clean(draft().quote)))}</span><button type="button" data-c2-unquote aria-label="Убрать цитату">${I('x', 13)}</button></div>` : '';
  const f = draft().files.map((x, i) => `<div class="c2-chip">${I('clip', 13)}<span class="clamp1">${esc(x.name)}${x.busy ? ' · загружаю' : ''}</span><button type="button" data-c2-unfile="${i}" aria-label="Убрать файл">${I('x', 13)}</button></div>`).join('');
  return q + f;
}
const selP = () => (D.projects || []).find((x) => x.id === C.sel);
function ensureSel() {
  if (C.requested != null) { C.sel = (D.projects || []).some((p) => p.id === C.requested) ? C.requested : null; return; }
  if (C.sel && selP()) return;
  C.sel = nekit()?.id ?? (D.projects || [])[0]?.id ?? null;
  if (C.sel && !S.tl[C.sel]) loadThread(C.sel);
}

/* ---------- Page ---------- */
export function renderChat() {
  ensureSel(); C.sig = ''; C.lsig = '';
  const p = selP();
  document.body.classList.toggle('c2-th-open', C.view === 'th');
  return `<div class="c2" data-c2 data-view="${C.view}" data-sel="${p?.id ?? ''}">
    <aside class="c2-list" aria-label="Беседы"><div class="c2-search"><label class="vh" for="c2q">Поиск по беседам</label><input class="inp" id="c2q" type="search" data-c2q data-keep="c2q" placeholder="Поиск" value="${esc(C.q)}" autocomplete="off"></div><div class="c2-rows" id="c2Rows">${rowsHtml()}</div></aside>
    <section class="c2-th" aria-labelledby="c2-t">${p ? `<div class="c2-bar" id="c2Bar">${barHtml(p)}</div><div class="c2-body" id="c2Body" tabindex="-1" data-end="1"><div class="c2-feed" id="c2Feed">${feedHtml(p)}</div></div>${sendHtml(p)}` : '<div class="c2-body"></div>'}</section>
  </div>`;
}
// A live update redraws only what changed; the composer, its text and focus stay as they are.
export function patchChat() {
  const root = document.querySelector('[data-c2]'); if (!root) return false;
  ensureSel();
  const p = selP(); if (!p || !$('#c2Feed')) return false;
  if (Number(root.dataset.sel || p.id) !== p.id || !$('#c2msg') || $('#c2msg').dataset.keep !== `c2-${p.id}`) return false;
  root.dataset.view = C.view;
  document.body.classList.toggle('c2-th-open', C.view === 'th');
  const rows = $('#c2Rows'), lh = rowsHtml();
  if (lh !== C.lsig) { const st = rows.scrollTop; rows.innerHTML = lh; rows.scrollTop = st; C.lsig = lh; }
  const bar = $('#c2Bar'), bh = barHtml(p); if (bar.innerHTML !== bh) bar.innerHTML = bh;
  sendingUI(); patchThread();
  return true;
}
function patchThread() {
  const p = selP(), feed = $('#c2Feed'), body = $('#c2Body'); if (!p || !feed || !body) return;
  const sig = JSON.stringify([(S.tl[p.id] || []).map((r) => [r.id, r.status, (r.events || []).length, (r.result || '').length]), S.past[`c2${p.id}`]?.items?.length ?? S.past[`c2${p.id}`]?.busy, S.tlErr[p.id], S.money, C.fwd?.run, [...S.gone].length, Boolean(S.tl[p.id]), D.state?.gpt?.connected, C.focusRun, asked().map((a) => a.id), timelineEarlierHtml(p.id, 'data-c2-earlier', 'c2-past')]);
  if (sig === C.sig) return;
  const end = body.scrollHeight - body.scrollTop - body.clientHeight < 90;
  C.sig = sig; feed.innerHTML = feedHtml(p);
  if (C.anchorPending) requestAnimationFrame(focusMessage);
  else if (end) { body.scrollTop = body.scrollHeight; body.dataset.end = '1'; }
}
export function chatOpened() { const b = $('#c2Body'); if (b && !C.focusRun) b.scrollTop = b.scrollHeight; C.sig = JSON.stringify([]); patchThread(); }

/* ---------- Data ---------- */
function focusMessage() {
  if (S.route !== 'chat' || !C.anchorPending) return;
  const body = $('#c2Body'), row = [...(body?.querySelectorAll('.c2-run') || [])].find((el) => el.dataset.run === String(C.focusRun));
  if (!row) return;
  C.anchorPending = false;
  body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top - 16;
  body.dataset.end = '0';
  if (document.activeElement?.id !== 'c2msg') row.focus({ preventScroll:true });
}
export async function loadThread(id) {
  if (!await fetchRecentTimeline(id)) return;
  if (S.route === 'chat' && C.sel === id) patchThread();
}
export async function showThread(id, { runId = null, returnTo = null } = {}) {
  id = Number(id); if (!(D.projects || []).some((p) => p.id === id)) return toast('Этой переписки больше нет');
  closeDrawer();
  C.requested = id; C.sel = id; C.view = 'th'; C.fwd = null; C.returnTo = returnTo === 'home' ? 'home' : null;
  C.focusRun = runId; C.anchorPending = Boolean(runId);
  const ticket = ++C.loadTicket;
  render(); chatOpened();
  await loadThread(id);
  // Load complete earlier pages of the same thread until its exact target is found.
  while (ticket === C.loadTicket && S.route === 'chat' && C.sel === id && runId && !(S.tl[id] || []).some((r) => String(r.id) === String(runId))) {
    if (!await fetchEarlierTimeline(id)) break;
  }
  if (ticket !== C.loadTicket || S.route !== 'chat' || C.sel !== id) return;
  C.sig = ''; patchThread(); focusMessage();
  if (runId && !(S.tl[id] || []).some((r) => String(r.id) === String(runId))) { C.anchorPending = false; toast('Сообщение не найдено в истории этой переписки', true); }
}
export function openThread(id, { runId = null, returnTo = null, replace = false } = {}) {
  const target = chatTarget(Number(id), runId, returnTo), from = S.address || 'home';
  closeDrawer();
  if (target === S.address) return showThread(id, { runId, returnTo });
  history[replace ? 'replaceState' : 'pushState']({ chatFrom:replace ? history.state?.chatFrom : from }, '', `#${target}`);
  setRoute(target, true);
}
export async function openDecision(id, { projectId = null, replace = false } = {}) {
  if (!D.home || !D.projects) await load(['home', 'projects']);
  const a = asked().find((x) => String(x.id) === String(id));
  const pid = a?.project_id ?? Number(projectId);
  if (!pid) return toast('На этот вопрос уже ответили');
  return openThread(pid, { runId:id, returnTo:'home', replace });
}
export function prepareChatRoute(q) {
  if (!q.has('proj')) return openChatList({ navigate:false });
  C.requested = Number(q.get('proj')); C.view = 'th'; C.returnTo = q.get('from') === 'home' ? 'home' : null;
  C.focusRun = q.get('run'); C.anchorPending = Boolean(C.focusRun); C.loadTicket++;
}
export function openChatList({ navigate = true } = {}) {
  C.requested = null; C.view = 'list'; C.focusRun = null; C.anchorPending = false; C.returnTo = null; C.loadTicket++;
  if (!navigate) return;
  closeDrawer();
  if (S.address !== 'chat') { history.pushState(null, '', '#chat'); setRoute('chat'); }
  else render();
}
function backToList() {
  $('#c2msg')?.blur();
  const target = C.returnTo || 'chat';
  if (history.state?.chatFrom === target) { history.back(); return; }
  if (target === 'chat') openChatList({ navigate:false });
  history.replaceState(null, '', `#${target}`); setRoute(target, true);
}

/* ---------- Sending ---------- */
const ATT_HEAD = 'Вложения (открой через Read, это скриншоты или файлы от владельца):';
async function send(text, pid = C.sel, { quote = draft(pid).quote, files = [...draft(pid).files], composer = false } = {}) {
  if (C.sending.has(pid)) return false;
  text = String(text || '').trim();
  const paths = files.filter((f) => f.path).map((f) => f.path);
  if (files.some((f) => f.busy)) { toast('Файл ещё загружается', true); return false; }
  if (!text && !paths.length) return false;
  const submitted = draft(pid), revision = submitted.revision;
  C.sending.add(pid); sendingUI();
  let prompt = text;
  if (quote) prompt = `${clean(quote, true).slice(0, 500).split('\n').map((l) => `> ${l}`).join('\n')}\n\n${prompt}`;
  if (paths.length) prompt = `${prompt || 'Посмотри вложение.'}\n\n${ATT_HEAD}\n${paths.map((x) => `- ${x}`).join('\n')}`;
  const tmp = { id:`t${Date.now()}`, tmp:true, prompt, origin:'ui', status:'queued', events:[], started_at:Date.now() };
  (S.tl[pid] ||= []).push(tmp); C.shown[tmp.id] = 0;
  if (pid === C.sel) { const b = $('#c2Body'); if (b) b.dataset.end = '1'; C.sig = ''; patchThread(); }
  try {
    await api(`/api/projects/${pid}/message`, { method:'POST', body:{ prompt } });
    // The draft belongs to the thread, not to a DOM node that a render may replace.
    // Keep every component if the owner edited anything while the request was pending.
    if (composer && draft(pid) === submitted && submitted.revision === revision) {
      submitted.text = ''; submitted.quote = null; submitted.files = []; submitted.revision++;
      if (pid === C.sel) { const ta = $('#c2msg'); if (ta) { ta.value = ''; grow(ta); } refreshPre(); }
    }
    loadThread(pid);
    return true;
  } catch (e) {
    S.tl[pid] = (S.tl[pid] || []).filter((r) => r !== tmp); C.sig = ''; patchThread();
    if (!(e instanceof AuthError)) toast(e.message || 'Не отправилось. Черновик сохранён', true);
    return false;
  } finally { C.sending.delete(pid); sendingUI(); }
}
async function attach(input) {
  const target = draft();
  for (const f of [...input.files]) {
    if (f.size > 25e6) { toast(`«${f.name}» больше 25 МБ`, true); continue; }
    const item = { name: f.name, busy:true }; target.files.push(item); target.revision++; refreshPre();
    try {
      const data = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(f); });
      item.path = (await api('/api/upload', { method:'POST', body:{ name: f.name, data } })).path;
    } catch (e) { target.files = target.files.filter((x) => x !== item); target.revision++; if (!(e instanceof AuthError)) toast(`«${f.name}» не загрузился`, true); }
    item.busy = false; refreshPre();
  }
  input.value = '';
}
const refreshPre = () => { const pre = $('#c2Pre'); if (pre) pre.innerHTML = preHtml(); };
const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight, (window.visualViewport?.height || innerHeight) * .3)}px`; };
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { toast('Не удалось скопировать', true); } }

/* ---------- Events ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target.closest?.('button,[data-c2t]'); if (!t || !t.closest('[data-c2]')) return;
  const d = t.dataset;
  if (d.c2t) { if (S.tlErr[Number(d.c2t)]) delete S.tlErr[Number(d.c2t)]; return openThread(d.c2t); }
  if ('c2Back' in d) return backToList();
  if (d.c2Say !== undefined) { const v = ACTS[Number(d.c2Say)], key = `a${d.run}`; if (v == null || C.sending.has(C.sel) || S.gone.has(key)) return; S.gone.add(key); t.disabled = true; const ok = await send(v, C.sel, { quote:null, files:[] }); if (!ok) { S.gone.delete(key); C.sig = ''; patchThread(); } return; }
  if (d.c2Copy !== undefined) return copy(ACTS[Number(d.c2Copy)] ?? '');
  if ('c2Code' in d) return copy(t.closest('.c2-code')?.querySelector('code')?.textContent || '');
  if (d.c2Quote !== undefined) { draft().quote = ACTS[Number(d.c2Quote)] || ''; changedDraft(); refreshPre(); $('#c2msg')?.focus(); return; }
  if ('c2Unquote' in d) { draft().quote = null; changedDraft(); refreshPre(); return; }
  if (d.c2Unfile !== undefined) { draft().files.splice(Number(d.c2Unfile), 1); changedDraft(); refreshPre(); return; }
  if (d.c2Fwd) { C.fwd = C.fwd?.run === Number(d.c2Fwd) ? null : { run:Number(d.c2Fwd), text: ACTS[Number(d.t)] || '' }; C.sig = ''; patchThread(); return; }
  if ('c2Fwdx' in d) { C.fwd = null; C.sig = ''; patchThread(); return; }
  if (d.c2Fwdto) {
    const from = selP(), to = Number(d.c2Fwdto), f = C.fwd; if (!f) return;
    C.fwd = null;
    const ok = await send(`Переслано, автор: ${empName(from)}.\n\n${f.text}`, to, { quote:null, files:[] });
    if (ok) { toast(`Переслал: ${empName((D.projects || []).find((x) => x.id === to))}`); openThread(to, { push:false }); }
    return;
  }
  if ('c2Clarify' in d) { const ta = $('#c2msg'); if (ta) { ta.focus(); if (!ta.value) { ta.value = 'Уточни, пожалуйста: '; draft().text = ta.value; changedDraft(); grow(ta); } } t.closest('details').open = false; return; }
  if ('c2Gpt' in d) {
    const pid = C.sel; if (C.sending.has(pid)) return;
    const q = draft(pid).text.trim();
    C.sending.add(pid); sendingUI();
    try { await api(`/api/projects/${pid}/gpt`, { method:'POST', body:{ prompt:q } }); toast('Спросил GPT'); loadThread(pid); }
    catch (err) { if (!(err instanceof AuthError)) toast(err.message, true); }
    finally { C.sending.delete(pid); sendingUI(); }
    return;
  }
  if (d.c2Earlier) {
    if (t.getAttribute('aria-disabled') === 'true') return;
    const id = Number(d.c2Earlier);
    t.setAttribute('aria-disabled', 'true'); t.textContent = 'Загружаю…';
    await fetchEarlierTimeline(id);
    if (S.route !== 'chat' || C.sel !== id) return;
    const body = $('#c2Body'), restore = timelineAnchor(body, '.c2-run[data-run]');
    const focused = document.activeElement?.matches('[data-c2-earlier]');
    C.sig = ''; patchThread(); restore(body);
    if (body) body.dataset.end = body.scrollHeight - body.scrollTop - body.clientHeight < 90 ? '1' : '0';
    if (focused) (body?.querySelector('[data-c2-earlier]') || body)?.focus({ preventScroll:true });
    return;
  }
  if (d.c2Past) {
    const id = Number(d.c2Past), k = `c2${id}`; S.past[k] = { busy:true }; C.sig = ''; patchThread();
    try { S.past[k] = await api(`/api/projects/${id}/past?limit=60`); } catch (err) { S.past[k] = { err: err.message }; }
    const b = $('#c2Body'); C.sig = ''; if (b) b.dataset.end = '0'; patchThread(); if (b) b.scrollTop = 0;
  }
});
// On a phone a tap on an answer shows its actions (reply, forward, copy); on a computer they show on hover.
document.addEventListener('click', (e) => {
  const ai = e.target.closest?.('.c2-ai'); if (!ai || e.target.closest('a,button,summary,.c2-steps')) return;
  document.querySelectorAll('.c2-ai.act').forEach((x) => { if (x !== ai) x.classList.remove('act'); });
  ai.classList.toggle('act');
});
document.addEventListener('toggle', (e) => { const el = e.target; if (el.matches?.('.c2-steps')) { const id = Number(el.dataset.steps); if (el.open) C.open.add(id); else C.open.delete(id); } }, true);
document.addEventListener('submit', async (e) => {
  const f = e.target.closest?.('[data-c2form]'); if (!f) return;
  e.preventDefault();
  const ta = $('#c2msg'), pid = C.sel;
  if (!ta || C.sending.has(pid)) return;
  if (draft(pid).text !== ta.value) { draft(pid).text = ta.value; changedDraft(); }
  await send(ta.value, pid, { composer:true });
});
document.addEventListener('keydown', (e) => {
  if (e.target.id !== 'c2msg' || e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
  if (phone()) return; // on a phone Enter is a new line, the send button sends
  e.preventDefault(); e.target.closest('form')?.requestSubmit();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'c2msg') { draft().text = e.target.value; changedDraft(); grow(e.target); }
  if (e.target.matches?.('[data-c2q]')) { C.q = e.target.value; const rows = $('#c2Rows'); if (rows) { rows.innerHTML = rowsHtml(); C.lsig = rows.innerHTML; } }
});
document.addEventListener('change', (e) => { if (e.target.matches?.('[data-c2-file]')) attach(e.target); });
// Scrolled up to read: new text does not pull the feed down.
document.addEventListener('scroll', (e) => { const b = e.target; if (b.id === 'c2Body') b.dataset.end = b.scrollHeight - b.scrollTop - b.clientHeight < 90 ? '1' : '0'; }, true);
// Paste a screenshot straight into the message box.
document.addEventListener('paste', (e) => {
  if (e.target.id !== 'c2msg') return;
  const files = [...(e.clipboardData?.files || [])]; if (!files.length) return;
  e.preventDefault(); attach({ files, set value(_) { /* not an input */ } });
});

document.addEventListener('pointerdown', (e) => { document.querySelectorAll('.c2-tools[open]').forEach((el) => { if (!el.contains(e.target)) el.open = false; }); });
