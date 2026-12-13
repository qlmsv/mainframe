// Pult: соцсети и реклама на Главной (Kai 9.12.2026): сверху общая цифра просмотров по соцсетям,
// рядом по маленькому виджету на каждую сеть (подписчики и просмотры за 30 дней) и такой же на рекламу
// (показы и переходы). Одна разметка для обеих Главных: wrap = 'tile' (Как было) или 'dw' (дашборд).
import { D } from '../data.js';
import { esc } from '../format.js';
import { I } from '../icons.js';
import { S } from '../state.js';

const nf = (v) => (v == null ? '—' : Math.round(v).toLocaleString('ru'));
const NET_C = { instagram:'#e1306c', threads:'#000', youtube:'#ff3b30', telegram:'#2aabee', tiktok:'#25f4ee', facebook:'#1877f2' };
// Каждая карточка ведёт на страницу своей сети во вкладке «Маркетинг» (Kai 9.12.2026): там цифр больше.
const NAV = 'marketing/analytics';
export const NET_PAGE = { instagram:'marketing/instagram', threads:'marketing/threads', telegram:'marketing/telegram', youtube:'marketing/shorts', ads:'marketing/analytics' };
// Значки соцсетей: белый знак на круге цвета сети (Kai 9.12.2026).
const LOGO = {
  instagram: '<rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16.8" cy="7.2" r="1.2" fill="#fff"/>',
  threads: '<text x="12" y="18" text-anchor="middle" font-size="19" font-weight="700" font-family="Arial,Helvetica,sans-serif" fill="#fff">@</text>',
  youtube: '<rect x="3" y="6" width="18" height="12" rx="3.5" fill="#fff"/><path d="M10.4 9.3v5.4l4.6-2.7z" fill="#ff3b30"/>',
  telegram: '<path d="M4 11.6 19.2 5.7c.7-.3 1.3.2 1.1 1l-2.6 12.1c-.2.8-.7 1-1.4.6l-3.9-2.9-1.9 1.8c-.2.2-.4.4-.8.4l.3-4 7.2-6.5c.3-.3-.1-.4-.5-.2l-8.9 5.6-3.8-1.2c-.8-.3-.8-.8.2-1.2z" fill="#fff"/>',
  tiktok: '<path d="M13.2 4h2.6c.2 1.9 1.4 3.2 3.2 3.4v2.6c-1.2 0-2.3-.3-3.2-.9v5.6c0 2.9-2.2 5-4.9 5s-4.9-2.1-4.9-4.9 2.4-4.9 5.2-4.7v2.7c-1.3-.2-2.5.6-2.5 2 0 1.2.9 2.2 2.2 2.2s2.3-.9 2.3-2.4z" fill="#fff"/>',
};
export const logo = (id) => `<span class="sn-logo" style="background:${NET_C[id] || 'currentColor'}"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">${LOGO[id] || ''}</svg></span>`;
export const CUR = { VND:'₫', USD:'$', EUR:'€', RUB:'₽', THB:'฿', KZT:'₸' };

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
      nav: NET_PAGE[n.id] || NAV,
      head: `${logo(n.id)}${esc(n.name)}`,
      body: pair(n.followers, 'подписчики', all ? n.viewsTotal : n.views, all ? 'просмотры за всё время' : 'просмотры'),
      label: `${n.name}: подписчиков ${nf(n.followers)}, ${all ? 'просмотров за всё время' : 'просмотров'} ${nf(all ? n.viewsTotal : n.views)}`,
    });
  };
  const a = s.ads || {};
  const ads = box(wrap, {
    cls: 'sn-ads',
    nav: NET_PAGE.ads,
    head: `<span class="sn-ic">${I('megaphone', 12)}</span>Реклама`,
    body: `${pair(a.impressions, 'показы', a.clicks, 'переходы')}${a.spend != null ? `<small class="sn-sub">расход <b class="num">${nf(a.spend)}</b> ${esc(CUR[a.currency] || a.currency || '')}</small>` : ''}`,
    label: `Реклама: показов ${nf(a.impressions)}, переходов ${nf(a.clicks)}${a.spend != null ? `, расход ${nf(a.spend)} ${a.currency || ''}` : ''}`,
  });
  const note = !nets.length && s.missing ? `<p class="muted home-note">${I('alert', 13)} Соцсети не подключены: ${esc(s.missing)}.</p>` : '';
  // Общая плитка занимает две колонки: все виджеты встают в один ряд.
  return `<section class="sn-row" style="--n:${nets.length + 3}" aria-label="Соцсети и реклама за 30 дней">${total}${nets.map(net).join('')}${ads}</section>${note}`;
}
