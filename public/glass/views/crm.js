// Pult: CRM: река продаж.
import { CLOSED, NEG, clients, dealSum, stageOf, stages } from '../data.js';
import { NB, clean, dShort, esc, firstLine, fmtNum, money, plural, sign, toTs } from '../format.js';
import { I } from '../icons.js';
import { hint, render } from '../render.js';
import { S } from '../state.js';

/* ================= Соцсети: названия (для постов в CRM) ================= */
export const NET = { instagram:['Instagram', 'camera'], youtube:['YouTube', 'chart'], threads:['Threads', 'chat'], telegram:['Telegram', 'send'], tiktok:['TikTok', 'megaphone'], linkedin:['LinkedIn', 'briefcase'], facebook:['Facebook', 'users'] };
export const netName = (n) => (NET[n] || [n])[0] || 'Сеть';
export const runWhat = (r) => clean(r.progress?.text || String(r.prompt || '').replace(/^⏰\s*/, '')).slice(0, 90);

// Every flow on the page registers its lines and which of them carry work now; drawFlow draws them all.
export const FLOWS = {};

/* ================= CRM: река продаж ================= */
export const RV_SRC = [
  ['meta', 'Реклама Meta', '#c9638a', /meta|facebook|\bfb\b|реклам|paid/i],
  ['yt', 'YouTube', '#e0645c', /youtu/i],
  ['th', 'Threads', '#b3a6ff', /threads/i],
  ['ig', 'Instagram', '#e07bb0', /insta/i],
  ['li', 'LinkedIn', '#2f6fb3', /linkedin/i],
  ['tg', 'Telegram', '#4fa8d6', /telegram|t\.me|канал/i],
  ['wa', 'WhatsApp', '#3e9d5a', /whatsapp/i],
  ['fr', 'Знакомые', '#f6b955', /знаком|рекоменд|друг/i],
  ['site', 'Сайт', '#3f9e86', /сайт|site/i],
  ['oth', 'Другое', '#a9a29c', /./],
];
export const rvSrc = (s) => RV_SRC.find(([, , , re]) => re.test(s || '')) || RV_SRC[RV_SRC.length - 1];
// Sum in the deals' own currency when they share one, else in rubles through the rates.
export function rvSum(list) {
  const l = list.filter((c) => Number(c.amount)), curs = [...new Set(l.map((c) => c.currency || 'RUB'))];
  if (curs.length <= 1) return { v: l.reduce((a, c) => a + Number(c.amount), 0), cur: curs[0] || 'USD' };
  return dealSum(l);
}
// the paid sums hidden. The CRM itself is not touched. On: ?video=1 or a double tap on the title; off: ?video=0.
export const RV_DEMO = [
  { id:'demo1', name:'Алия', source:'Instagram', stage:'won' },
  { id:'demo2', name:'Тимур', source:'LinkedIn', stage:'won' },
  { id:'demo3', name:'Марат', source:'WhatsApp', stage:'booking' },
  { id:'demo4', name:'Дана', source:'Сайт', stage:'offer' },
  { id:'demo5', name:'Ерлан', source:'YouTube', stage:'talk' },
  { id:'demo6', name:'Айгерим', source:'Threads', stage:'noanswer' },
];
try { const v = new URLSearchParams(location.search).get('video'); if (v != null) localStorage.setItem('mf_video', v === '0' ? '' : '1'); } catch { /* storage off */ }
export const rvVideo = () => { try { return Boolean(localStorage.getItem('mf_video')); } catch { return false; } };
export const rvMoney = (m) => (S.money ? `${fmtNum(m.v, m.cur)}${NB}${sign(m.cur)}` : `•••${NB}${sign(m.cur)}`);
export function riverData() {
  const st = stages(), all = [...clients(), ...(rvVideo() ? RV_DEMO : [])].filter((c) => c.stage !== 'dup');
  const won = ['won', 'paid'], lostIds = NEG.filter((k) => k !== 'dup');
  const srcs = RV_SRC.map(([id, name, c]) => ({ id, name, c, ppl: all.filter((p) => rvSrc(p.source)[0] === id) })).filter((s) => s.ppl.length).sort((a, b) => b.ppl.length - a.ppl.length);
  const open = st.filter((s) => !CLOSED.includes(s.id)).map((s) => ({ id: s.id, name: s.name, c: s.c, ppl: all.filter((p) => p.stage === s.id) })).filter((s) => s.ppl.length);
  const paid = all.filter((p) => won.includes(p.stage)), lost = all.filter((p) => lostIds.includes(p.stage));
  const stg = [...open, { id:'won', name:'Оплачено', c:'#86db8f', ppl: paid, won:true }, ...(lost.length ? [{ id:'lost', name:'Не сложилось', c:'#ff8d8d', ppl: lost, lost:true }] : [])];
  const inWork = open.flatMap((s) => s.ppl);
  return { all, srcs, stg, inWork, paid, lost, pipe: rvSum(inWork), got: rvSum(paid), hidePaid: rvVideo() };
}
export const rvWho = (p) => `${clean(p.name)}${Number(p.amount) && S.money ? `: ${fmtNum(Number(p.amount), p.currency || 'USD')}${NB}${sign(p.currency || 'USD')}` : ''}`;
export let RV = null; // the streams of the drawn river, for clicks
export function riverHtml() {
  const r = riverData();
  if (!r.all.length) return '';
  const lostBy = NEG.filter((k) => k !== 'dup').map((k) => [stageOf(k).name, r.lost.filter((c) => c.stage === k).length]).filter(([, n]) => n);
  return `<section class="panel fl rv" aria-labelledby="rv-h">
    <div class="p-h"><span class="p-ic">${I('layers', 12)}</span><div><h2 id="rv-h">Как рождаются клиенты</h2>${hint('Откуда пришли люди, где они сейчас и сколько денег на подходе. Толщина потока: сколько человек')}</div></div>
    <div class="rv-kpi">
      <div><b class="num">${r.all.length}</b><small>${plural(r.all.length, 'человек пришёл', 'человека пришли', 'человек пришли')}${r.srcs[0] ? `, больше всего: ${esc(r.srcs[0].name)}` : ''}</small></div>
      <div><b class="num">${r.inWork.length}</b><small>в работе</small></div>
      <div><b class="num">${r.inWork.length ? money(r.pipe.v, r.pipe.cur, { approx: r.pipe.mixed }) : '0'}</b><small>может прийти</small></div>
      <div><b class="num">${r.hidePaid && r.paid.length ? '•••' : r.paid.length ? money(r.got.v, r.got.cur) : '0'}</b><small>${r.paid.length ? `оплатили ${r.paid.length}` : 'оплат пока нет'}</small></div>
    </div>
    <div class="rv-board" data-river><svg class="rv-svg" role="img" aria-label="Потоки людей от источников к этапам и деньгам"></svg></div>
    <div class="rv-pick" aria-live="polite"><span class="muted">Нажми на поток или этап, чтобы увидеть людей${lostBy.length ? `. Не сложилось: ${lostBy.map(([n, k]) => `${esc(n.toLowerCase())} ${k}`).join(', ')}` : ''}</span></div>
  </section>`;
}
// Drawn after render, at the board's real width (1 unit = 1 px, narrow screens scroll sideways).
export function drawRiver() {
  const board = document.querySelector('[data-river]'); if (!board) return;
  const svg = board.querySelector('svg'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = riverData(); RV = [];
  // A phone gets two columns (from where → where now); the money is in the cards above.
  const cw = board.clientWidth - 16, narrow = cw < 560, W = narrow ? cw : Math.max(board.clientWidth, 680), top = 34, nodeW = 12, gap = 14;
  const maxN = Math.max(r.all.length, 1), unit = Math.max(8, Math.min(narrow ? 22 : 30, 380 / maxN));
  const col = (items, x, n) => { let y = top; return items.map((it) => { const h = Math.max(n(it) * unit, 6), slot = Math.max(h, 36), o = { ...it, x, y: y + (slot - h) / 2, h, inY: 0, outY: 0 }; o.inY = o.y; o.outY = o.y; y += slot + gap; return o; }); };
  const xs = narrow ? [Math.max(92, Math.round(W * 0.3)), W - 126, W + 99] : W < 900 ? [128, Math.round(W * 0.5) - 20, W - 128] : [Math.round(W * 0.16), Math.round(W * 0.5) - 30, Math.round(W * 0.82)];
  const srcN = col(r.srcs, xs[0], (s) => s.ppl.length);
  const stN = col(r.stg, xs[1], (s) => s.ppl.length);
  const monN = narrow ? [] : col([{ id:'pipe', name:'Может прийти', c:'#ffd27a', ppl: r.inWork, val: r.pipe }, { id:'paid', name:'Оплачено', c:'#86db8f', ppl: r.paid, val: r.got }], xs[2], (m) => m.ppl.length);
  const H = Math.max(...[srcN, stN, monN].filter((c) => c.length).map((c) => { const l = c[c.length - 1]; return l ? l.y + l.h : 0; })) + 18;
  // Each column is centered against the tallest one.
  for (const c of [srcN, stN, monN]) { const l = c[c.length - 1], sh = l ? (H - 18 - (l.y + l.h)) / 2 : 0; c.forEach((n) => { n.y += sh; n.inY = n.y; n.outY = n.y; }); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.width = `${W}px`; svg.style.height = `${H}px`;
  let out = '';
  const link = (a, b, ppl, c, title, faint) => {
    const n = ppl.length, w = n * unit, y1 = a.outY + w / 2, y2 = b.inY + w / 2; a.outY += w; b.inY += w;
    const x1 = a.x + nodeW, x2 = b.x, m = (x1 + x2) / 2, d = `M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`, i = RV.length;
    RV.push({ title, ppl });
    out += `<path class="rv-lk ${faint ? 'faint' : ''}" d="${d}" stroke="${c}" stroke-width="${Math.max(w - 2, 2)}" data-rv="${i}" tabindex="0" role="button" aria-label="${esc(title)}: ${n}"><title>${esc(title)}: ${esc(ppl.map((p) => clean(p.name)).join(', '))}</title></path>`;
    if (!faint && !still) for (let k = 0; k < Math.min(n, 3); k++) out += `<circle r="3.2" class="rv-pt"><animateMotion dur="${(2.6 + k * 0.35).toFixed(2)}s" begin="${(k * 0.9).toFixed(2)}s" repeatCount="indefinite" path="${d}"/></circle>`;
  };
  for (const s of srcN) for (const t of stN) { const ppl = s.ppl.filter((p) => t.ppl.includes(p)); if (ppl.length) link(s, t, ppl, t.lost ? '#ff8d8d' : s.c, `${s.name} → ${t.name}`, t.lost); }
  if (!narrow) for (const t of stN.filter((x) => !x.lost && x.ppl.length)) link(t, t.won ? monN[1] : monN[0], t.ppl, t.c, `${t.name} → ${t.won ? 'Оплачено' : 'Может прийти'}`);
  const node = (n, label, sub, side) => {
    const i = RV.length; RV.push({ title: label, ppl: n.ppl });
    const tx = side === 'L' ? n.x - 10 : n.x + nodeW + 10, a = side === 'L' ? 'end' : 'start', cy = n.y + n.h / 2;
    out += `<g class="rv-nd" data-rv="${i}" tabindex="0" role="button" aria-label="${esc(label)}: ${esc(sub)}"><rect x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="4" fill="${n.c}"/><text x="${tx}" y="${cy - 3}" text-anchor="${a}">${esc(label)}</text><text class="t2" x="${tx}" y="${cy + 13}" text-anchor="${a}">${esc(sub)}</text></g>`;
  };
  srcN.forEach((s) => { const w = s.ppl.filter((p) => r.inWork.includes(p)).length; node(s, s.name, narrow ? String(s.ppl.length) : `${s.ppl.length}${w ? ` · в работе ${w}` : ''}`, 'L'); });
  stN.forEach((s) => { const m = rvSum(s.ppl); node(s, s.name, `${s.ppl.length}${m.v && !s.lost && !(s.won && r.hidePaid) ? ` · ${rvMoney(m)}` : ''}`, 'R'); });
  monN.forEach((m) => { const i = RV.length; RV.push({ title: m.name, ppl: m.ppl }); const cy = m.y + m.h / 2, val = m.id === 'paid' && r.hidePaid ? (m.ppl.length ? `•••${NB}${sign(m.val.cur)}` : '0') : rvMoney(m.val); out += `<g class="rv-nd" data-rv="${i}" tabindex="0" role="button" aria-label="${esc(m.name)}: ${esc(val)}"><rect x="${m.x}" y="${m.y}" width="${nodeW}" height="${m.h}" rx="4" fill="${m.c}"/><text class="big" x="${m.x + nodeW + 10}" y="${cy + 3}">${esc(val)}</text><text class="t2" x="${m.x + nodeW + 10}" y="${cy + 20}">${esc(m.name)}</text></g>`; });
  out += [['Откуда', xs[0] - 10, 'end'], ['Где сейчас', xs[1] + nodeW + 10, 'start'], ...(narrow ? [] : [['Деньги', xs[2] + nodeW + 10, 'start']])].map(([t, x, a]) => `<text class="rv-h" x="${x}" y="16" text-anchor="${a}">${t.toUpperCase()}</text>`).join('');
  svg.innerHTML = out;
}
export function riverPick(i) {
  const s = RV?.[i], box = document.querySelector('.rv-pick'); if (!s || !box) return;
  document.querySelectorAll('.rv-svg [data-rv]').forEach((e) => e.classList.toggle('sel', e.dataset.rv === String(i)));
  box.innerHTML = `<b>${esc(s.title)}</b>${s.ppl.length ? s.ppl.map((p) => (String(p.id).startsWith('demo') ? `<span class="chip gl">${esc(clean(p.name))}<small>${esc(stageOf(p.stage).name.toLowerCase())}</small></span>` : `<button class="chip gl" type="button" data-deal="${esc(p.id)}">${esc(rvVideo() && ['won', 'paid'].includes(p.stage) ? clean(p.name) : rvWho(p))}<small>${esc(stageOf(p.stage).name.toLowerCase())}</small></button>`)).join('') : '<span class="muted">пока никого</span>'}`;
}
document.addEventListener('dblclick', (e) => { if (!e.target.closest?.('#rv-h')) return; try { localStorage.setItem('mf_video', rvVideo() ? '' : '1'); } catch { /* storage off */ } render({ calm:true }); });
document.addEventListener('click', (e) => { const t = e.target.closest?.('.rv-svg [data-rv]'); if (t) riverPick(Number(t.dataset.rv)); });
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.rv-svg [data-rv]')) { e.preventDefault(); riverPick(Number(e.target.dataset.rv)); } });
addEventListener('resize', () => { if (document.querySelector('[data-river]')) drawRiver(); });
// The river sits in a folded panel: it is drawn at its real width once the panel opens.
document.addEventListener('toggle', (e) => { if (e.target.open && e.target.querySelector?.('[data-river]')) drawRiver(); }, true);

// Lines between the cards, drawn after the section renders (they follow the real card positions).
export function drawFlow() {
  const NS = 'http://www.w3.org/2000/svg', still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.fl-board[data-flow]').forEach((board) => {
    const key = board.dataset.flow, reg = FLOWS[key], svg = board.querySelector('.fl-wires');
    if (!reg || !svg) return;
    svg.innerHTML = '';
    const { edges, hot } = reg;
    // Stacked stages: the arrow above a stage blinks while work flows into it.
    board.querySelectorAll('.fl-col').forEach((c) => c.classList.toggle('flow', [...c.querySelectorAll('.fl-n')].some((n) => hot.some(([, z]) => `fl-${z}` === n.id))));
    if (innerWidth <= 1060) return; // stacked: arrows between stages instead of lines
    const b = board.getBoundingClientRect();
    for (const [a, z, kind = ''] of edges) {
      const e1 = board.querySelector(`#fl-${a}`), e2 = board.querySelector(`#fl-${z}`); if (!e1 || !e2) continue;
      const r1 = e1.getBoundingClientRect(), r2 = e2.getBoundingClientRect();
      let d;
      if (Math.abs(r1.left - r2.left) < 4) { const x = r1.left + r1.width / 2 - b.left; d = `M${x},${r1.bottom - b.top} L${x},${r2.top - b.top}`; }
      else {
        const x1 = r1.right - b.left, y1 = r1.top + r1.height / 2 - b.top, x2 = r2.left - b.left, y2 = r2.top + r2.height / 2 - b.top, m = (x1 + x2) / 2;
        // A line that skips columns goes over the cards (along the top edge) or under them.
        if (kind.includes('down')) { const xa = r1.left + r1.width / 2 - b.left, ya = r1.bottom - b.top, xb = r2.left + r2.width / 2 - b.left, yb = r2.top - b.top, my = (ya + yb) / 2; d = `M${xa},${ya} C${xa},${my} ${xb},${my} ${xb},${yb}`; }
        else if (kind.includes('over')) { const t = 7; d = `M${x1},${y1} C${x1 + 26},${y1} ${x1 + 18},${t} ${x1 + 52},${t} L${x2 - 52},${t} C${x2 - 18},${t} ${x2 - 26},${y2} ${x2},${y2}`; }
        else if (kind.includes('auto')) { const dip = Math.max(y1, y2) + 40; d = `M${x1},${y1} C${x1 + 60},${y1} ${x1 + 40},${dip} ${m},${dip} S${x2 - 60},${y2} ${x2},${y2}`; }
        else d = `M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`;
      }
      const on = hot.some(([p, q]) => p === a && q === z), pid = `flw-${key}-${a}-${z}`;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d); path.id = pid; path.setAttribute('class', `fl-w ${kind.includes('auto') ? 'auto' : ''} ${on ? 'hot' : ''}`);
      svg.appendChild(path);
      if (on && !still) for (let i = 0; i < 3; i++) {
        const c = document.createElementNS(NS, 'circle');
        c.setAttribute('r', '3.5'); c.setAttribute('class', 'fl-p');
        c.innerHTML = `<animateMotion dur="1.6s" begin="${(i * 0.53).toFixed(2)}s" repeatCount="indefinite"><mpath href="#${pid}"/></animateMotion><animate attributeName="opacity" values="0;1;1;0" dur="1.6s" begin="${(i * 0.53).toFixed(2)}s" repeatCount="indefinite"/>`;
        svg.appendChild(c);
      }
    }
  });
}
addEventListener('resize', () => { if (document.querySelector('.fl-board')) drawFlow(); });

export const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : null);
// Posts as the CRM gives them ({ id, network, title, published_at, url, marked }): the content list holds only 80.
export const postLabel = (p) => `${netName(p.network)} · ${p.published_at ? dShort(toTs(p.published_at)) : 'не вышел'} · ${clean(p.title || firstLine(p.text)).slice(0, 60) || 'без текста'}`;
// A post opens on its network, else it is just text.
export function postRef(p, label, cls = 'lnk') {
  const u = safeUrl(p.url);
  return u ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener">${label}</a>` : `<span>${label}</span>`;
}
