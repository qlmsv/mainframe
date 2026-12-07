// Pult: общее для CRM и маркетинга: соцсети, источники заявок, линии потоков, ссылки на посты.
import { clean, dShort, esc, firstLine, toTs } from '../format.js';

/* ================= Соцсети: названия (для постов в CRM) ================= */
export const NET = { instagram:['Instagram', 'camera'], youtube:['YouTube', 'chart'], threads:['Threads', 'chat'], telegram:['Telegram', 'send'], tiktok:['TikTok', 'megaphone'], linkedin:['LinkedIn', 'briefcase'], facebook:['Facebook', 'users'] };
export const netName = (n) => (NET[n] || [n])[0] || 'Сеть';
export const runWhat = (r) => clean(r.progress?.text || String(r.prompt || '').replace(/^⏰\s*/, '')).slice(0, 90);

// Every flow on the page registers its lines and which of them carry work now; drawFlow draws them all.
export const FLOWS = {};

/* ================= Источники заявок ================= */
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
