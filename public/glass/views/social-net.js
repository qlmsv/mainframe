// Pult: «Цифры сети» сверху страницы соцсети во вкладке «Маркетинг» (Kai 9.12.2026, СДВГ): 3-4 главные
// цифры крупно, под ними вовлечённость одной строкой, потом график по дням и топ-5 за 30 дней.
// Только то, что отдал API (/api/social/<сеть>); чего нет, того на экране нет. Ошибка источника прячет блок.
import { esc } from '../format.js';
import { I } from '../icons.js';
import { S } from '../state.js';
import { CUR, logo } from './social.js';

// Страница маркетинга → сеть и ключ данных (EP в state.js).
export const SN_PAGE = { 'net:instagram':'instagram', 'net:threads':'threads', 'net:telegram':'telegram', shorts:'youtube', analytics:'ads' };
export const SN_ROUTE = { 'marketing/instagram':'sn_instagram', 'marketing/threads':'sn_threads', 'marketing/telegram':'sn_telegram', 'marketing/shorts':'sn_youtube', 'marketing/analytics':'sn_ads' };
const nf = (v) => Math.round(v).toLocaleString('ru');
const dm = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('ru', { day:'numeric', month:'short' }).replace('.', '');

/** Столбики по дням: подписи первого, среднего и последнего дня, вершина шкалы слева. */
function bars(c, cur) {
  const vals = c.days.map((x) => x.v), mx = Math.max(1, ...vals), last = c.days.length - 1, mid = Math.floor(last / 2);
  const unit = c.money ? ` ${cur}` : '';
  const cols = c.days.map((x, i) => `<i class="snp-b" style="--h:${Math.max(x.v ? 2 : 0, (x.v / mx) * 100)}%" title="${esc(`${dm(x.d)}: ${nf(x.v)}${unit}`)}"></i>`).join('');
  return `<div class="snp-ch" role="img" aria-label="${esc(`${c.label}: от ${nf(Math.min(...vals))} до ${nf(mx)}${unit}`)}">
    <div class="snp-y"><span class="num">${nf(mx)}</span><span class="num">0</span></div>
    <div class="snp-p"><div class="snp-bs">${cols}</div><div class="snp-x"><span>${dm(c.days[0].d)}</span><span>${dm(c.days[mid].d)}</span><span>${dm(c.days[last].d)}</span></div></div></div>`;
}
const chartPanel = (c, cur) => `<section class="panel snp-cp"><div class="p-h"><div><h2>${esc(c.label)}${c.money && cur ? `, ${esc(cur)}` : ''}</h2></div></div>${bars(c, cur)}</section>`;

function topPanel(t, cur) {
  const row = (x, i) => {
    const title = x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title);
    const sub = (x.sub || []).map((s) => `${esc(s.label)} <b class="num">${nf(s.v)}</b>`).join(' · ');
    return `<li class="it snp-it"><span class="snp-rk num">${i + 1}</span><div class="it-m"><div class="it-t">${title}</div>${sub ? `<div class="it-s">${sub}</div>` : ''}</div><div class="it-r"><b class="num">${nf(x.v)}${x.money && cur ? ` ${esc(cur)}` : ''}</b></div></li>`;
  };
  return `<section class="panel snp-top"><div class="p-h"><div><h2>${esc(t.label)}</h2><div class="sub">справа ${esc(t.unit)}</div></div></div><ul class="list">${t.items.map(row).join('')}</ul></section>`;
}

/** Блок «Цифры сети» для страницы маркетинга page ('net:instagram', 'shorts', 'analytics'). */
export function netNumbers(page) {
  const net = SN_PAGE[page];
  if (!net) return '';
  const key = `sn_${net}`, d = S.data[key];
  if (d === undefined) return S.err[key] ? '' : `<section class="snp" aria-label="Цифры сети"><div class="sn-row snp-row" style="--n:4">${'<div class="sk" style="height:96px;border-radius:16px"></div>'.repeat(4)}</div></section>`;
  if (!d?.stats?.length) return '';
  const cur = CUR[d.currency] || d.currency || '';
  const tile = (s) => {
    const v = `${s.sign && s.v > 0 ? '+' : ''}${nf(s.v)}${s.money && cur ? `<small class="snp-cur"> ${esc(cur)}</small>` : ''}`;
    return `<div class="tile sn snp-t"><div class="sn-h">${esc(s.label)}</div><div class="sn-big num ${s.sign ? (s.v > 0 ? 'snp-up' : s.v < 0 ? 'snp-dn' : '') : ''}">${v}</div>${s.cap ? `<small class="sn-sub">${esc(s.cap)}</small>` : ''}</div>`;
  };
  const head = net === 'ads' ? `<span class="sn-ic">${I('megaphone', 12)}</span><b>Реклама Meta</b>` : `${logo(net)}<b>${esc(d.name)}</b>`;
  const eng = d.eng?.length ? `<span class="snp-eng">${d.eng.map((e) => `${esc(e.label)} <b class="num">${e.label.includes('%') ? String(e.v).replace('.', ',') : nf(e.v)}${/цена/.test(e.label) && cur ? ` ${esc(cur)}` : ''}</b>`).join('<i>·</i>')}</span>` : '';
  const charts = (d.charts || []).map((c) => chartPanel(c, cur)).join('');
  const top = d.top?.items?.length ? topPanel(d.top, cur) : '';
  const wide = (d.charts || []).length > 1;
  return `<section class="snp" aria-label="Цифры ${esc(d.name)} за 30 дней">
    <div class="snp-h">${head}<span class="snp-d">за 30 дней</span>${eng}</div>
    <div class="sn-row snp-row" style="--n:${d.stats.length}">${d.stats.map(tile).join('')}</div>
    ${charts || top ? `<div class="grid2 snp-g ${wide ? 'wide' : ''}">${charts}${top}</div>` : ''}
  </section>`;
}
