// Pult: Доходы и расходы.
import { movementKind } from '../context.js';
import { D, PAL } from '../data.js';
import { NB, barChart, cap1, curRows, dShort, dayWord, esc, hm, isoDay, merchantName, money, sumRub, toRub, toTs, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, foldPanel, kc, kv, need, phPlace, tile } from '../parts.js';
import { S } from '../state.js';
import { meetBtn, meetPanel } from './meeting.js';

/* ================= Финансы ================= */
export const monthKey = (ts) => isoDay(ts).slice(0, 7);
export const MONTHS_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
export function byMonth(items, n = 6) {
  const now = new Date(), keys = [...Array(n)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 15); return monthKey(d); });
  const inc = Object.fromEntries(keys.map((k) => [k, 0])), exp = { ...inc };
  for (const x of items || []) { if (movementKind(x) === 'other') continue; const k = monthKey(x.at); if (!(k in inc)) continue; const v = toRub(x.amount, x.currency) || 0; if (x.direction === 'in') inc[k] += v; else exp[k] += v; }
  return { keys, labels: keys.map((k) => MONTHS[Number(k.slice(5)) - 1]), inc: keys.map((k) => inc[k]), exp: keys.map((k) => exp[k]) };
}
export function catsRub(f) {
  const m = {};
  for (const c of f.categories || []) { const k = c.category || 'прочее'; m[k] = (m[k] || 0) + (toRub(c.total, c.currency) || 0); }
  const list = Object.entries(m).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((a, [, v]) => a + v, 0) || 1;
  return { list: list.map(([n, v], i) => ({ n, v, p: v / total * 100, c: PAL[i % PAL.length] })), total };
}
export const pct = (p) => (p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`);
export function renderFinance() {
  const f = D.finance;
  const rd = toTs(f?.rates?.date) ? `курс ЦБ на ${dShort(toTs(f.rates.date))}` : '';

  const month = (f?.items || []).filter((x) => monthKey(x.at) === monthKey(Date.now()));
  const totals = (kind) => { const groups = new Map(); for (const x of month.filter((x) => movementKind(x) === kind)) groups.set(x.currency, (groups.get(x.currency) || 0) + Number(x.amount || 0)); return groups.size ? [...groups].map(([c,n]) => money(n,c)).join(' + ') : 'Нет записей'; };
  const fresh = S.loadedAt?.finance ? `Загружено ${when(S.loadedAt.finance)}` : 'Время загрузки неизвестно';
  const tiles = [
    tile({ lab:'Выручка за месяц', ic:'wallet', icr:true, val: kv(['finance'], () => money(sumRub(f.clientsMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => `оплаты клиентов, всего пришло ${money(sumRub(f.incomeMonth), 'RUB', { approx:true })}`) }),
    tile({ lab:'Расходы за месяц', ic:'card', icr:true, val: kv(['finance'], () => totals('out')), cap:'в загруженных операциях, без обменов и переводов' }),
    tile({ lab:'Поступления за месяц', ic:'wallet', icr:true, val: kv(['finance'], () => totals('in')), cap:'в загруженных операциях, без обменов и переводов' }),
    tile({ lab:'Другие движения', ic:'coins', icr:true, val: kv(['finance'], () => totals('other')), cap:'переводы и обмены, загруженные за месяц' }),
  ].join('');
  const chart = need(['finance'], () => { const m = byMonth(f.items, 6); return barChart({ labels:m.labels, vals:m.inc, vals2:m.exp, money:true, now:5, label:'Доходы и расходы по месяцам' }); }, '<div class="sk" style="height:220px"></div>');
  const accs = need(['finance'], () => {
    const bal = f.balances || [];
    if (!bal.length) return emptyBox('bank', 'Остатков пока нет', 'Пришли боту скриншот баланса банка или биржи');
    const total = bal.reduce((a, b) => a + (toRub(b.amount, b.currency) || 0), 0);
    return `<div class="accs">${bal.map((b) => `<div class="acc"><div class="r1"><span class="p-ic">${I(/bybit|binance|usdt/i.test(b.account) ? 'coins' : /карт|card/i.test(b.account) ? 'card' : 'bank', 12)}</span><span class="clamp1">${txt(b.account)}</span></div><div class="big">${money(b.amount, b.currency)}</div><small>${b.currency !== 'RUB' ? `${money(toRub(b.amount, b.currency), 'RUB', { approx:true })} · ` : ''}обновлено ${when(b.at)}</small></div>`).join('')}
      <div class="acc" style="background:rgba(255,255,255,.12)"><div class="r1"><span class="p-ic">${I('wallet', 12)}</span>Всего</div><div class="big">${money(total, 'RUB', { approx:true })}</div><small>${rd || 'в рублях'}</small></div></div>`;
  });
  const cats = need(['finance'], () => {
    const { list, total } = catsRub(f);
    if (!list.length) return emptyBox('card', 'Трат пока нет', 'Траты из писем банков учитываются сами');
    return `<div class="sub muted" style="margin:-6px 0 10px;font-size:12px">Этот месяц, всего ${money(total, 'RUB', { approx:true })}</div>
      <div class="stack" aria-hidden="true">${list.map((x, i) => `<i style="width:${x.p}%;--c:${x.c};animation-delay:${i * 60}ms"></i>`).join('')}</div>
      <div class="rows">${list.map((x) => `<div class="hrow"><span class="lab"><i style="width:8px;height:8px;border-radius:3px;background:${x.c};flex:none"></i><span class="clamp1">${esc(x.n[0].toUpperCase() + x.n.slice(1))}</span></span><span class="val"><span class="num">${pct(x.p)}</span><small>${money(x.v, 'RUB', { short:true })}</small></span></div>`).join('')}</div>`;
  });
  const perCur = need(['finance'], () => {
    const curs = [...new Set([...curRows(f.today), ...curRows(f.week), ...curRows(f.month)])];
    if (!curs.length) return emptyBox('coins', 'Пока пусто', 'Трат в этом месяце нет');
    const g = (rows, c) => (rows || []).find((r) => r.currency === c)?.total || 0;
    return `<table class="tbl"><thead><tr><th>Валюта</th><th class="r">Сегодня</th><th class="r">7 дней</th><th class="r">Месяц</th></tr></thead><tbody>${curs.map((c) => `<tr><td><b>${esc(c)}</b></td><td class="r">${g(f.today, c) ? money(g(f.today, c), c) : '<span class="muted">0</span>'}</td><td class="r">${g(f.week, c) ? money(g(f.week, c), c) : '<span class="muted">0</span>'}</td><td class="r">${money(g(f.month, c), c)}</td></tr>`).join('')}</tbody></table>`;
  });
  const ops = need(['finance'], () => {
    const filtered = (f.items || []).filter((x) => !S.ui.finKind || S.ui.finKind === 'all' || movementKind(x) === S.ui.finKind);
    const its = filtered.slice(0, S.ui.ops);
    if (!its.length) return emptyBox('card', 'Операций нет', 'Они появятся из писем банков и чеков');
    let lastDay = '';
    const rows = its.map((x) => {
      const k = isoDay(x.at), head = k !== lastDay ? `<div class="dayh">${dayWord(x.at)[0].toUpperCase()}${dayWord(x.at).slice(1)}</div>` : '';
      lastDay = k;
      return `${head}<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I(x.direction === 'in' ? 'up' : 'card', 13)}</span><span class="grow"><b>${txt(merchantName(x.merchant || x.note || 'Операция'))}</b><small>${esc(cap1(x.category || 'без категории'))} · ${hm(x.at)}</small></span><span class="m ${x.direction === 'in' ? 'up' : ''}">${x.direction === 'in' ? '+' : '−'}${NB}${money(x.amount, x.currency)}</span></div>`;
    }).join('');
    return `<div class="scrollbox">${rows}</div>${filtered.length > S.ui.ops ? `<button class="btn sm gap" type="button" data-act="more-ops">Показать ещё</button>` : ''}`;
  });
  return `${phPlace(`${MONTHS_FULL[new Date().getMonth()]} ${new Date().getFullYear()}${rd ? ` · ${rd}` : ''}`, meetBtn('finance'))}${meetPanel('finance')}
  <section class="tiles finance-totals" data-n="4" style="--n:4">${tiles}</section>
  <div class="fin-b">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('bank', 12)}</span><div><h2>Счета и кошельки</h2><div class="sub">Последние остатки</div></div></div>${accs}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('layers', 12)}</span><div><h2>Списания по категориям</h2></div></div>${cats}</section>
  </div>
  <section class="panel gap"><div class="p-h"><span class="p-ic">${I('history', 12)}</span><div><h2>Последние операции</h2><div class="sub">${esc(fresh)} · до 300 записей; полнота учёта не подтверждена</div></div></div><div class="filters" role="group" aria-label="Вид движения">${[['all','Все'], ['in','Поступления'], ['out','Расходы'], ['other','Другие движения']].map(([k,t]) => `<button class="fp" type="button" data-fin-kind="${k}" aria-pressed="${(S.ui.finKind || 'all') === k}">${t}</button>`).join('')}</div>${ops}</section>
  <div class="crm-more">${foldPanel(`<section class="panel"><div class="p-h"><span class="p-ic">${I('chart', 12)}</span><div><h2>Поступления и расходы выборки</h2><div class="sub">По месяцам, в рублях по курсу</div></div><div class="right legend"><span style="--c:#9a89ff"><i></i>Доходы</span><span style="--c:rgba(255,255,255,.5)"><i></i>Расходы</span></div></div>${chart}</section>`)}${foldPanel(`<section class="panel"><div class="p-h"><span class="p-ic">${I('coins', 12)}</span><div><h2>По валютам</h2><div class="sub">Траты сегодня, за 7 дней и за месяц</div></div></div>${perCur}</section>`)}</div>`;
}
