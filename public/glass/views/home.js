// Pult: Главная.
import { D, HC, asked, empG, empName, hashG, openDeals, optionalAvailable, projById, projByName, projIndex, stageOf, worklog } from '../data.js';
import { loadAskPhotos } from '../drawers/project.js';
import { clean, dShort, dayWord, esc, money, nextUid, perDay, plural, pts, scrub, smooth, sumRub, toTs, txt, when } from '../format.js';
import { I } from '../icons.js';
import { btn, emptyBox, errBox, kc, kv, need, num, skLine, skRows, tile } from '../parts.js';
import { S } from '../state.js';
import { buildToday, renderToday } from '../today.js';
import { todayList } from './deals.js';
import { CHANNEL_NAMES, INB_ST, isPromo } from './inbox.js';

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
    icon:I, esc, text:(s, limit) => esc(scrub(clean(s).slice(0, limit))), emptyBox,
  });
  // Главная keeps one of each (audit 4.12.2026): money and deals are one tile each with a link,
  // the team and the spending chart live in their own sections.
  const tiles = [
    tile({ lab:'Деньги за месяц', nav:'finance', ic:'wallet', c:'#86e0a8', val: kv(['finance'], () => money(sumRub(f.incomeMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => `ушло ${money(sumRub(f.month), 'RUB', { approx:true })}`) }),
    optionalAvailable('crm') && tile({ lab:'Сделки в работе', nav:'crm', ic:'deals', c:'#f6b955', val: kv(['crm'], () => num(openDeals().length)), cap: kc(['crm'], () => { const late = today.overdueDeals; return late ? `<span class="down">${late} ${plural(late, 'шаг просрочен', 'шага просрочены', 'шагов просрочено')}</span>` : 'просроченных шагов нет'; }) }),
  ].filter(Boolean).join('');
  return `${feedHtml}
  <div class="home-a">${heroHtml()}${aiPanel()}</div>
  <section class="tiles hrow-m gap" data-n="${optionalAvailable('crm') ? 2 : 1}" style="--n:${optionalAvailable('crm') ? 2 : 1}" aria-label="Главные цифры">${tiles}</section>
  ${calendarHtml ? `<div class="home-c solo">${calendarHtml}</div>` : ''}`;
}
export function workRow(w) {
  const k = /ждёт/i.test(w.status) ? 'clock' : /провер/i.test(w.status) ? 'eye' : 'check';
  const p = projByName(w.project);
  return `<button class="ci" type="button" ${p ? `data-proj="${esc(p.id)}"` : 'data-nav="team"'}><span class="ava g-${hashG(w.project)}" aria-hidden="true">${I(k, 16)}</span><span><b class="t">${txt(w.title)}</b><small>${p ? esc(empName(p)) : txt(w.project) || 'ИИ'} · ${txt(w.status)} · ${when(w.at)}</small></span>${I('chevR', 15)}</button>`;
}

// A decision with a picture (a post screenshot) shows it in the hero instead of the chart.
export function askPic(a) {
  loadAskPhotos(a);
  const u = S.photos[a.id]?.urls?.[0];
  return `<div class="h-r h-pic">${u ? `<button class="h-img" type="button" data-askopen="${esc(a.id)}" aria-label="Открыть картинку и подробности"><img src="${u}" alt=""></button>` : S.photos[a.id]?.err ? '<div class="h-empty">Картинка не загрузилась</div>' : '<div class="sk" style="flex:1;border-radius:16px"></div>'}</div>`;
}
// Work of the AI for 14 days: the line that used to fill the decision card, now its own panel.
export function aiPanel() {
  const body = need(['worklog'], () => {
    const wv = perDay(worklog(), 14, (w) => w.at), total = wv.vals.reduce((a, b) => a + b, 0);
    const p = pts(wv.vals, 400, 150, 14, 8, 0, Math.max(1, ...wv.vals)), line = smooth(p), last = p[p.length - 1], gid = `ag${nextUid()}`;
    const labels = wv.keys.filter((_, i) => i % 4 === 1).map((k, i, a) => (i === a.length - 1 ? 'Сегодня' : dShort(Date.parse(`${k}T12:00`))));
    const today = wv.vals[wv.vals.length - 1];
    return `<div class="cp-num"><b class="num">${total}</b><span>за 14 дней · сегодня <b class="num">${today}</b></span></div>
      <div class="h-chart"><svg class="draw" viewBox="0 0 400 150" preserveAspectRatio="none" role="img" aria-label="Работа ИИ по дням: всего ${total} за 14 дней, сегодня ${today}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b3a6ff" stop-opacity=".35"/><stop offset="1" stop-color="#b3a6ff" stop-opacity="0"/></linearGradient></defs><path d="${line} L400,150 L0,150Z" fill="url(#${gid})"/><path d="${line}" fill="none" stroke="#c9beff" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg><span class="h-dot" style="left:${last[0] / 4}%;top:${last[1] / 1.5}%"></span><div class="h-hit">${wv.keys.map((k, i) => `<i data-tip="${esc(`${dShort(Date.parse(`${k}T12:00`))}: ${wv.vals[i]} ${plural(wv.vals[i], 'дело', 'дела', 'дел')}`)}"></i>`).join('')}</div></div>
      <div class="h-x">${labels.map((x, i) => `<span class="${i === labels.length - 1 ? 'now' : ''}">${x}</span>`).join('')}</div>`;
  }, '<div class="sk" style="height:170px;border-radius:14px"></div>');
  const last = need(['worklog'], () => { const w = worklog().slice(0, 3); return w.length ? `<div class="ai-last">${w.map(workRow).join('')}</div>` : ''; }, skRows(2, 44));
  return `<section class="panel chart-p" aria-labelledby="aip-h"><div class="p-h"><span class="p-ic">${I('ai', 12)}</span><h2 id="aip-h">Сделано ИИ</h2><div class="right"><button class="pill-sm" type="button" data-nav="team">Команда ${I('chevR', 12)}</button></div></div>${body}${last}</section>`;
}
// Hero: the first open decision; without decisions, the top deal or the latest work.
export function homeWaits() {
  const out = [];
  if (D.crm) { const L = todayList(); if (L.length) out.push({ ic:'send', t:'Кому написать сегодня', s: clean(L[0].c.name) + (L.length > 1 ? ` и ещё ${L.length - 1}` : ''), n: L.length, nav:'crm', go:'Кому написать', big:`${L.length} ${plural(L.length, 'человек ждёт', 'человека ждут', 'человек ждут')} твоего ответа` }); }
  return out;
}
export function heroHtml() {
  const keys = ['home', 'worklog', 'crm'];
  const miss = keys.filter((k) => S.data[k] === undefined);
  const shell = (cls, hc, inner) => `<section class="hero ${cls}" id="hero" style="--hc:${hc}" aria-label="Главное сейчас">${inner}</section>`;
  if (miss.some((k) => S.err[k])) return shell('', '#6c5a4c', `<div class="h-l" style="grid-column:1/-1">${errBox(miss, S.err[miss.find((k) => S.err[k])])}</div>`);
  if (miss.length) return shell('', '#5a4a3e', `<div class="h-l">${skLine('40%', 22)}${skLine('90%', 34)}${skLine('70%', 34)}${skLine('50%', 38)}</div><div class="h-r"><div class="sk" style="flex:1;border-radius:16px"></div></div>`);
  const as = asked();
  const right = '';
  const nav = as.length > 1 ? `<div class="h-nav"><span class="h-dots" aria-hidden="true">${as.map((_, i) => `<i class="${i === S.ui.hero ? 'on' : ''}"></i>`).join('')}</span><span class="num h-cnt">${S.ui.hero + 1} / ${as.length}</span><button class="ibtn sm" type="button" data-hero="-1" aria-label="Предыдущий вопрос">${I('arrowL', 15)}</button><button class="ibtn sm" type="button" data-hero="1" aria-label="Следующий вопрос">${I('arrowR', 15)}</button></div>` : '';
  if (as.length) {
    S.ui.hero = Math.min(S.ui.hero, as.length - 1);
    const a = as[S.ui.hero];
    const p0 = projById(a.project_id);
    const g = p0 ? empG(p0, projIndex(p0)) : 'amber';
    const title = clean(a.title), q = clean(a.question);
    const showQ = q && !title.startsWith(q.slice(0, 60)) && !q.startsWith(title.slice(0, 60));
    return shell(`h-dec ${a.photos ? 'with-pic' : ''}`, HC[g], `<div class="h-top"><span class="chip">${I('help', 12)}Ждёт твоего решения</span>${nav}</div>
      <div class="h-l">
        <div class="h-chips"><span class="chip gl">${p0 ? esc(empName(p0)) : txt(a.project)}</span><span class="chip gl">${when(a.at)}</span></div>
        <h2 class="h-t"><button class="h-tb" type="button" data-askopen="${esc(a.id)}">${esc(scrub(showQ ? title : q || title))}</button></h2>
        ${showQ ? `<p class="h-q">${esc(scrub(q))}</p>` : ''}
        <div class="h-acts wrap">${(a.choices || []).map((c, i) => `<button class="btn ${i === 0 ? 'pri' : ''}" type="button" data-choice="${i}" data-ask="${esc(a.id)}">${txt(c)}</button>`).join('')}<button class="btn" type="button" data-askopen="${esc(a.id)}">${I('doc', 15)}Подробнее</button></div>
      </div>${a.photos ? askPic(a) : ''}`);
  }
  const waits = homeWaits();
  if (waits.length) {
    const [w0] = waits;
    return shell('h-wait', HC.amber, `<div class="h-top"><span class="chip">${I('bell', 12)}Ждёт тебя</span></div>
      <div class="h-l">
        <h2 class="h-t">${esc(w0.big)}</h2>
        <div class="hw-list">${waits.map((w) => `<button class="hw-r" type="button" data-nav="${w.nav}"><span class="hw-ic">${I(w.ic, 15)}</span><span class="hw-t"><b>${esc(w.t)}</b><small>${esc(w.s)}</small></span><span class="num hw-n">${w.n}</span>${I('chevR', 14)}</button>`).join('')}</div>
        <div class="h-acts"><button class="btn pri" type="button" data-nav="${w0.nav}">${I('arrowR', 15)}${esc(w0.go)}</button></div>
      </div>`);
  }
  const top = openDeals().sort((x, y) => (toTs(x.next_at) ?? 9e15) - (toTs(y.next_at) ?? 9e15))[0];
  if (top) {
    return shell('', HC.crimson, `<div class="h-top"><span class="chip">${I('flame', 12)}Главная сделка</span></div>
      <div class="h-l">
        <div class="h-chips"><span class="chip gl">${esc(stageOf(top.stage).name)}</span>${top.source ? `<span class="chip gl">${txt(top.source)}</span>` : ''}</div>
        <h2 class="h-t">${txt(top.name)}${top.company ? `:<br>${txt(top.company)}` : ''}</h2>
        ${top.next_step ? `<p class="h-d">${txt(top.next_step)}</p>` : ''}
        <div class="h-sum"><span>Сумма <b>${money(Number(top.amount) || 0, top.currency || 'RUB')}</b></span>${top.next_at ? `<span class="dot"></span><span>${dayWord(top.next_at)}</span>` : ''}</div>
        <div class="h-acts"><button class="btn pri" type="button" data-deal="${esc(top.id)}">${I('arrowR', 15)}Открыть сделку</button></div>
      </div>${right}`);
  }
  const w = worklog()[0];
  if (w) {
    const p0 = projByName(w.project);
    return shell('', HC.teal, `<div class="h-top"><span class="chip">${I('history', 12)}Последнее от ИИ</span></div>
      <div class="h-l">
        <div class="h-chips"><span class="chip gl">${p0 ? esc(empName(p0)) : txt(w.project) || 'ИИ'}</span><span class="chip gl">${txt(w.status)}</span></div>
        <h2 class="h-t">${txt(w.title)}</h2>
        ${w.location ? `<p class="h-d clamp2">${txt(w.location)}</p>` : ''}
        <div class="h-acts">${p0 ? `<button class="btn pri" type="button" data-proj="${esc(p0.id)}">${I('arrowR', 15)}Открыть</button>` : btn('Команда ИИ', 'ai', 'data-nav="team"', true)}</div>
      </div>${right}`);
  }
  return shell('', '#5a4a3e', `<div class="h-l" style="grid-column:1/-1">${emptyBox('check', 'Всё спокойно', 'Решений не ждут, сделок и свежей работы нет')}</div>`);
}
