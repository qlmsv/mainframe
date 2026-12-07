// Pult: text, money, time and chart helpers.
import { num } from './parts.js';
import { S } from './state.js';

/* ================= Text helpers ================= */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const NB = ' ';
export const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
export const initials = (name) => ((name || '').match(/[\p{L}\p{N}]+/gu) || ['?']).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// Service text never reaches the screen: [[markers]], <tags>, markdown, tables and file paths go away.
export function clean(s, keepLines = false) {
  let t = String(s ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[\[[^\]]*\]\]/g, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[ \t]*\|?[ \t:-]+\|[ \t|:-]*$/gm, '') // [ \t], not \s: \s would eat the newline and glue table rows together
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row) => row.split('|').map((x) => x.trim()).filter(Boolean).join(' · '))
    .replace(/\*\*|__|==|`/g, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*•]\s+\[[ x]\]\s*/gim, '• ')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/(?:~|\/Users\/[^/\s]+|\/(?:private|tmp|var|opt|home)\b)(?:\/[^\s/,;:)»"']+)+\/?/g, '')
    .replace(/(?<![\w:/.@-])[\w-]+(?:\/[\w.-]+)+\.[a-z]{1,5}\b/gi, '') // relative paths like src/web/app.js, not URLs
    .replace(/[ \t]+/g, ' ');
  return keepLines ? t.replace(/\n\s*\n\s*\n+/g, '\n\n').trim() : t.replace(/•\s*/g, '').replace(/\s+/g, ' ').trim();
}
// A card statement line like «GRAB* A-A3UUODX» or «FACEBK *LXG7QD» becomes a readable name.
export function merchantName(v) {
  const t = String(v || '').replace(/\s*\(.*\)\s*$/, '').trim();
  if (/^FACEBK|^FB\s*\*|^META\s*\*/i.test(t)) return 'Реклама Meta';
  if (/^GOOGLE\s*\*/i.test(t)) return 'Google';
  if (/^APPLE\.COM/i.test(t)) return 'Apple';
  const head = t.includes('*') ? t.split('*')[0].trim() : t;
  const out = head || t;
  return /^[A-Z0-9 .&'-]+$/.test(out) && out.length > 3 ? out.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : out;
}
export const cap1 = (t) => { t = String(t || ''); return t ? t[0].toUpperCase() + t.slice(1) : t; };
// A prompt that is a shell command (a check of the tools) is service work, not a task to show.
export const isCmd = (t) => /^\s*(node|npm|npx|ffprobe|ffmpeg|ls|cd|git|python3?|uv|which|echo|cat|ssh|hostname)\b[^\n]*(;|\||&&|-v|--version)/i.test(String(t || ''));
export const firstLine = (s) => clean(String(s ?? '').split('\n').find((l) => clean(l)) || '');
// A run started by the scheduler shows as «По расписанию: <name>».
export function runTitle(prompt) {
  const m = /^\[Задача по расписанию «(.+?)»\]/.exec(prompt || '');
  if (m) return `По расписанию: ${m[1]}`;
  return clean(String(prompt || '').replace(/^\[[^\]]*\]\s*/, '').replace(/^Фоновая задача[^:]*:\s*/i, ''));
}

/* ================= Money (hidden by default) ================= */
export const CUR = { RUB:'₽', USD:'$', EUR:'€', VND:'₫', USDT:'USDT', USDC:'USDC', KZT:'₸', GBP:'£' };
export const sign = (c) => CUR[c] || c || '₽';
export const fmtNum = (v, cur) => Number(v || 0).toLocaleString('ru-RU', { maximumFractionDigits: ['USD', 'USDT', 'USDC', 'EUR', 'GBP'].includes(cur) ? 2 : 0 }).replace(/\s/g, NB);
export const MASK_HTML = (cur, short) => `<span aria-hidden="true">${short ? '•••' : `•••${NB}•••`}${NB}${esc(sign(cur))}</span><span class="vh">сумма скрыта</span>`;
// Real values are rendered only when the eye is on, so hidden amounts are not in the DOM at all.
export function money(v, cur = 'RUB', o = {}) {
  if (!S.money) return `<span class="money">${MASK_HTML(cur, o.short)}</span>`;
  if (v == null || Number.isNaN(v)) return '<span class="money">нет</span>';
  return `<span class="money">${o.approx ? `≈${NB}` : ''}${fmtNum(v, cur)}${NB}${esc(sign(cur))}</span>`;
}
export const compact = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')}${NB}млн` : v >= 1000 ? `${Math.round(v / 1000)}${NB}тыс.` : String(Math.round(v)));
export const axMoney = (v) => (v === 0 ? '0' : S.money ? compact(v) : '•••');
// Free text from the server can mention sums («оплатил 300 $»): masked too while money is hidden.
// Covers «300 $», «$300», «USD 300», «10 тыс. ₽», «500 р.», «1,5 млн рублей», «100к руб».
export const MONEY_RE = /(?:[$€₽₫£₸]\s?\d[\d\s .,]*\d|[$€₽₫£₸]\s?\d|\b(?:USDT|USDC|USD|EUR|RUB|VND|KZT)\s?\d(?:[\d.,]|\s(?=\d))*|\d(?:[\d .,]|\s(?=\d))*(?:\s?(?:тыс\.?|млн|млрд|[kк](?![\p{L}])))?\s?(?:₽|₸|руб(?![\p{L}])\.?|рубл\p{L}*|р\.(?![\p{L}])|\$|€|₫|USDT|USDC|USD|EUR|RUB|VND|KZT|долл\p{L}*|донг\p{L}*|евро(?![\p{L}])|бакс\p{L}*|тенге(?![\p{L}])))/giu;
export const scrub = (t) => (S.money ? t : String(t).replace(MONEY_RE, '•••'));
export const txt = (s) => esc(scrub(clean(s)));
export const txtLines = (s) => esc(scrub(clean(s, true)));

// Totals in rubles through the CB rates the server sends with /api/finance.
export const rates = () => S.data.finance?.rates?.base || S.data.finance?.rates?.rub || null;
// Stablecoins are not in the CB table: count them at the dollar rate so they are not dropped from totals.
export const toRub = (v, cur) => { const r = rates(); const k = r && (r[cur] || (['USDT', 'USDC'].includes(cur) ? r.USD : 0)); return k ? Number(v) * k : null; };
export const sumRub = (rows) => (rows || []).reduce((a, r) => a + (toRub(r.total ?? r.amount, r.currency) || 0), 0);
export const countOps = (rows) => (rows || []).reduce((a, r) => a + (r.n || 0), 0);

/* ================= Time ================= */
export const toTs = (v) => (v == null || v === '' ? null : typeof v === 'number' ? v : Number.isNaN(Date.parse(v)) ? null : Date.parse(v));
export const isoDay = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const hm = (ts) => new Date(ts).toLocaleTimeString('ru', { hour:'2-digit', minute:'2-digit' });
export const dShort = (ts) => new Date(ts).toLocaleDateString('ru', { day:'numeric', month:'short' }).replace('.', '');
export function when(ts) {
  ts = toTs(ts); if (!ts) return '';
  const d = new Date(ts), now = new Date(), diff = (Date.now() - ts) / 1000;
  const sameDay = d.toDateString() === now.toDateString();
  const tomorrow = d.toDateString() === new Date(Date.now() + 864e5).toDateString();
  const yesterday = d.toDateString() === new Date(Date.now() - 864e5).toDateString();
  if (diff < 0) return sameDay ? `сегодня в ${hm(ts)}` : tomorrow ? `завтра в ${hm(ts)}` : `${dShort(ts)}, ${hm(ts)}`;
  if (diff < 60) return 'только что';
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (sameDay) return `сегодня в ${hm(ts)}`;
  if (yesterday) return `вчера в ${hm(ts)}`;
  return dShort(ts);
}
// A due date without time («2026-11-27») reads as a day.
export function dayWord(v) {
  const ts = toTs(v); if (!ts) return '';
  const k = isoDay(ts), t = isoDay(Date.now());
  if (k === t) return 'сегодня';
  if (k === isoDay(Date.now() + 864e5)) return 'завтра';
  if (k === isoDay(Date.now() - 864e5)) return 'вчера';
  return dShort(ts);
}
export const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
export function cronHuman(expr) {
  const p = String(expr || '').trim().split(/\s+/);
  if (p.length !== 5) return expr || '';
  const [m, h, dom, mon, dow] = p;
  const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const time = /^\d+$/.test(m) && /^\d+$/.test(h) ? `${h.padStart(2, '0')}:${m.padStart(2, '0')}` : null;
  if (/^\*\/\d+$/.test(m) && h === '*') return `каждые ${m.slice(2)} мин`;
  if (/^\d+$/.test(m) && h === '*') return 'каждый час';
  if (/^\d+$/.test(m) && /^[\d,]+$/.test(h) && h.includes(',') && dom === '*' && dow === '*') return `каждый день в ${h.split(',').join(', ')} ч`;
  if (time && dom === '*' && mon === '*') {
    if (dow === '*') return `каждый день в ${time}`;
    if (dow === '1-5') return `по будням в ${time}`;
    if (/^[\d,]+$/.test(dow)) return `${dow.split(',').map((d) => WD[Number(d) % 7]).join(', ')} в ${time}`;
  }
  if (time && /^\d+$/.test(dom) && /^\d+$/.test(mon)) return `${dom} ${MON[Number(mon) - 1] || ''} в ${time}, один раз`;
  if (time && /^\d+$/.test(dom) && mon === '*') return `${dom} числа в ${time}`;
  return expr;
}

/* ================= Charts ================= */
let uid = 0;
// Unique ids for SVG gradients across all views.
export const nextUid = () => ++uid;
export function pts(vals, w, h, pt = 6, pb = 4, min, max) {
  min = min ?? Math.min(...vals); max = max ?? Math.max(...vals); const r = max - min || 1;
  return vals.map((v, i) => [vals.length > 1 ? i * w / (vals.length - 1) : w / 2, pt + (1 - (v - min) / r) * (h - pt - pb)]);
}
export function smooth(p) {
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
export function lineSvg(vals, { w = 200, h = 80, color = 'currentColor', fill = .3, sw = 2, cls = '', min, max } = {}) {
  if (vals.length < 2) vals = [vals[0] || 0, vals[0] || 0];
  const p = pts(vals, w, h, 6, 4, min, max), d = smooth(p), id = `lg${nextUid()}`;
  return `<svg class="draw ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${fill}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${fill ? `<path d="${d} L${w},${h} L0,${h}Z" fill="url(#${id})"/>` : ''}<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>`;
}
// Bar chart in the mockup's style. money: true hides the y axis values like any sum.
export function barChart({ labels, vals, vals2, money: isMoney, now, h = 220, label, tips }) {
  const tipOf = (i) => `${tips?.[i] || labels[i] || ''}: ${isMoney ? money(vals[i], 'RUB', { approx:true }) : num(vals[i])}${vals2 ? `, расходы ${isMoney ? money(vals2[i], 'RUB', { approx:true }) : num(vals2[i])}` : ''}`.replace(/<[^>]+>/g, '');
  const mx = Math.max(1, ...vals, ...(vals2 || []));
  const step = isMoney ? mx / 3 : Math.max(1, Math.ceil(mx / 3));
  const ticks = [3, 2, 1, 0].map((k) => k * step);
  const top = ticks[0] || 1;
  return `<div class="chart" style="height:${h}px" role="img" aria-label="${esc(label || '')}"><div class="yax">${ticks.map((v) => `<span class="num">${isMoney ? axMoney(v) : Math.round(v)}</span>`).join('')}</div><div class="plot"><div class="gridl">${'<i></i>'.repeat(4)}</div><div class="cols">${labels.map((m, i) => `<div class="bc" data-tip="${esc(tipOf(i))}"><div class="bw"><div class="bar ${vals2 ? 'inc' : ''}" style="height:${vals[i] / top * 100}%;--d:${i * 40}ms"></div>${vals2 ? `<div class="bar exp" style="height:${vals2[i] / top * 100}%;--d:${i * 40 + 30}ms"></div>` : ''}</div><span class="xl ${i === now ? 'now' : ''}">${esc(m)}</span></div>`).join('')}</div></div></div>`;
}
export function perDay(items, days, getTs) {
  const keys = [...Array(days)].map((_, i) => isoDay(Date.now() - (days - 1 - i) * 864e5));
  const c = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const x of items || []) { const t = getTs(x); if (t) { const k = isoDay(t); if (k in c) c[k]++; } }
  return { keys, vals: keys.map((k) => c[k]) };
}

export const curRows = (rows) => (rows || []).map((r) => r.currency);
