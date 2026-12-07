// Pult: собрание руководителей отделов (Kai 7.12.2026). Кнопка на Главной открывает панель с повесткой и
// полем для своего пункта; идущее собрание видно одной строкой, итог свёрнут под лентой.
import { drClose } from '../drawers/items.js';
import { esc, txt, txtLines, when } from '../format.js';
import { I } from '../icons.js';
import { foldPanel, skRows } from '../parts.js';
import { S } from '../state.js';

// place: '' общее собрание (Главная), иначе отдел (crm, finance): его руководитель собирает своих.
const M = (place = '') => { const d = S.data.meet; return d && (place ? d.places?.[place] : d); };
const DAY = 86400000;
const PART = { queued:['wait', 'ждёт очереди'], running:['wait', 'готовит доклад'], done:['ok', 'доложил'], error:['bad', 'не ответил'], stopped:['bad', 'не ответил'], deferred:['bad', 'не успел'] };
const stage = (m, d) => (m.status === 'собираю' ? `${m.place ? 'Сотрудники' : 'Отделы'} готовят доклады: ${m.parts.filter((p) => p.state === 'done').length} из ${m.parts.length}` : `${esc(d.chair)} подводит итог`);
const titleOf = (m) => (m.place ? `собрание отдела №${m.id}` : `собрание №${m.id}`);
const lines = (s) => txtLines(s).replace(/\n/g, '<br>');

export const meetBtn = (place = '') => `<button class="btn sm" type="button" data-act="meet" data-place="${esc(place)}">${I('users', 14)}Собрание</button>`;

function result(m) {
  if (m.status === 'ошибка') return `<p class="it-s">Собрание не получилось: ${esc(m.error || 'нет итога')}</p>`;
  return `<div class="it-b">${lines(m.summary)}</div>
  ${m.asks.length ? `<div class="list-h">Ждёт тебя</div><ul class="list">${m.asks.map((a) => `<li class="it wait"><div class="it-m"><div class="it-b">${txt(a)}</div></div></li>`).join('')}</ul>` : ''}
  ${m.tasks.length ? `<div class="list-h">Задачи</div><ul class="list">${m.tasks.map((t) => `<li class="it"><div class="it-m"><div class="it-t">${txt(t.title)}</div><div class="it-s">${esc(t.owner)}${t.due ? ` · до ${esc(t.due)}` : ''}${t.mkt_id ? ' · в канбане маркетинга' : t.sent ? ' · отправлена агенту' : ''}</div></div></li>`).join('')}</ul>` : ''}`;
}

// Под лентой Главной: идущее собрание одной строкой, свежий итог (сутки) свёрнутой панелью.
export function meetPanel(place = '') {
  const d = M(place); if (!d) return '';
  if (d.current) return `<section class="panel gap meet-live" aria-live="polite"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Идёт ${titleOf(d.current)}</h2><div class="sub">${stage(d.current, d)}</div></div><button class="btn sm" type="button" data-act="meet" data-place="${esc(place)}">Открыть</button></div></section>`;
  const m = d.recent[0];
  if (!m || Date.now() - (m.finished_at || m.started_at) > DAY) return '';
  return `<div class="gap">${foldPanel(`<section class="panel"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Итог: ${titleOf(m)}</h2><div class="sub">${when(m.finished_at || m.started_at)}${m.tasks.length ? ` · задач ${m.tasks.length}` : ''}${m.asks.length ? ` · ждёт тебя ${m.asks.length}` : ''}</div></div></div>${result(m)}</section>`)}</div>`;
}

export function meetDrawer(place = '') {
  const d = M(place);
  const hero = `<div class="dr-hero"><div class="r1"><span class="chip">${I('users', 12)}Собрание</span>${drClose}</div>
    <h2 id="dr-t">${place ? `Собрание отдела «${esc(d?.title || '')}»` : 'Собрание руководителей'}</h2><p>${esc(d?.chair || S.data.meet?.nekit || 'Некит')} ${place ? 'позовёт сотрудников отдела' : 'позовёт руководителей отделов'}, проведёт собрание и пришлёт итог одной карточкой. Задачи сразу уйдут агентам.</p></div>`;
  if (!d) return `<aside class="drawer g-amber" role="dialog" aria-modal="true" aria-labelledby="dr-t">${hero}<div class="dr-body">${S.err.meet ? `<p class="it-s">${esc(S.err.meet)}</p>` : skRows(4, 40)}</div></aside>`;
  const c = d.current;
  const who = d.people.length ? `<ul class="list">${d.people.map((h) => `<li class="it"><div class="it-m"><div class="it-t">${esc(h.name)}</div><div class="it-s">${esc(h.dept)}</div></div></li>`).join('')}</ul>` : `<p class="it-s">${place ? 'Других сотрудников в отделе нет' : 'Руководителей отделов нет'}: ${esc(d.chair)} проведёт собрание по цифрам сам</p>`;
  const now = c ? `<section class="dr-s"><h3>Идёт собрание №${c.id}</h3><p class="it-s">${stage(c, d)}</p>
      <ul class="list">${c.parts.map((p) => { const [k, lab] = PART[p.state] || ['bad', 'не позвали']; return `<li class="it"><div class="it-m"><div class="it-t">${esc(p.name)}<span class="st ${k}">${lab}</span></div><div class="it-s">${esc(p.dept)}</div></div></li>`; }).join('')}
      <li class="it"><div class="it-m"><div class="it-t">${esc(d.chair)}<span class="st ${c.status === 'итог' ? 'wait' : 'free'}">${c.status === 'итог' ? 'подводит итог' : 'ждёт доклады'}</span></div><div class="it-s">ведёт собрание</div></div></li></ul></section>`
    : `<section class="dr-s"><h3>Повестка</h3><ol class="meet-ag">${d.agenda.map((a) => `<li>${esc(a)}</li>`).join('')}</ol></section>
      <section class="dr-s"><h3>Придут</h3>${who}</section>
      <section class="dr-s"><h3>Ведёт</h3><p class="it-b">${esc(d.chair)}</p></section>
      <section class="dr-s"><form class="form" data-form="meet" data-id="${esc(place)}"><label class="it-s" for="meetExtra">Свой пункт в повестку, если нужен</label><textarea class="inp" id="meetExtra" name="extra" data-keep="meet-extra-${esc(place)}" maxlength="500" placeholder="Например: почему мало заявок из Threads"></textarea><div><button class="btn pri" type="submit">${I('users', 15)}Собрать собрание</button></div></form></section>`;
  const past = d.recent.length ? `<section class="dr-s"><h3>Прошлые собрания</h3>${d.recent.map((m, i) => `<details class="meet-past"${i === 0 && !c ? ' open' : ''}><summary><b>№${m.id}</b> <span class="it-s">${when(m.finished_at || m.started_at)}${m.status === 'ошибка' ? ' · не получилось' : ''}</span></summary>${result(m)}</details>`).join('')}</section>` : '';
  return `<aside class="drawer g-amber" role="dialog" aria-modal="true" aria-labelledby="dr-t">${hero}<div class="dr-body">${now}${past}</div></aside>`;
}
