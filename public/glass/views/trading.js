// Pult: Трейдинг.
import { D, optionalAvailable } from '../data.js';
import { clean, esc, money, plural, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, kc, kv, need, phPlace, skRows, stChip, tile } from '../parts.js';

/* ================= Финансы: Трейдинг ================= */
// Every dollar amount goes through money(); percentages and counts stay visible.
export const DIR = { up:['ok', 'рост'], down:['bad', 'падение'], flat:['free', 'на месте'] };
export const pctS = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0).replace('.', ',')}%`;
export function renderTrading() {
  if (!optionalAvailable('trading')) return phPlace('Трейдинг') + emptyBox('chart', 'Трейдинг не подключён', 'Этот раздел появится после подключения модуля.');
  const t = D.trading;
  const usd = (v) => money(v, 'USD');
  const sName = (k) => clean(t?.strategyNames?.[k]) || clean(k) || 'стратегия';
  const tot = t?.totals || {}, n = Number(tot.n) || 0, wins = Number(tot.wins) || 0;
  const acc = (t?.accuracy || []).reduce((a, x) => ({ n: a.n + (Number(x.n) || 0), hit: a.hit + (Number(x.hit) || 0) }), { n:0, hit:0 });
  const tiles = [
    tile({ lab:'Баланс', ic:'wallet', icr:true, dark:true, val: kv(['trading'], () => (t.balance ? usd(t.balance.total) : '<span class="muted">нет</span>')), cap: kc(['trading'], () => `${t.settings?.mode === 'demo' ? 'демо-счёт' : 'реальный счёт'}${(t.balance?.coins || []).length ? `, ${t.balance.coins.length} ${plural(t.balance.coins.length, 'монета', 'монеты', 'монет')}` : ''}`), spark: (t?.balanceHistory || []).length > 2 ? t.balanceHistory.map((x) => x[1]) : null, c:'#9a8bff' }),
    tile({ lab:'Итог сделок', ic:'chart', icr:true, val: kv(['trading'], () => usd(tot.pnl || 0)), cap: kc(['trading'], () => `${n} ${plural(n, 'позиция закрыта', 'позиции закрыто', 'позиций закрыто')}`) }),
    tile({ lab:'В плюс', ic:'target', icr:true, val: kv(['trading'], () => `<span class="num">${n ? Math.round(wins / n * 100) : 0}%</span>`), cap: kc(['trading'], () => `${wins} из ${n}`) }),
    tile({ lab:'Точность прогнозов', ic:'up', icr:true, val: kv(['trading'], () => `<span class="num">${acc.n ? Math.round(acc.hit / acc.n * 100) : 0}%</span>`), cap: kc(['trading'], () => `${acc.hit} из ${acc.n} сбылись`) }),
  ].join('');
  const body = need(['trading'], () => {
    if (!t.hasKeys && !n) return emptyBox('chart', 'Бот не подключён', 'Ключи Bybit не заданы');
    const price = (sym) => (t.market || []).find((m) => m.symbol === sym)?.price;
    const open = (t.open || []).map((o) => { const pr = price(o.symbol), ch = pr && o.entry ? (pr / o.entry - 1) * 100 : null;
      return `<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I('chart', 13)}</span><span class="grow"><b>${esc(o.symbol)}</b><small>${esc(sName(o.strategy))} · открыта ${when(o.opened_at)}</small></span>${ch == null ? '' : `<span class="num ${ch >= 0 ? 'up' : 'down'}">${pctS(ch)}</span>`}<span class="m">${usd(o.cost || 0)}</span></div>`; }).join('');
    const closed = (t.closed || []).slice(0, 20).map((o) => { const ch = o.entry && o.exit ? (o.exit / o.entry - 1) * 100 : null;
      return `<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I(Number(o.pnl) >= 0 ? 'up' : 'down', 13)}</span><span class="grow"><b>${esc(o.symbol)}</b><small>${esc(sName(o.strategy))} · ${txt(o.reason) || 'закрыта'} · ${when(o.closed_at)}</small></span>${ch == null ? '' : `<span class="num ${ch >= 0 ? 'up' : 'down'}">${pctS(ch)}</span>`}<span class="m ${Number(o.pnl) >= 0 ? 'up' : 'down'}">${usd(o.pnl || 0)}</span></div>`; }).join('');
    const byS = Object.fromEntries((t.byStrategy || []).map((x) => [x.strategy, x]));
    const bt = (k) => { const rs = (t.backtest?.rows || []).map((r) => r.strat?.[k]?.year).filter(Boolean); return rs.length ? rs.reduce((a, r) => a + (Number(r.retPct) || 0), 0) / rs.length : null; };
    const strats = [...new Set([...(t.settings?.strategies || []), ...Object.keys(byS)])].map((k) => { const x = byS[k], b = bt(k);
      return `<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I('target', 13)}</span><span class="grow"><b>${esc(sName(k))}</b><small>${x ? `${Number(x.n) || 0} ${plural(Number(x.n) || 0, 'позиция', 'позиции', 'позиций')}, в плюс ${x.n ? Math.round((Number(x.wins) || 0) / x.n * 100) : 0}%` : 'сделок пока нет'}${b == null ? '' : ` · проверка на истории за год ${pctS(b)}`}</small></span>${x ? `<span class="m ${Number(x.pnl) >= 0 ? 'up' : 'down'}">${usd(x.pnl || 0)}</span>` : stChip((t.settings?.strategies || []).includes(k) ? 'ok' : 'free', (t.settings?.strategies || []).includes(k) ? 'включена' : 'выключена')}</div>`; }).join('');
    const last = {}; for (const f of t.forecasts || []) if (!last[f.symbol] || f.made_at > last[f.symbol].made_at) last[f.symbol] = f;
    const accOf = (sym) => (t.accuracy || []).find((a) => a.symbol === sym);
    const fc = Object.values(last).sort((a, b) => a.symbol.localeCompare(b.symbol)).map((f) => { const [k, lab] = DIR[f.direction] || ['free', clean(f.direction)]; const a = accOf(f.symbol);
      return `<tr><td><b>${esc(f.symbol)}</b><small>до ${when(f.due_at)}</small></td><td>${stChip(k, lab)}</td><td class="r num">${Math.round((Number(f.prob_up) || 0) * 100)}%</td><td class="r num hm">${a?.n ? `${Math.round(a.hit / a.n * 100)}%` : 'нет'}</td></tr>`; }).join('');
    const st = t.settings || {};
    return `<p class="muted trade-set">${st.mode === 'demo' ? 'Демо-счёт' : 'Реальный счёт'} · монеты: ${esc((st.symbols || []).map((x) => x.replace(/USDT$/, '')).join(', ')) || 'не заданы'} · на позицию ${usd(st.perTrade || 0)} · одновременно до ${Number(st.maxOpen) || 0} · стоп на день ${usd(st.dailyLoss || 0)}${t.nextCheck ? ` · следующая проверка ${when(t.nextCheck)}` : ''}</p>
    <div class="fin-b">
      <section class="panel"><div class="p-h"><span class="p-ic">${I('chart', 12)}</span><div><h2>Открытые позиции</h2><div class="sub">Что держим сейчас</div></div><div class="right"><span class="cnt num">${(t.open || []).length}</span></div></div>${open || emptyBox('check', 'Открытых позиций нет', t.nextCheck ? `Следующая проверка ${when(t.nextCheck)}` : 'Бот ждёт сигнала')}</section>
      <section class="panel"><div class="p-h"><span class="p-ic">${I('target', 12)}</span><div><h2>Стратегии</h2><div class="sub">Итоги и проверка на истории</div></div></div>${strats || emptyBox('target', 'Стратегий нет', 'Их задаёт Трейдер')}</section>
    </div>
    <div class="fin-b gap">
      <section class="panel"><div class="p-h"><span class="p-ic">${I('history', 12)}</span><div><h2>Закрытые позиции</h2><div class="sub">Последние 20, изменение цены в процентах</div></div></div>${closed ? `<div class="scrollbox">${closed}</div>` : emptyBox('history', 'Сделок пока нет', 'Они появятся после первой продажи')}</section>
      <section class="panel"><div class="p-h"><span class="p-ic">${I('up', 12)}</span><div><h2>Прогнозы</h2><div class="sub">Куда пойдёт цена и как часто прогноз сбывается</div></div></div>${fc ? `<table class="tbl static"><thead><tr><th>Монета</th><th>Прогноз</th><th class="r">За рост</th><th class="r hm">Сбылось</th></tr></thead><tbody>${fc}</tbody></table>` : emptyBox('up', 'Прогнозов нет', 'Они строятся на каждой новой свече')}</section>
    </div>`;
  }, skRows(4, 70));
  return `${phPlace(t ? `${t.settings?.mode === 'demo' ? '<span class="chip demo">Демо-счёт, без реальных денег</span> ' : ''}Крипто-бот на Bybit${t.lastCheck ? `, проверка ${when(t.lastCheck)}` : ''}` : 'Крипто-бот на Bybit')}
  <section class="tiles" data-n="4" style="--n:4">${tiles}</section>${body}`;
}
