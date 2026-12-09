// Pult: соцсети и реклама на Главной (Kai 9.12.2026): сверху общая цифра просмотров по соцсетям,
// рядом по маленькому виджету на каждую сеть (подписчики и просмотры за 30 дней) и такой же на рекламу
// (показы и переходы). Одна разметка для обеих Главных: wrap = 'tile' (Как было) или 'dw' (дашборд).
import { D } from '../data.js';
import { esc } from '../format.js';
import { I } from '../icons.js';
import { S } from '../state.js';

const nf = (v) => (v == null ? '—' : Math.round(v).toLocaleString('ru'));
const NET_C = { instagram:'#e1306c', threads:'#8a8a8a', youtube:'#ff3b30', telegram:'#2aabee', tiktok:'#25f4ee', facebook:'#1877f2' };
const NAV = 'marketing/analytics';
const CUR = { VND:'₫', USD:'$', EUR:'€', RUB:'₽', THB:'฿', KZT:'₸' };

/** Две цифры виджета: крупная сверху, вторая под ней. */
const pair = (a, aLab, b, bLab) => `<div class="sn-n"><div><b class="num">${nf(a)}</b><small>${aLab}</small></div><div><b class="num">${nf(b)}</b><small>${bLab}</small></div></div>`;
function box(wrap, { cls = '', head, body, nav = NAV, label }) {
  const base = wrap === 'dw' ? 'dw' : 'tile link';
  return `<a class="${base} sn ${cls}" href="#${nav}" data-nav="${nav}" aria-label="${esc(label)}"><div class="sn-h">${head}</div>${body}</a>`;
}
const skel = (wrap, n) => [...Array(n)].map(() => box(wrap, { head:'<span class="sk sk-line" style="width:60%;height:12px"></span>', body:'<div class="sk" style="height:46px;border-radius:10px;margin-top:auto"></div>', label:'Загрузка' })).join('');

export function socialRow(wrap = 'tile') {
  const s = D.social;
  if (!s) return S.err.social ? '' : `<section class="sn-row" aria-label="Соцсети и реклама">${skel(wrap, 4)}</section>`;
  const nets = s.nets || [];
  const total = box(wrap, {
    cls: 'sn-total',
    head: `<span class="sn-ic">${I('eye', 12)}</span>Просмотры в соцсетях, 30 дней`,
    body: `<div class="sn-big num">${nf(s.views)}</div><small class="sn-sub">подписчиков всего <b class="num">${nf(s.followers)}</b></small>`,
    label: `Просмотры в соцсетях за 30 дней: ${nf(s.views)}`,
  });
  // Просмотров за 30 дней нет, а за всё время есть (YouTube по публичной странице): так и подписано.
  const net = (n) => {
    const all = n.views == null && n.viewsTotal != null;
    return box(wrap, {
      head: `<i class="sn-dot" style="background:${NET_C[n.id] || 'currentColor'}"></i>${esc(n.name)}`,
      body: pair(n.followers, 'подписчики', all ? n.viewsTotal : n.views, all ? 'просмотры за всё время' : 'просмотры'),
      label: `${n.name}: подписчиков ${nf(n.followers)}, ${all ? 'просмотров за всё время' : 'просмотров'} ${nf(all ? n.viewsTotal : n.views)}`,
    });
  };
  const a = s.ads || {};
  const ads = box(wrap, {
    cls: 'sn-ads',
    head: `<span class="sn-ic">${I('megaphone', 12)}</span>Реклама`,
    body: `${pair(a.impressions, 'показы', a.clicks, 'переходы')}${a.spend != null ? `<small class="sn-sub">расход <b class="num">${nf(a.spend)}</b> ${esc(CUR[a.currency] || a.currency || '')}</small>` : ''}`,
    label: `Реклама: показов ${nf(a.impressions)}, переходов ${nf(a.clicks)}${a.spend != null ? `, расход ${nf(a.spend)} ${a.currency || ''}` : ''}`,
  });
  const note = !nets.length && s.missing ? `<p class="muted home-note">${I('alert', 13)} Соцсети не подключены: ${esc(s.missing)}.</p>` : '';
  // Общая плитка занимает две колонки: все виджеты встают в один ряд.
  return `<section class="sn-row" style="--n:${nets.length + 3}" aria-label="Соцсети и реклама за 30 дней">${total}${nets.map(net).join('')}${ads}</section>${note}`;
}
