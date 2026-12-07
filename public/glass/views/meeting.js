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
const stage = (m) => (m.speaking ? `${m.speaking.kind === 'close' ? `${esc(m.speaking.name)} подводит итог` : `Пишет ${esc(m.speaking.name)}`}` : 'Слово переходит дальше');
const typing = '<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span>';
// Чат собрания: Кай справа, участники слева с именем, служебные строки мелко посередине.
const chatHtml = (m) => m.msgs.map((x) => (x.author === 'Кай' ? `<div class="bub me">${txtLines(x.text)}</div>`
  : x.project_id == null ? `<div class="sep-l">${txt(x.text)}</div>`
  : `<div class="bub ai"><b class="bub-who">${esc(x.author)}</b>${txtLines(x.text)}</div>`)).join('');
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
  if (d.current) return `<section class="panel gap meet-live" aria-live="polite"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Идёт ${titleOf(d.current)}</h2><div class="sub">${stage(d.current)}</div></div><button class="btn sm" type="button" data-act="meet" data-place="${esc(place)}">Открыть</button></div></section>`;
  const m = d.recent[0];
  if (!m || Date.now() - (m.finished_at || m.started_at) > DAY) return '';
  return `<div class="gap">${foldPanel(`<section class="panel"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Итог: ${titleOf(m)}</h2><div class="sub">${when(m.finished_at || m.started_at)}${m.tasks.length ? ` · задач ${m.tasks.length}` : ''}${m.asks.length ? ` · ждёт тебя ${m.asks.length}` : ''}</div></div></div>${result(m)}</section>`)}</div>`;
}

// Идущее собрание: чат, в который можно написать, и «Подвести итог».
function liveDrawer(d, c) {
  return `<aside class="drawer ms ms-chat g-amber" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="ms-top"><span class="ava g-amber" style="--s:38px" aria-hidden="true">${I('users')}</span>
      <div class="ms-who"><h2 id="dr-t">${c.place ? `Собрание отдела «${esc(d.title)}»` : 'Собрание'} №${c.id}</h2><small><span class="ms-live">${stage(c)}${c.speaking ? typing : ''}</span></small></div>
      <button class="btn sm" type="button" data-act="meet-close" data-id="${esc(c.id)}"${c.speaking?.kind === 'close' ? ' disabled' : ''}>Подвести итог</button>
      <button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
    <div class="dr-body chat" id="chatBody"><div class="sep-l">Ведёт ${esc(c.chair || d.chair)}${d.people.length ? ` · участвуют ${esc(d.people.map((p) => p.name).join(', '))}` : ''}</div>${chatHtml(c)}${c.speaking ? `<div class="bub ai muted"><b class="bub-who">${esc(c.speaking.name)}</b>пишет${typing}</div>` : ''}</div>
    <form class="dr-send" data-form="meet-say" data-id="${esc(c.id)}"><label class="vh" for="meetSay">Написать в собрание</label><textarea class="inp" enterkeyhint="send" id="meetSay" name="text" data-keep="meet-say-${esc(c.id)}" required maxlength="2000" rows="1" placeholder="Написать в собрание"></textarea><button class="btn pri" type="submit" aria-label="Отправить">${I('send', 17)}</button></form>
  </aside>`;
}

export function meetDrawer(place = '') {
  const d = M(place);
  if (d?.current) return liveDrawer(d, d.current);
  const hero = `<div class="dr-hero"><div class="r1"><span class="chip">${I('users', 12)}Собрание</span>${drClose}</div>
    <h2 id="dr-t">${place ? `Собрание отдела «${esc(d?.title || '')}»` : 'Собрание руководителей'}</h2><p>Общий чат: ${esc(d?.chair || S.data.meet?.nekit || 'Некит')} ведёт, ${place ? 'сотрудники отдела' : 'руководители отделов'} говорят по очереди и отвечают друг другу. Ты можешь написать в любой момент. Итог придёт карточкой, задачи сразу уйдут агентам.</p></div>`;
  if (!d) return `<aside class="drawer g-amber" role="dialog" aria-modal="true" aria-labelledby="dr-t">${hero}<div class="dr-body">${S.err.meet ? `<p class="it-s">${esc(S.err.meet)}</p>` : skRows(4, 40)}</div></aside>`;
  const who = d.people.length ? `<ul class="list">${d.people.map((h) => `<li class="it"><div class="it-m"><div class="it-t">${esc(h.name)}</div><div class="it-s">${esc(h.dept)}</div></div></li>`).join('')}</ul>` : `<p class="it-s">${place ? 'Других сотрудников в отделе нет' : 'Руководителей отделов нет'}: ${esc(d.chair)} проведёт собрание по цифрам сам</p>`;
  const start = `<section class="dr-s"><h3>Повестка</h3><ol class="meet-ag">${d.agenda.map((a) => `<li>${esc(a)}</li>`).join('')}</ol></section>
      <section class="dr-s"><h3>Ведёт</h3><p class="it-b">${esc(d.chair)}</p></section>
      <section class="dr-s"><h3>Участвуют</h3>${who}</section>
      <section class="dr-s"><form class="form" data-form="meet" data-id="${esc(place)}"><label class="it-s" for="meetExtra">Свой пункт в повестку, если нужен</label><textarea class="inp" id="meetExtra" name="extra" data-keep="meet-extra-${esc(place)}" maxlength="500" placeholder="Например: почему мало заявок"></textarea><div><button class="btn pri" type="submit">${I('users', 15)}Собрать собрание</button></div></form></section>`;
  const past = d.recent.length ? `<section class="dr-s"><h3>Прошлые собрания</h3>${d.recent.map((m, i) => `<details class="meet-past"${i === 0 ? ' open' : ''}><summary><b>№${m.id}</b> <span class="it-s">${when(m.finished_at || m.started_at)}${m.status === 'ошибка' ? ' · не получилось' : ''}</span></summary>${result(m)}${m.msgs?.length ? `<details class="meet-chat"><summary class="it-s">Чат собрания · ${m.msgs.length}</summary><div class="chat">${chatHtml(m)}</div></details>` : ''}</details>`).join('')}</section>` : '';
  return `<aside class="drawer g-amber" role="dialog" aria-modal="true" aria-labelledby="dr-t">${hero}<div class="dr-body">${start}${past}</div></aside>`;
}
