// Pult: конвейер Идеи → Контент → Реклама → Клиенты на Главной (Kai 7.12.2026: «на главной нарисуй
// пайплайн, чтобы наглядно следить»). Четыре этапа стрелками: сколько единиц на этапе, что застряло, кто из
// агентов что делает сейчас. Снизу стрелка обратно: заявки подсказывают новые идеи. Реклама, которая ждёт
// «да» Кая, отвечается тут же.
import { esc, money, plural, txt, when } from '../format.js';
import { I } from '../icons.js';
import { num, skRows, errBox } from '../parts.js';
import { S } from '../state.js';

const IC = { idea: 'bulb', content: 'doc', ads: 'megaphone', clients: 'users' };

// Число на этапе и строка под ним.
function figures(key, c, crm) {
  if (key === 'idea') return { n: c.idea.unused, unit: plural(c.idea.unused, 'идея в запасе', 'идеи в запасе', 'идей в запасе'), sub: `топ сегодня ${c.idea.topToday} · к съёмке ${c.idea.videos}` };
  if (key === 'content') {
    const n = c.content.draft + c.content.waiting + c.content.approved;
    return { n, unit: plural(n, 'пост в работе', 'поста в работе', 'постов в работе'), sub: `ждут тебя ${c.content.waiting} · вышло за 7 дней ${c.content.published7}`, wait: c.content.waiting };
  }
  if (key === 'ads') {
    const n = c.ads.waiting + c.ads.approved + c.ads.live;
    return { n, unit: plural(n, 'кампания', 'кампании', 'кампаний'), sub: `идут ${c.ads.live} · постов без рекламы ${c.ads.adable}`, wait: c.ads.waiting };
  }
  if (crm) return { n: crm.open, unit: plural(crm.open, 'заявка в работе', 'заявки в работе', 'заявок в работе'), sub: `новых за 7 дней ${crm.new7} · оплатили ${crm.won}` };
  return { n: c.leads7, unit: plural(c.leads7, 'заявка за 7 дней', 'заявки за 7 дней', 'заявок за 7 дней'), sub: 'CRM не подключена' };
}

// Кто на этапе и что делает: работает сейчас, последний ход или ждёт работы.
function who(s) {
  if (!s.agent) return `<div class="pp-who off">${I('alert', 12)}Нет агента на этапе</div>`;
  const name = `<b>${esc(s.agent.name)}</b>`;
  if (s.busy.length) return `<div class="pp-who on"><span class="pp-dot" aria-hidden="true"></span>${name} работает: ${txt(s.busy[0].what)}</div>`;
  if (s.agent.mac) return `<div class="pp-who off">${name} на Маке, конвейер его не будит</div>`;
  if (s.last) return `<div class="pp-who">${name} · ${when(s.last.at)}${s.last.result ? `: ${txt(s.last.result)}` : s.last.status === 'идёт' ? ': в работе' : ''}</div>`;
  return `<div class="pp-who">${name} ждёт работы</div>`;
}

function stageCard(s, d, i) {
  const f = figures(s.key, d.counts, d.crm);
  const stuck = s.stuck.map((x) => `<li>${txt(x)}</li>`).join('');
  const go = s.need && !s.busy.length && s.agent && !s.agent.mac
    ? `<button class="btn sm" type="button" data-act="pipe-run" data-stage="${esc(s.key)}">${I('refresh', 13)}Запустить</button>` : '';
  return `${i ? `<span class="pp-arr" aria-hidden="true">${I('chevR', 16)}</span>` : ''}
  <article class="pp-st${s.busy.length ? ' live' : ''}${s.stuck.length ? ' warn' : ''}" aria-label="Этап ${esc(s.name)}">
    <a class="pp-top" href="#${esc(s.nav)}" data-nav="${esc(s.nav)}"><span class="pp-ic">${I(IC[s.key], 13)}</span><span class="pp-nm">${i + 1}. ${esc(s.name)}</span>${f.wait ? `<span class="pp-badge" title="Ждёт твоего «да»">${f.wait}</span>` : ''}</a>
    <div class="pp-n">${num(f.n)}<span>${esc(f.unit)}</span></div>
    <div class="pp-sub">${esc(f.sub)}</div>
    ${who(s)}
    ${stuck ? `<ul class="pp-stuck">${stuck}</ul>` : ''}
    ${s.need ? `<div class="pp-need"><span>Есть работа: ${txt(s.need)}</span>${go}</div>` : ''}
  </article>`;
}

// Реклама ждёт «да» Кая: одобрить или отказать; одобренную отметить запущенной, идущую остановить.
const CAMP_BTN = { 'ждёт Кая': [['одобрена', 'Одобрить', 'check', true], ['отказ', 'Отказ', 'x']], 'одобрена': [['идёт', 'Запущена', 'send']], 'идёт': [['стоп', 'Стоп', 'stop']] };
function campaignsHtml(list) {
  const open = list.filter((c) => CAMP_BTN[c.status]);
  if (!open.length) return '';
  const row = (c) => `<li class="it${c.status === 'ждёт Кая' ? ' wait' : ''}"><div class="it-m"><div class="it-t">${txt(c.title)}</div>
    <div class="it-s">${esc(c.status)}${c.network ? ` · ${esc(c.network)}` : ''}${c.budget != null ? ` · бюджет ${money(c.budget, c.currency || 'USD')}` : ''}${c.spend != null ? ` · расход ${money(c.spend, c.currency || 'USD')}` : ''}${c.leads != null ? ` · заявок ${c.leads}` : ''}${c.audience ? ` · ${txt(c.audience)}` : ''}</div>
    ${c.text ? `<div class="it-b">${txt(c.text)}</div>` : ''}</div>
    <div class="it-a">${CAMP_BTN[c.status].map(([to, lab, ic, pri]) => `<button class="btn sm${pri ? ' pri' : ''}" type="button" data-act="pipe-camp" data-id="${esc(c.id)}" data-to="${esc(to)}">${I(ic, 13)}${lab}</button>`).join('')}</div></li>`;
  return `<div class="list-h">Реклама</div><ul class="list">${open.map(row).join('')}</ul>`;
}

export function pipelinePanel() {
  const d = S.data.pipeline;
  const head = (sub, acts = '') => `<div class="p-h"><span class="p-ic">${I('refresh', 12)}</span><div><h2>Конвейер</h2><div class="sub">${sub}</div></div>${acts}</div>`;
  if (!d) return `<section class="panel gap pp" aria-label="Конвейер">${head('Идеи → Контент → Реклама → Клиенты')}${S.err.pipeline ? errBox(['pipeline'], S.err.pipeline) : skRows(1, 150)}</section>`;
  const live = d.stages.filter((s) => s.busy.length).length;
  const sub = d.on ? `Агенты крутят по кругу с ${d.hours[0]}:00 до ${d.hours[1]}:00${live ? ` · сейчас ${live} ${plural(live, 'этап работает', 'этапа работают', 'этапов работают')}` : ''}` : 'На паузе: агенты не запускаются';
  const toggle = `<button class="btn sm" type="button" data-act="pipe-on" data-on="${d.on ? '0' : '1'}">${I(d.on ? 'stop' : 'refresh', 13)}${d.on ? 'Пауза' : 'Запустить'}</button>`;
  return `<section class="panel gap pp" aria-label="Конвейер">${head(sub, toggle)}
    <div class="pp-row">${d.stages.map((s, i) => stageCard(s, d, i)).join('')}</div>
    <div class="pp-back" aria-hidden="true"><span>${I('refresh', 12)}Что принесло заявки, подсказывает новые идеи</span></div>
    ${campaignsHtml(d.campaigns || [])}
  </section>`;
}
