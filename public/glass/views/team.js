// Pult: Сотрудники и Память.
import { DEPT_NAMES } from '../base.js';
import { D, asked, empAva, empG, empName, empStatus, isArchived, isNekit, isProject, lastAt, placeOfAgent, projIndex, projectsSorted, roleOf, running, weekRuns } from '../data.js';
import { clean, dayWord, esc, firstLine, plural, runTitle, scrub, txt, when } from '../format.js';
import { I } from '../icons.js';
import { btn, emptyBox, errBox, kc, kv, need, num, ph, phPlace, skRows, stChip, tile } from '../parts.js';
import { S } from '../state.js';
import { schedPanel } from './schedule.js';

/* ================= ИИ-сотрудники ================= */
// One row per agent or project: name, what it answers for, status, last work; a pencil to edit.
export function memberRow(p) {
  const g = empG(p, projIndex(p)), [k, lab] = empStatus(p), wk = weekRuns(p);
  const last = p.last ? (firstLine(p.last.result) || runTitle(p.last.prompt)) : '';
  return `<div class="mrow">
    <button class="mrow-m" type="button" data-member-edit="${esc(p.id)}" aria-label="Профиль: ${esc(empName(p))}">${empAva(p, g, 40)}<span class="mrow-t"><b>${esc(empName(p))}</b><small>${esc(roleOf(p))}</small>${last ? `<span class="mrow-l clamp1">Последнее: ${esc(scrub(last))}</span>` : ''}</span></button>
    <span class="mrow-s">${stChip(k, lab)}<small>${lastAt(p) ? when(lastAt(p)) : 'ещё не работал'}${wk ? ` · ${wk} за неделю` : ''}</small></span>
    <span class="mrow-a"><button class="btn sm" type="button" data-proj="${esc(p.id)}">${I('send', 13)}Написать</button><button class="ibtn sm" type="button" data-member-edit="${esc(p.id)}" aria-label="Изменить: ${esc(empName(p))}">${I('settings', 15)}</button></span>
  </div>`;
}
export function archiveList(kind) {
  const ps = (D.projects || []).filter((p) => isArchived(p) && (kind === 'project' ? isProject(p) : !isProject(p)));
  if (!ps.length) return '';
  return `<details class="fold gap"><summary>Архив · ${ps.length}</summary><div class="mlist">${ps.map((p) => `<div class="mrow arch"><span class="mrow-m">${empAva(p, empG(p, projIndex(p)), 34)}<span class="mrow-t"><b>${esc(empName(p))}</b><small>${esc(roleOf(p))}</small></span></span><span class="mrow-a"><button class="btn sm" type="button" data-member-restore="${esc(p.id)}">${I('refresh', 13)}Вернуть</button><button class="btn sm danger" type="button" data-member-purge="${esc(p.id)}">${I('x', 13)}Удалить навсегда</button></span></div>`).join('')}</div></details>`;
}
export function renderAI() {
  const ps = projectsSorted();
  const nk = ps.find(isNekit), rest = ps.filter((p) => !isNekit(p));
  const groups = Object.entries(DEPT_NAMES).map(([k, name]) => [name, rest.filter((p) => placeOfAgent(p) === k)]).filter(([, l]) => l.length);
  const list = need(['projects'], () => `${nk ? `<div class="mlist">${memberRow(nk)}</div>` : ''}${groups.map(([name, l]) => `<h3 class="mgroup">${esc(name)} <span class="num">${l.length}</span></h3><div class="mlist">${l.map(memberRow).join('')}</div>`).join('')}${archiveList('agent')}`, skRows(6, 64));
  return `${phPlace(D.projects ? `${ps.length} ${plural(ps.length, 'сотрудник', 'сотрудника', 'сотрудников')} · ${running().length} работают · ${asked().length} ${plural(asked().length, 'вопрос ждёт', 'вопроса ждут', 'вопросов ждут')} тебя` : 'Сотрудники', btn('Новый сотрудник', 'plus', 'data-member-new="agent"', true))}
  ${list}
  <details class="fold gap"><summary>Расписание команды</summary>${schedPanel()}</details>`;
}

/* ================= Память ================= */
export function renderMemory() {
  const m = D.memory, notes = (m?.notes || []).filter((n) => !n.replaced_by), types = m?.types || {};
  const list = notes.filter((n) => S.ui.mtype === 'all' || n.type === S.ui.mtype).sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  const counts = { all: notes.length }; notes.forEach((n) => { counts[n.type] = (counts[n.type] || 0) + 1; });
  const f = (id, name) => `<button class="fp" type="button" data-mtype="${esc(id)}" aria-pressed="${S.ui.mtype === id}">${esc(name)}<span class="num">${counts[id] || 0}</span></button>`;
  const rec = S.recall;
  const recall = rec ? `<section class="panel" style="margin-bottom:12px"><div class="p-h"><div><h2>Нашлось по «${esc(rec.q)}»</h2><div class="sub">Заметки, переписка, письма и сессии</div></div><div class="right"><button class="pill-sm" type="button" data-act="recall-clear">${I('x', 12)}Скрыть</button></div></div>${
    rec.busy ? skRows(3, 50) : rec.err ? errBox(['recall'], rec.err).replace('data-retry="recall"', 'data-act="recall-again"') : rec.items.length ? `<div class="scrollbox">${rec.items.map((r) => `<button class="lrow ci" type="button" data-recall="${esc(r.ref)}" style="border-radius:0"><span class="p-ic" style="width:30px;height:30px">${I(r.kind === 'memory' ? 'brain' : r.kind === 'mail' ? 'inbox' : r.kind === 'session' ? 'ai' : 'chat', 13)}</span><span class="grow"><b>${txt(r.title || r.chat)}</b><small>${esc(r.kindName || r.kind)}${r.who ? ` · ${esc(r.who)}` : ''} · ${when(r.at)}</small><small style="white-space:normal" class="clamp2">${txt(r.snip)}</small></span></button>`).join('')}</div>` : emptyBox('search', 'Ничего не нашлось', 'Попробуй другие слова')}</section>` : '';
  return `${ph('Память', m ? `${notes.length} ${plural(notes.length, 'заметка', 'заметки', 'заметок')} · ${Number(m.stats?.total) || 0} записей в поиске` : 'Что ИИ знает о тебе')}
  <form class="addbar" data-form="recall" role="search"><label class="vh" for="recallQ">Поиск по памяти и истории</label><input class="inp" id="recallQ" name="q" data-keep="recall-q" placeholder="Найти в памяти и переписке, например: цена курса" autocomplete="off" maxlength="200"><button class="btn pri" type="submit">${I('search', 15)}Найти</button></form>
  ${recall}
  <section class="tiles" data-n="4" style="--n:4">
    ${tile({ lab:'Заметки', ic:'brain', icr:true, val: kv(['memory'], () => num(notes.length)), cap: kc(['memory'], () => `ещё ${(m.notes || []).length - notes.length} в архиве`) })}
    ${tile({ lab:'Правила работы', ic:'check', icr:true, val: kv(['memory'], () => num(counts.feedback || 0)), cap: kc(['memory'], () => `${notes.filter((n) => n.always).length} всегда в голове`) })}
    ${tile({ lab:'Записей в поиске', ic:'layers', icr:true, val: kv(['memory'], () => num(m.stats?.total)), cap:'сессии, чаты, письма' })}
    ${tile({ lab:'Сообщений Telegram', ic:'send', icr:true, val: kv(['memory'], () => num(m.stats?.tgMessages)), cap: kc(['memory'], () => `из ${Number(m.stats?.tgChats) || 0} чатов`) })}
  </section>

  ${m?.pending?.length ? `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('brain',12)}</span><div><h2>На проверке</h2><div class="sub">Предложения не становятся правилами без подтверждения</div></div></div>${m.pending.map((n) => `<div class="lrow"><span class="grow"><b>${txt(n.title || n.name)}</b><small>${txt(n.body || n.description)}</small></span><button class="btn sm" type="button" data-memory-review="approve" data-id="${esc(n.file || n.name)}">Принять</button><button class="btn sm" type="button" data-memory-review="reject" data-id="${esc(n.file || n.name)}">Отклонить</button></div>`).join('')}</section>` : ''}
  ${m ? `<div class="filters" role="group" aria-label="Тип заметок">${f('all', 'Все')}${Object.entries(types).map(([k, v]) => f(k, clean(v))).join('')}</div>` : ''}
  <section class="panel">${need(['memory'], () => (list.length ? `<div class="scrollbox" style="max-height:none">${list.slice(0, S.ui.notes).map((n) => `<button class="lrow ci" type="button" data-note="${esc(n.name)}" style="border-radius:0"><span class="p-ic" style="width:30px;height:30px">${I(n.type === 'feedback' ? 'check' : n.type === 'people' ? 'users' : n.type === 'project' ? 'briefcase' : n.type === 'reference' ? 'link' : 'brain', 13)}</span><span class="grow"><b>${txt(n.title || n.name)}</b><small>${txt(n.description)}</small></span>${n.always ? '<span class="chip gl hm">всегда</span>' : ''}<small class="muted" style="white-space:nowrap">${n.updated ? dayWord(n.updated) : ''}</small></button>`).join('')}</div>${list.length > S.ui.notes ? `<button class="btn sm gap" type="button" data-act="more-notes">Показать ещё ${Math.min(30, list.length - S.ui.notes)}</button>` : ''}` : emptyBox('brain', 'Заметок нет', 'Помощник запоминает важное из разговоров')), skRows(6, 50))}</section>`;
}
