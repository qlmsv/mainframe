// Pult: Главная.
import { D, openDeals, optionalAvailable, worklog } from '../data.js';
import { clean, esc, money, perDay, plural, scrub, sumRub } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, kc, kv, num, tile } from '../parts.js';
import { S } from '../state.js';
import { buildToday, renderToday } from '../today.js';
import { CHANNEL_NAMES, INB_ST, isPromo } from './inbox.js';
import { meetBtn, meetPanel } from './meeting.js';

/* ================= Главная: карта команды ================= */

/* ================= Обзор ================= */
export function homeToday() {
  return buildToday({
    data:S.data, err:S.err, now:Date.now(), timeZone:D.state?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
    agendaEnabled:optionalAvailable('agenda'), dealsEnabled:optionalAvailable('crm'),
    focus:S.ui.attention, more:S.ui.attentionMore,
    hiddenInbox:(id) => S.gone.has(`i${id}`), hiddenApproval:(id) => S.gone.has(`a${id}`),
    isPromo, inboxDetail:(i) => (INB_ST[i.status] || [])[1] || 'Новое сообщение', channelNames:CHANNEL_NAMES,
  });
}
export function renderHome() {
  const f = D.finance, today = homeToday();
  const { feedHtml, calendarHtml } = renderToday(today, {
    icon:I, esc, text:(s, limit) => esc(scrub(clean(s).slice(0, limit))), emptyBox, headActs: meetBtn(),
  });
  // Минимализм (Kai 7.12.2026): лента «Сегодня», под ней три цифры со ссылками и календарь. Решения
  // отвечаются из ленты, работа ИИ подробно в Команде: отдельной карточки решения и графика больше нет.
  const ai = () => { const wv = perDay(worklog(), 14, (w) => w.at); return { total: wv.vals.reduce((a, b) => a + b, 0), today: wv.vals[wv.vals.length - 1], vals: wv.vals }; };
  const tiles = [
    tile({ lab:'Деньги за месяц', nav:'finance', ic:'wallet', icr:true, val: kv(['finance'], () => money(sumRub(f.incomeMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => `ушло ${money(sumRub(f.month), 'RUB', { approx:true })}`) }),
    optionalAvailable('crm') && tile({ lab:'Сделки в работе', nav:'crm', ic:'deals', icr:true, val: kv(['crm'], () => num(openDeals().length)), cap: kc(['crm'], () => { const late = today.overdueDeals; return late ? `<span class="down">${late} ${plural(late, 'шаг просрочен', 'шага просрочены', 'шагов просрочено')}</span>` : 'просроченных шагов нет'; }) }),
    tile({ lab:'Сделано ИИ за 14 дней', nav:'team', ic:'ai', icr:true, val: kv(['worklog'], () => num(ai().total)), cap: kc(['worklog'], () => `сегодня ${ai().today}`), spark: S.data.worklog ? ai().vals : null }),
  ].filter(Boolean);
  return `${feedHtml}
  ${meetPanel()}
  <section class="tiles gap" style="--n:${tiles.length}" aria-label="Главные цифры">${tiles.join('')}</section>
  ${calendarHtml ? `<div class="home-c solo">${calendarHtml}</div>` : ''}`;
}
