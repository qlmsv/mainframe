// Пульт «стекло»: Kai's dashboard on live mainframe data.
// One vanilla module, no build step. Sections render to strings from S.data; a live event stream
// refetches only what the open section needs and re-renders it quietly (scroll and inputs kept).

/* ================= Telegram ================= */
const tg = window.Telegram?.WebApp;
const inTG = Boolean(tg?.initData);
if (inTG) {
  try { tg.ready(); tg.expand(); } catch { /* old client */ }
  // Keep Telegram's own chrome as dark as the glass, and stop a downward swipe inside a scrolled
  // drawer from collapsing the whole Mini App (Bot API 7.7+; older clients just skip it).
  try { tg.setHeaderColor?.('#3a2f28'); tg.setBackgroundColor?.('#3a2f28'); tg.disableVerticalSwipes?.(); } catch { /* old client */ }
}

/* ================= Icons ================= */
const ICONS = {
  home:'<path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 19z"/>',
  deals:'<rect x="3.5" y="4" width="4.5" height="16" rx="1.6"/><rect x="9.75" y="4" width="4.5" height="11" rx="1.6"/><rect x="16" y="4" width="4.5" height="13.5" rx="1.6"/>',
  clients:'<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M9 7.5h1M14 7.5h1M9 11h1M14 11h1M9 14.5h1M14 14.5h1M10 20.5v-3h4v3"/>',
  tasks:'<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="m8 12.2 2.8 2.8L16.2 9"/>',
  finance:'<rect x="3.5" y="6.5" width="17" height="13.5" rx="3"/><path d="M6.5 6.5V6a2 2 0 0 1 2-2h8.5v2.5M16 13.2h1.2"/>',
  ai:'<path d="M11 3.5 12.9 8.6 18 10.5l-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  reports:'<path d="M3.5 20.5h17"/><rect x="5" y="11" width="3.2" height="6.5" rx="1"/><rect x="10.4" y="5.5" width="3.2" height="12" rx="1"/><rect x="15.8" y="8.5" width="3.2" height="9" rx="1"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff:'<path d="M3.5 3.5l17 17"/><path d="M10.5 5.6c.5-.1 1-.1 1.5-.1 6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.6 6.7C4 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.4-.6 4.7-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  bell:'<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  arrowR:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowL:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chevR:'<path d="m9 6 6 6-6 6"/>',
  flame:'<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.2 2.3-5 3.6-7.3.6 1.6 1.6 2.6 2.6 3 0-3 1.3-5.6 3.3-7.5.2 3 2.2 4.8 3.3 6.8.7 1.5.8 3.3.2 5C17.7 18.4 15.1 21 12 21z"/>',
  phone:'<path d="M5.5 4h3l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 3.5 6a2 2 0 0 1 2-2z"/>',
  send:'<path d="M21 3 3 10.5l7 2.5 2.5 7z"/><path d="m21 3-11 10"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  grid:'<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/>',
  help:'<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.5M12 16.8h.01"/>',
  up:'<path d="M7 17 17 7M9 7h8v8"/>',
  target:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".9" fill="currentColor"/>',
  inbox:'<path d="M3.5 13 6 5.5h12l2.5 7.5v5.5A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M3.5 13h5l1.5 2.5h4l1.5-2.5h5"/>',
  layers:'<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>',
  users:'<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5"/><path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.9.7 3.2 2.5 3.5 5.2"/>',
  megaphone:'<path d="M4 10v4a1 1 0 0 0 1 1h2l8.5 4.5v-15L7 9H5a1 1 0 0 0-1 1z"/><path d="M19 9a4 4 0 0 1 0 6M8 15l1.2 5"/>',
  code:'<path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 5l-3 14"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18"/>',
  globe:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5S9.7 5.9 12 3.5z"/>',
  camera:'<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><path d="M16.8 7.2h.01"/>',
  cap:'<path d="m12 5 9.5 4.5L12 14 2.5 9.5z"/><path d="M6.5 11.5v4c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4v-4M21.5 9.5v5"/>',
  doc:'<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5M9 12.5h7M9 16h5"/>',
  wallet:'<rect x="3.5" y="6.5" width="17" height="13.5" rx="3"/><path d="M6.5 6.5V6a2 2 0 0 1 2-2h8.5v2.5M16 13.2h1.2"/>',
  card:'<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  bank:'<path d="M3.5 9.5 12 4.5l8.5 5M5 20h14M6.5 10.5v7M10.2 10.5v7M13.8 10.5v7M17.5 10.5v7"/>',
  coins:'<ellipse cx="9" cy="7" rx="5.5" ry="2.5"/><path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5"/><ellipse cx="15" cy="13.5" rx="5.5" ry="2.5"/><path d="M9.5 13.5v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-4"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  history:'<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4"/><path d="M12 8v4l3 2"/>',
  stop:'<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
  alert:'<path d="M12 4 21 19.5H3z"/><path d="M12 10v4M12 17h.01"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.3-4.3L3.5 9M4 13a8 8 0 0 0 14.3 4.3l2.2-2.3"/><path d="M3.5 4v5h5M20.5 20v-5h-5"/>',
  brain:'<path d="M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5.2A3 3 0 0 0 7 17.5a2.5 2.5 0 0 0 5 .5V5.5a2 2 0 0 0-3-1zM15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5.2 3 3 0 0 1-3 4.8 2.5 2.5 0 0 1-5 .5"/>',
  chat:'<path d="M4 5.5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
  chart:'<path d="M3.5 18.5 9 12l4 3.5 7.5-9"/><path d="M15 6.5h5.5V12"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
const I = (n, s = 18) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ================= Text helpers ================= */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const NB = ' ';
const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
const initials = (name) => ((name || '').match(/[\p{L}\p{N}]+/gu) || ['?']).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// Service text never reaches the screen: [[markers]], <tags>, markdown, tables and file paths go away.
function clean(s, keepLines = false) {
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
const firstLine = (s) => clean(String(s ?? '').split('\n').find((l) => clean(l)) || '');
// A run started by the scheduler shows as «По расписанию: <name>».
function runTitle(prompt) {
  const m = /^\[Задача по расписанию «(.+?)»\]/.exec(prompt || '');
  if (m) return `По расписанию: ${m[1]}`;
  return clean(String(prompt || '').replace(/^\[[^\]]*\]\s*/, '').replace(/^Фоновая задача[^:]*:\s*/i, ''));
}

/* ================= Money (hidden by default) ================= */
const CUR = { RUB:'₽', USD:'$', EUR:'€', VND:'₫', USDT:'USDT', USDC:'USDC', KZT:'₸', GBP:'£' };
const sign = (c) => CUR[c] || c || '₽';
const fmtNum = (v, cur) => Number(v || 0).toLocaleString('ru-RU', { maximumFractionDigits: ['USD', 'USDT', 'USDC', 'EUR', 'GBP'].includes(cur) ? 2 : 0 }).replace(/\s/g, NB);
const MASK_HTML = (cur, short) => `<span aria-hidden="true">${short ? '•••' : `•••${NB}•••`}${NB}${esc(sign(cur))}</span><span class="vh">сумма скрыта</span>`;
// Real values are rendered only when the eye is on, so hidden amounts are not in the DOM at all.
function money(v, cur = 'RUB', o = {}) {
  if (!S.money) return `<span class="money">${MASK_HTML(cur, o.short)}</span>`;
  if (v == null || Number.isNaN(v)) return '<span class="money">нет</span>';
  return `<span class="money">${o.approx ? `≈${NB}` : ''}${fmtNum(v, cur)}${NB}${esc(sign(cur))}</span>`;
}
const compact = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')}${NB}млн` : v >= 1000 ? `${Math.round(v / 1000)}${NB}тыс.` : String(Math.round(v)));
const axMoney = (v) => (v === 0 ? '0' : S.money ? compact(v) : '•••');
// Free text from the server can mention sums («оплатил 300 $»): masked too while money is hidden.
// Covers «300 $», «$300», «USD 300», «10 тыс. ₽», «500 р.», «1,5 млн рублей», «100к руб».
const MONEY_RE = /(?:[$€₽₫£₸]\s?\d[\d\s .,]*\d|[$€₽₫£₸]\s?\d|\b(?:USDT|USDC|USD|EUR|RUB|VND|KZT)\s?\d(?:[\d.,]|\s(?=\d))*|\d(?:[\d .,]|\s(?=\d))*(?:\s?(?:тыс\.?|млн|млрд|[kк](?![\p{L}])))?\s?(?:₽|₸|руб(?![\p{L}])\.?|рубл\p{L}*|р\.(?![\p{L}])|\$|€|₫|USDT|USDC|USD|EUR|RUB|VND|KZT|долл\p{L}*|донг\p{L}*|евро(?![\p{L}])|бакс\p{L}*|тенге(?![\p{L}])))/giu;
const scrub = (t) => (S.money ? t : String(t).replace(MONEY_RE, '•••'));
const txt = (s) => esc(scrub(clean(s)));
const txtLines = (s) => esc(scrub(clean(s, true)));

// Totals in rubles through the CB rates the server sends with /api/finance.
const rates = () => S.data.finance?.rates?.base || S.data.finance?.rates?.rub || null;
// Stablecoins are not in the CB table: count them at the dollar rate so they are not dropped from totals.
const toRub = (v, cur) => { const r = rates(); const k = r && (r[cur] || (['USDT', 'USDC'].includes(cur) ? r.USD : 0)); return k ? Number(v) * k : null; };
const sumRub = (rows) => (rows || []).reduce((a, r) => a + (toRub(r.total ?? r.amount, r.currency) || 0), 0);
const countOps = (rows) => (rows || []).reduce((a, r) => a + (r.n || 0), 0);

/* ================= Time ================= */
const toTs = (v) => (v == null || v === '' ? null : typeof v === 'number' ? v : Number.isNaN(Date.parse(v)) ? null : Date.parse(v));
const isoDay = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hm = (ts) => new Date(ts).toLocaleTimeString('ru', { hour:'2-digit', minute:'2-digit' });
const dShort = (ts) => new Date(ts).toLocaleDateString('ru', { day:'numeric', month:'short' }).replace('.', '');
function when(ts) {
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
function dayWord(v) {
  const ts = toTs(v); if (!ts) return '';
  const k = isoDay(ts), t = isoDay(Date.now());
  if (k === t) return 'сегодня';
  if (k === isoDay(Date.now() + 864e5)) return 'завтра';
  if (k === isoDay(Date.now() - 864e5)) return 'вчера';
  return dShort(ts);
}
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
function cronHuman(expr) {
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
function pts(vals, w, h, pt = 6, pb = 4, min, max) {
  min = min ?? Math.min(...vals); max = max ?? Math.max(...vals); const r = max - min || 1;
  return vals.map((v, i) => [vals.length > 1 ? i * w / (vals.length - 1) : w / 2, pt + (1 - (v - min) / r) * (h - pt - pb)]);
}
function smooth(p) {
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
function lineSvg(vals, { w = 200, h = 80, color = '#fff', fill = .3, sw = 2, cls = '', min, max } = {}) {
  if (vals.length < 2) vals = [vals[0] || 0, vals[0] || 0];
  const p = pts(vals, w, h, 6, 4, min, max), d = smooth(p), id = `lg${++uid}`;
  return `<svg class="draw ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${fill}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${fill ? `<path d="${d} L${w},${h} L0,${h}Z" fill="url(#${id})"/>` : ''}<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>`;
}
function ring(p, label, show) {
  p = Math.max(0, Math.min(100, Math.round(p || 0)));
  return `<div class="gauge"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="g-in"/><circle cx="50" cy="50" r="42" class="g-tr"/><circle cx="50" cy="50" r="42" class="g-pr" pathLength="100" style="stroke-dashoffset:${100 - p}"/></svg><div class="g-n"><b class="num">${show ?? p}</b>${label ? `<small>${label}</small>` : ''}</div></div>`;
}
const hbars = (vals) => { const mx = Math.max(1, ...vals); return `<div class="hbars" aria-hidden="true">${vals.map((v, i) => `<i style="height:${Math.max(10, v / mx * 100)}%;--d:${i * 45}ms"></i>`).join('')}</div>`; };
// Bar chart in the mockup's style. money: true hides the y axis values like any sum.
function barChart({ labels, vals, vals2, money: isMoney, now, h = 220, label }) {
  const mx = Math.max(1, ...vals, ...(vals2 || []));
  const step = isMoney ? mx / 3 : Math.max(1, Math.ceil(mx / 3));
  const ticks = [3, 2, 1, 0].map((k) => k * step);
  const top = ticks[0] || 1;
  return `<div class="chart" style="height:${h}px" role="img" aria-label="${esc(label || '')}"><div class="yax">${ticks.map((v) => `<span class="num">${isMoney ? axMoney(v) : Math.round(v)}</span>`).join('')}</div><div class="plot"><div class="gridl">${'<i></i>'.repeat(4)}</div><div class="cols">${labels.map((m, i) => `<div class="bc"><div class="bw"><div class="bar ${vals2 ? 'inc' : ''}" style="height:${vals[i] / top * 100}%;--d:${i * 40}ms"></div>${vals2 ? `<div class="bar exp" style="height:${vals2[i] / top * 100}%;--d:${i * 40 + 30}ms"></div>` : ''}</div><span class="xl ${i === now ? 'now' : ''}">${esc(m)}</span></div>`).join('')}</div></div></div>`;
}
function perDay(items, days, getTs) {
  const keys = [...Array(days)].map((_, i) => isoDay(Date.now() - (days - 1 - i) * 864e5));
  const c = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const x of items || []) { const t = getTs(x); if (t) { const k = isoDay(t); if (k in c) c[k]++; } }
  return { keys, vals: keys.map((k) => c[k]) };
}

/* ================= State ================= */
const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const S = {
  route:'home', data:{}, err:{}, busy:{}, money: LS.get('mf_money') === '1',
  ui:{ hero:0, dview:'board', cf:'all', tday:null, ops:40, mtype:'all', posts:20, notes:30 }, recall:null, past:{},
  drawer:null, tl:{}, tlErr:{}, gone:new Set(), authShown:false,
};
const EP = { home:'/api/home', state:'/api/state', crm:'/api/crm', todos:'/api/todos', finance:'/api/finance', worklog:'/api/worklog', projects:'/api/projects', growth:'/api/growth', tasks:'/api/tasks', trading:'/api/trading', memory:'/api/memory', inbox:'/api/inbox', contacts:'/api/contacts', social:'/api/social', content:'/api/content', log:'/api/log' };
// What each section fetches. The home screen pulls its seven sources in parallel.
const NEEDS = {
  home:['home', 'state', 'crm', 'todos', 'finance', 'worklog', 'projects'],
  deals:['crm'], clients:['crm', 'growth'], tasks:['todos', 'tasks', 'projects'], finance:['finance', 'trading'],
  ai:['projects', 'home', 'worklog', 'state'], reports:['finance', 'worklog', 'crm', 'growth'], more:['state', 'home'],
  memory:['memory'], people:['inbox', 'contacts', 'projects'], growth:['social', 'growth', 'content'], system:['state', 'log'],
};
// Live events → the data they make stale.
const EV_KEYS = { run:['home', 'state', 'projects', 'worklog'], project:['projects'], todo:['todos', 'home'], crm:['crm'], inbox:['home', 'inbox'], finance:['finance'], task:['tasks'], growth:['growth'], lead:['growth'], kv:['state'], telegram:['state'], tunnel:['state'], mail:['state'], memory:['memory'], contact:['contacts'], social:['social'], content:['content'], log:['log'], trading:['trading'] };

/* ================= API ================= */
class AuthError extends Error {}
function headers(json) {
  const h = { 'x-mf-client':'1' };
  if (inTG) h['x-tg-init-data'] = tg.initData;
  if (json) h['content-type'] = 'application/json';
  return h;
}
async function api(path, { method = 'GET', body } = {}) {
  let res;
  try { res = await fetch(path, { method, headers: headers(Boolean(body)), body: body ? JSON.stringify(body) : undefined, credentials:'same-origin' }); }
  catch { throw new Error('Нет связи с мейнфреймом'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || /Нет доступа/.test(data?.error || '')) { showLogin(); throw new AuthError('Нет доступа'); }
  if (!res.ok) throw new Error(ruError(data?.error, res.status));
  // Some writes answer 200 with {ok:false} (e.g. stopping a run that already ended): not a success.
  if (method !== 'GET' && data && data.ok === false) throw new Error(ruError(data.error, 0));
  return data;
}
// Server errors can be raw JS messages in English: show Russian text instead of them.
function ruError(msg, status) {
  const m = clean(msg || '');
  if (m && /[а-яё]/i.test(m)) return m;
  if (status === 404) return 'Мейнфрейм не знает этот запрос, похоже, его надо обновить';
  if (status >= 500) return 'Мейнфрейм не ответил, попробуй ещё раз';
  return status ? `Не получилось, ошибка ${status}` : 'Не получилось';
}
// Each key remembers its latest request: an older answer that arrives late never overwrites a newer one.
const seq = {};
async function load(keys) {
  keys = [...new Set(keys)];
  keys.forEach((k) => { S.busy[k] = true; });
  await Promise.all(keys.map(async (k) => {
    const n = (seq[k] = (seq[k] || 0) + 1);
    try { const d = await api(EP[k]); if (n === seq[k]) { S.data[k] = d; delete S.err[k]; } }
    catch (e) { if (n === seq[k] && !(e instanceof AuthError)) S.err[k] = e.message; }
    finally { if (n === seq[k]) S.busy[k] = false; }
  }));
}
// Write, then refetch the given keys. The toast confirms only after the server said ok.
// onOk runs before the refetch, so a form is cleared before the re-render could put its old text back.
async function act(fn, okText, keys = [], onOk) {
  let out;
  try { out = await fn(); }
  catch (e) {
    if (!(e instanceof AuthError)) toast(e.message || 'Не получилось', true);
    return null;
  }
  if (okText) toast(okText);
  try {
    onOk?.(out);
    if (keys.length) { await load(keys); render({ calm:true }); renderDrawer(); }
  } catch { /* the write went through; a failed refresh shows in the section itself */ }
  return out ?? true;
}
// Buttons and forms with a request in flight stay disabled, even when a live update re-renders them:
// no double answers, double notes or double deals.
const inflight = new Set();
function markBusy(root = document) { for (const sel of inflight) root.querySelectorAll(sel).forEach((b) => { b.disabled = true; }); }
async function once(sel, fn) {
  if (inflight.has(sel)) return null;
  inflight.add(sel); markBusy();
  try { return await fn(); }
  finally { inflight.delete(sel); document.querySelectorAll(sel).forEach((b) => { b.disabled = false; }); }
}

/* ================= Data shortcuts ================= */
const D = new Proxy({}, { get: (_, k) => S.data[k] });
const STAGE_C = { new:'#86aaff', talk:'#f6b955', call:'#f6b955', offer:'#ad92ff', invoice:'#58d6c9', won:'#86db8f', paid:'#86db8f', lost:'#ff8d8d' };
const PAL = ['#86aaff', '#f6b955', '#ad92ff', '#58d6c9', '#86db8f', '#ff8d8d', '#ff9fd6', '#d8cfc8'];
const G = ['amber', 'indigo', 'crimson', 'emerald', 'teal', 'magenta', 'blue', 'purple'];
const HC = { amber:'#c98a1e', indigo:'#4b40d2', crimson:'#c0323f', emerald:'#3e8c1f', teal:'#138a85', magenta:'#b4287f', blue:'#2b5fd0', purple:'#6c31d2' };
const hashG = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 997; return G[h % G.length]; };
function stages() {
  const st = D.crm?.stages || {};
  const list = Array.isArray(st) ? st.map((x) => (Array.isArray(x) ? { id:x[0], name:x[1] } : { id:x.id, name:x.name || x.title || x.id })) : Object.entries(st).map(([id, name]) => ({ id, name }));
  return list.map((s, i) => ({ ...s, name: clean(s.name) || String(s.id), c: STAGE_C[s.id] || PAL[i % PAL.length] }));
}
const stageOf = (id) => stages().find((s) => s.id === id) || { id, name: clean(id) || 'без этапа', c:'#d8cfc8' };
const CLOSED = ['won', 'lost', 'paid'];
const clients = () => D.crm?.clients || [];
const openDeals = () => clients().filter((c) => !CLOSED.includes(c.stage));
const SRC_IC = (s = '') => (/telegram|tg|телеграм/i.test(s) ? 'send' : /insta/i.test(s) ? 'camera' : /сайт|site|web/i.test(s) ? 'globe' : /реклам|ads/i.test(s) ? 'megaphone' : /рекоменд|друг/i.test(s) ? 'users' : 'inbox');
// Sum of deals in rubles when rates are loaded, otherwise in the most common currency.
function dealSum(list) {
  if (!list.length) return { v:0, cur:'RUB' };
  if (rates()) return { v: list.reduce((a, c) => a + (toRub(Number(c.amount) || 0, c.currency || 'RUB') || 0), 0), cur:'RUB' };
  const cur = list[0].currency || 'RUB';
  return { v: list.filter((c) => (c.currency || 'RUB') === cur).reduce((a, c) => a + (Number(c.amount) || 0), 0), cur };
}

// AI employees: every project. The main session (or the default project) is Некит.
const nekit = () => { const ps = D.projects || []; return ps.find((p) => p.name === 'Главная сессия') || ps.find((p) => p.is_default); };
const isNekit = (p) => nekit()?.id === p.id;
const empName = (p) => (isNekit(p) ? 'Некит' : p.name);
const running = () => D.state?.running || D.home?.running || [];
const asked = () => (D.home?.asked || []).filter((a) => !S.gone.has(`a${a.id}`));
const lastAt = (p) => p.last?.finished_at || p.last?.started_at || 0;
const projMatch = (a, b) => { a = String(a || '').toLowerCase().trim(); b = String(b || '').toLowerCase().trim(); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)))); };
const worklog = () => (Array.isArray(D.worklog) ? D.worklog : D.worklog?.items || []);
function weekRuns(p) {
  const since = Date.now() - 7 * 864e5;
  const n = worklog().filter((w) => w.at > since && projMatch(w.project, p.name)).length;
  return Math.max(n, lastAt(p) > since ? 1 : 0);
}
function empStatus(p) {
  if (p.running || running().some((r) => r.project_id === p.id)) return ['ok', 'работает'];
  if (asked().some((a) => a.project_id === p.id)) return ['wait', 'ждёт тебя'];
  return ['free', 'свободен'];
}
const EMP_IC = [[/деньг|финанс/i, 'coins'], [/задач/i, 'tasks'], [/сайт/i, 'globe'], [/соцсет/i, 'camera'], [/реклам/i, 'megaphone'], [/трейд|крипт/i, 'chart'], [/сводк/i, 'doc'], [/входящ/i, 'inbox'], [/курс/i, 'cap'], [/ева/i, 'chat'], [/проект/i, 'briefcase'], [/mainframe|мейнфрейм/i, 'settings']];
const empIcon = (p) => (EMP_IC.find(([re]) => re.test(p.name)) || [0, 'ai'])[1];
const empG = (p, i) => (isNekit(p) ? 'amber' : G[(i + 1) % G.length]);
function empAva(p, g, s = 34) {
  if (isNekit(p)) return `<span class="ava spark" style="--s:${s}px" aria-hidden="true"><mf-spark size="${Math.max(24, s)}"></mf-spark></span>`;
  return `<span class="ava g-${g}" style="--s:${s}px" aria-hidden="true">${I(empIcon(p))}</span>`;
}
const projectsSorted = () => {
  const ps = [...(D.projects || [])];
  return ps.sort((a, b) => (isNekit(b) - isNekit(a)) || ((b.running ? 1 : 0) - (a.running ? 1 : 0)) || (lastAt(b) - lastAt(a)));
};
const projIndex = (p) => (D.projects || []).findIndex((x) => x.id === p.id);

/* ================= Shared pieces ================= */
function tile(o) {
  return `<div class="tile ${o.dark ? 'dark' : ''}">
    <div class="t-h">${o.ic && !o.icr ? `<span class="t-ic" style="--c:${o.c}">${I(o.ic, 12)}</span>` : ''}<span>${o.lab}</span>${o.icr ? `<span class="t-icr">${I(o.ic, 13)}</span>` : ''}</div>
    <div class="t-v">${o.val}</div>
    <div class="t-c">${o.cap}</div>
    ${o.spark ? `<div class="t-sp">${lineSvg(o.spark, { w:100, h:30, color:o.c || '#fff', fill:.25, sw:1.6 })}</div>` : ''}
  </div>`;
}
const ph = (title, sub, acts = '') => `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div><div class="acts">${acts}</div></div>`;
const btn = (label, ic, attr = '', pri = false, sm = false) => `<button class="btn ${pri ? 'pri' : ''} ${sm ? 'sm' : ''}" type="button" ${attr}>${ic ? I(ic, 15) : ''}${label}</button>`;
const num = (n) => `<span class="num">${Number(n || 0).toLocaleString('ru')}</span>`;
const skLine = (w = '70%', h = 22) => `<span class="sk sk-line" style="display:block;width:${w};height:${h}px"></span>`;
const skRows = (n = 4, h = 44) => `<div class="sk-col" aria-label="Загружаю">${[...Array(n)].map(() => `<div class="sk" style="height:${h}px"></div>`).join('')}</div>`;
const emptyBox = (ic, title, line, action = '') => `<div class="empty"><span class="e-ic">${I(ic, 15)}</span><b>${title}</b><span>${line}</span>${action}</div>`;
const errBox = (keys, msg) => `<div class="err" role="alert"><span class="e-ic">${I('alert', 15)}</span><b>Не загрузилось</b><span>${esc(msg || 'Мейнфрейм не ответил')}</span><button class="btn sm" type="button" data-retry="${keys.join(',')}">${I('refresh', 14)}Повторить</button></div>`;
// Three states for every list: skeleton while loading, error with retry, or the content.
function need(keys, fn, sk = skRows()) {
  const missing = keys.filter((k) => S.data[k] === undefined);
  const failed = missing.filter((k) => S.err[k]);
  if (failed.length) return errBox(failed, S.err[failed[0]]);
  if (missing.length) return sk;
  return fn();
}
// A KPI value: skeleton, dash on error, or the value.
const kv = (keys, fn) => { const m = keys.filter((k) => S.data[k] === undefined); return m.some((k) => S.err[k]) ? '<span class="muted">нет</span>' : m.length ? skLine('60%') : fn(); };
const kc = (keys, fn) => { const m = keys.filter((k) => S.data[k] === undefined); return m.some((k) => S.err[k]) ? 'не загрузилось' : m.length ? '&nbsp;' : fn(); };
const stChip = (k, lab) => `<span class="st ${esc(k)}">${txt(lab)}</span>`;

/* ================= Обзор ================= */
function renderHome() {
  const f = D.finance, h = D.home;
  const spend = f ? perDayMoney(f.items, 14, 'out') : null;
  const tiles = [
    tile({ lab:'Выручка за месяц', ic:'wallet', c:'#86e0a8', val: kv(['finance'], () => money(sumRub(f.incomeMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => { const n = countOps(f.incomeMonth); return n ? `${n} ${plural(n, 'поступление', 'поступления', 'поступлений')}` : 'поступлений пока нет'; }) }),
    tile({ lab:'Расходы за месяц', ic:'card', c:'#ffa3a3', val: kv(['finance'], () => money(sumRub(f.month), 'RUB', { approx:true })), cap: kc(['finance'], () => { const n = countOps(f.month); return `${n} ${plural(n, 'операция', 'операции', 'операций')}`; }), spark: spend?.vals }),
    tile({ lab:'Сделки в работе', ic:'layers', c:'#b3a6ff', val: kv(['crm'], () => num(openDeals().length)), cap: kc(['crm'], () => (clients().length ? `из ${clients().length} в CRM` : 'CRM пока пустая')) }),
    tile({ lab:'Ждёт тебя', ic:'help', c:'#ffd27a', val: kv(['home'], () => num(asked().length)), cap: kc(['home'], () => (asked().length ? `${plural(asked().length, 'вопрос', 'вопроса', 'вопросов')} от ИИ` : 'вопросов нет')) }),
    tile({ lab:'Задачи на сегодня', ic:'calendar', c:'#7eeadb', val: kv(['todos'], () => num(D.todos.counts?.today)), cap: kc(['todos'], () => (D.todos.counts?.overdue ? `<span class="down">и ${Number(D.todos.counts.overdue)} просрочено</span>` : 'просроченных нет')) }),
    tile({ lab:'ИИ сейчас', ic:'ai', c:'#93bcff', val: kv(['state'], () => num(running().length)), cap: kc(['state'], () => (running().length ? esc(running().map((r) => r.project).join(', ')) : 'все свободны')) }),
  ].join('');
  return `<h1 class="vh">Обзор</h1>
  <section class="tiles hrow-m" style="--n:6" aria-label="Главные цифры">${tiles}</section>
  <div class="home-a">
    <section class="panel hot" aria-labelledby="hot-h">
      <div class="p-h"><span class="p-ic">${I('flame', 12)}</span><h2 id="hot-h">Горячие сделки</h2><div class="right"><button class="pill-sm" type="button" data-nav="deals">Все ${I('chevR', 12)}</button></div></div>
      <div class="hot-list">${need(['crm'], hotList, skRows(3, 112))}</div>
    </section>
    ${heroHtml()}
  </div>
  <div class="home-b">
    <section class="panel cont" aria-labelledby="cont-h">
      <div class="p-h"><h2 id="cont-h">Продолжить с того места</h2></div>
      ${need(['worklog'], () => { const w = worklog().slice(0, 4); return w.length ? w.map(workRow).join('') : emptyBox('history', 'Журнал пуст', 'Здесь появится то, что ИИ сделал последним'); }, skRows(3, 50))}
    </section>
    <section aria-labelledby="watch-h" style="min-width:0">
      <div class="sec-h"><h2 id="watch-h">Под вниманием</h2><div class="right"><button class="pill-sm" type="button" data-nav="ai">Все ИИ-сотрудники ${I('chevR', 12)}</button></div></div>
      <div class="wgrid snap">${need(['projects'], () => projectsSorted().filter((p) => lastAt(p) || p.running).slice(0, 4).map((p) => empCard(p, true)).join('') || emptyBox('ai', 'Пока тихо', 'ИИ-сотрудники ещё ничего не делали'), [...Array(4)].map(() => '<div class="sk" style="height:250px;border-radius:20px"></div>').join(''))}</div>
    </section>
  </div>`;
}
function perDayMoney(items, days, dir) {
  const keys = [...Array(days)].map((_, i) => isoDay(Date.now() - (days - 1 - i) * 864e5));
  const c = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const x of items || []) if ((x.direction || 'out') === dir) { const k = isoDay(x.at); if (k in c) c[k] += toRub(x.amount, x.currency) || 0; }
  return { keys, vals: keys.map((k) => c[k]) };
}
function hotList() {
  const list = openDeals().sort((a, b) => (toTs(a.next_at) ?? 9e15) - (toTs(b.next_at) ?? 9e15));
  if (!list.length) return emptyBox('deals', 'Сделок пока нет', 'Добавь первую, и она появится здесь', btn('Добавить сделку', 'plus', 'data-act="new-deal"', true, true));
  return list.slice(0, 8).map((c, i) => `<article class="mini g-${G[i % G.length]}" data-deal="${esc(c.id)}" tabindex="0" role="button" aria-label="Сделка ${esc(c.name)}">
    <div class="mi-top"><span class="chip">${esc(stageOf(c.stage).name)}</span><span class="mi-sum">${c.amount ? money(Number(c.amount), c.currency || 'RUB', { short:true }) : ''}</span></div>
    <h3>${txt(c.name)}${c.company ? `: ${txt(c.company)}` : ''}</h3>
    <div class="mi-f">${I('calendar', 12)}<span class="clamp1">${txt(c.next_step || 'Следующий шаг не задан')}${c.next_at ? `, ${dayWord(c.next_at)}` : ''}</span></div>
    <span class="go" aria-hidden="true">${I('arrowR', 14)}</span>
  </article>`).join('');
}
function workRow(w) {
  const k = /ждёт/i.test(w.status) ? 'clock' : /провер/i.test(w.status) ? 'eye' : 'check';
  const p = (D.projects || []).find((x) => projMatch(x.name, w.project));
  return `<button class="ci" type="button" ${p ? `data-proj="${esc(p.id)}"` : 'data-nav="ai"'}><span class="ava g-${hashG(w.project)}" aria-hidden="true">${I(k, 16)}</span><span><b class="t">${txt(w.title)}</b><small>${txt(w.project) || 'ИИ'} · ${txt(w.status)} · ${when(w.at)}</small></span>${I('chevR', 15)}</button>`;
}

// Hero: the first open decision; without decisions, the top deal or the latest work.
function heroHtml() {
  const keys = ['home', 'worklog', 'crm'];
  const miss = keys.filter((k) => S.data[k] === undefined);
  const shell = (cls, hc, inner) => `<section class="hero ${cls}" id="hero" style="--hc:${hc}" aria-label="Главное сейчас">${inner}</section>`;
  if (miss.some((k) => S.err[k])) return shell('', '#6c5a4c', `<div class="h-l" style="grid-column:1/-1">${errBox(miss, S.err[miss.find((k) => S.err[k])])}</div>`);
  if (miss.length) return shell('', '#5a4a3e', `<div class="h-l">${skLine('40%', 22)}${skLine('90%', 34)}${skLine('70%', 34)}${skLine('50%', 38)}</div><div class="h-r"><div class="sk" style="flex:1;border-radius:16px"></div></div>`);
  const as = asked();
  const wv = perDay(worklog(), 14, (w) => w.at);
  const total = wv.vals.reduce((a, b) => a + b, 0);
  const p = pts(wv.vals, 400, 150, 14, 8, 0, Math.max(1, ...wv.vals)), line = smooth(p), last = p[p.length - 1], gid = `hg${++uid}`;
  // Four dates fit the hero chart at any width (every 2nd day ran together on a 1000px screen).
  const labels = wv.keys.filter((_, i) => i % 4 === 1).map((k, i, a) => (i === a.length - 1 ? 'Сегодня' : dShort(Date.parse(`${k}T12:00`))));
  const right = `<div class="h-r">
    <div class="h-cl"><span>Сделано ИИ за 14 дней</span><b class="num">${total}</b></div>
    <div class="h-chart"><svg class="draw" viewBox="0 0 400 150" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path d="${line} L400,150 L0,150Z" fill="url(#${gid})"/><path d="${line}" fill="none" stroke="#fff" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg><span class="h-dot" style="left:${last[0] / 4}%;top:${last[1] / 1.5}%"></span></div>
    <div class="h-x">${labels.map((x, i) => `<span class="${i === labels.length - 1 ? 'now' : ''}">${x}</span>`).join('')}</div>
    ${as.length > 1 ? `<div class="h-nav"><span class="num">${S.ui.hero + 1} / ${as.length}</span><button class="ibtn sm" type="button" data-hero="-1" aria-label="Предыдущий вопрос">${I('arrowL', 15)}</button><button class="ibtn sm" type="button" data-hero="1" aria-label="Следующий вопрос">${I('arrowR', 15)}</button></div>` : ''}
  </div>`;
  if (as.length) {
    S.ui.hero = Math.min(S.ui.hero, as.length - 1);
    const a = as[S.ui.hero];
    const p0 = (D.projects || []).find((x) => x.id === a.project_id);
    const g = p0 ? empG(p0, projIndex(p0)) : 'amber';
    const title = clean(a.title), q = clean(a.question);
    const showQ = q && !title.startsWith(q.slice(0, 60)) && !q.startsWith(title.slice(0, 60));
    return shell('h-dec', HC[g], `<div class="h-top"><span class="chip">${I('help', 12)}Ждёт твоего решения</span></div>
      <div class="h-l">
        <div class="h-chips"><span class="chip gl">${p0 ? esc(empName(p0)) : txt(a.project)}</span><span class="chip gl">${when(a.at)}</span></div>
        <h2 class="h-t">${esc(scrub(showQ ? title : q || title))}</h2>
        ${showQ ? `<p class="h-q">${esc(scrub(q))}</p>` : ''}
        <div class="h-acts wrap">${(a.choices || []).map((c, i) => `<button class="btn ${i === 0 ? 'pri' : ''}" type="button" data-choice="${i}" data-ask="${esc(a.id)}">${txt(c)}</button>`).join('')}${p0 ? `<button class="btn" type="button" data-proj="${esc(p0.id)}">${I('history', 15)}История</button>` : ''}</div>
      </div>${right}`);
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
    const p0 = (D.projects || []).find((x) => projMatch(x.name, w.project));
    return shell('', HC.teal, `<div class="h-top"><span class="chip">${I('history', 12)}Последнее от ИИ</span></div>
      <div class="h-l">
        <div class="h-chips"><span class="chip gl">${txt(w.project) || 'ИИ'}</span><span class="chip gl">${txt(w.status)}</span></div>
        <h2 class="h-t">${txt(w.title)}</h2>
        ${w.location ? `<p class="h-d clamp2">${txt(w.location)}</p>` : ''}
        <div class="h-acts">${p0 ? `<button class="btn pri" type="button" data-proj="${esc(p0.id)}">${I('arrowR', 15)}Открыть</button>` : btn('ИИ-сотрудники', 'ai', 'data-nav="ai"', true)}</div>
      </div>${right}`);
  }
  return shell('', '#5a4a3e', `<div class="h-l" style="grid-column:1/-1">${emptyBox('check', 'Всё спокойно', 'Решений не ждут, сделок и свежей работы нет')}</div>`);
}

/* ================= AI employee card (home and the AI section) ================= */
function empCard(p, compactCard = false) {
  const i = projIndex(p), g = empG(p, i), [k, lab] = empStatus(p), wk = weekRuns(p);
  const maxWk = Math.max(1, ...(D.projects || []).map(weekRuns));
  const last = p.last ? (firstLine(p.last.result) || runTitle(p.last.prompt)) : '';
  return `<article class="gcard g-${g} ${compactCard ? 'compact' : ''}" data-proj="${esc(p.id)}">
    <div class="gc-top">${stChip(k, lab)}${compactCard ? `<span class="gc-ic">${isNekit(p) ? I('ai', 14) : I(empIcon(p), 14)}</span>` : empAva(p, g, 34)}</div>
    <div class="gc-vis">${ring(wk / maxWk * 100, 'за неделю', wk)}</div>
    <div class="gc-b"><span class="chip">${isNekit(p) ? 'Главный помощник' : lastAt(p) ? when(lastAt(p)) : 'ещё не работал'}</span><h3>${esc(empName(p))}</h3><p>${last ? `${esc(scrub(last))}` : txt(p.description) || 'Пока без задач'}</p>${compactCard ? '' : `<div class="gc-m">${txt(p.description) || '&nbsp;'}</div>`}</div>
    <button class="go" type="button" aria-label="Открыть ${esc(empName(p))}">${I('arrowR', 15)}</button>
  </article>`;
}

/* ================= Сделки ================= */
function dealCard(c) {
  return `<div class="dc" role="button" tabindex="0" draggable="true" data-deal="${esc(c.id)}" aria-label="Сделка ${esc(c.name)}, этап ${esc(stageOf(c.stage).name)}">
    <span class="r1"><b>${txt(c.name)}</b>${c.source ? `<span class="src" title="Источник: ${txt(c.source)}">${I(SRC_IC(c.source), 12)}<span class="vh">Источник: ${txt(c.source)}</span></span>` : ''}</span>
    ${c.company ? `<span class="prod">${txt(c.company)}</span>` : ''}
    <span class="sum">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : '<span class="muted" style="font-size:12px;font-weight:500">сумма не указана</span>'}</span>
    ${c.next_step || c.next_at ? `<span class="nx">${I('calendar', 13)}<span class="clamp1">${txt(c.next_step || 'Следующий шаг')}${c.next_at ? `, ${dayWord(c.next_at)}` : ''}</span></span>` : ''}
    <span class="ft">${c.contact ? `<span class="clamp1">${txt(c.contact)}</span>` : '<span class="muted">без контакта</span>'}<span class="p">${when(c.updated_at || c.created_at)}</span></span>
  </div>`;
}
function renderDeals() {
  const all = clients(), open = openDeals(), won = all.filter((c) => ['won', 'paid'].includes(c.stage)), lost = all.filter((c) => c.stage === 'lost');
  const pipe = dealSum(open);
  const head = ph('Сделки', D.crm ? `${all.length} ${plural(all.length, 'сделка', 'сделки', 'сделок')} · ${open.length} в работе` : 'Воронка продаж', btn('Новая сделка', 'plus', 'data-act="new-deal"', true));
  const tiles = [
    tile({ lab:'В работе', ic:'layers', icr:true, dark:true, val: kv(['crm'], () => num(open.length)), cap:'сделок без оплаты и отказа' }),
    tile({ lab:'Сумма воронки', ic:'wallet', icr:true, val: kv(['crm'], () => money(pipe.v, pipe.cur)), cap:'по открытым сделкам' }),
    tile({ lab:'Оплачено', ic:'check', icr:true, val: kv(['crm'], () => num(won.length)), cap: kc(['crm'], () => (won.length ? `на ${S.money ? '' : 'скрытую '}сумму ${money(dealSum(won).v, dealSum(won).cur)}` : 'оплат пока нет')) }),
    tile({ lab:'Конверсия', ic:'target', icr:true, val: kv(['crm'], () => (won.length + lost.length ? `<span class="num">${Math.round(won.length / (won.length + lost.length) * 100)}%</span>` : '<span style="font-size:17px;font-weight:600">пока не считается</span>')), cap:'из закрытых сделок в оплату' }),
  ].join('');
  const body = need(['crm'], () => {
    const st = stages();
    const banner = all.length ? '' : `<div class="banner"><span class="xi">${I('deals', 18)}</span><span><b>Сделок пока нет</b><small>Добавь первую заявку. Некит будет напоминать о следующем шаге.</small></span>${btn('Новая сделка', 'plus', 'data-act="new-deal"', true)}</div>`;
    if (S.ui.dview === 'list') {
      if (!all.length) return banner;
      return `<div class="panel" style="padding:6px 8px;overflow-x:auto"><table class="tbl"><thead><tr><th>Клиент</th><th>Этап</th><th class="r">Сумма</th><th class="hm">Следующий шаг</th><th class="hm">Источник</th><th class="hm">Обновлено</th></tr></thead><tbody>${
        all.map((c) => { const s = stageOf(c.stage); return `<tr data-deal="${esc(c.id)}" tabindex="0"><td><b>${txt(c.name)}</b><small>${txt(c.company)}</small></td><td><span class="st" style="color:${s.c};background:color-mix(in oklab,${s.c} 16%,transparent)">${esc(s.name)}</span></td><td class="r"><b>${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</b></td><td class="hm">${txt(c.next_step)}<small>${dayWord(c.next_at)}</small></td><td class="hm">${c.source ? `<span class="who">${I(SRC_IC(c.source), 14)}${txt(c.source)}</span>` : ''}</td><td class="hm">${when(c.updated_at || c.created_at)}</td></tr>`; }).join('')
      }</tbody></table></div>`;
    }
    return `${banner}<div class="board" role="list" aria-label="Воронка по этапам" style="grid-template-columns:repeat(${st.length},minmax(196px,1fr))">${st.map((s) => {
      const ds = all.filter((c) => c.stage === s.id), sm = dealSum(ds);
      return `<section class="col" role="listitem" style="--top:${s.c}" aria-label="${esc(s.name)}" data-stage="${esc(s.id)}"><div class="col-h"><div class="r1"><h3>${esc(s.name)}</h3><span class="cnt num">${ds.length}</span></div><small>${ds.length ? money(sm.v, sm.cur) : 'пусто'}</small></div>
      <div class="col-list">${ds.length ? ds.map(dealCard).join('') : `<div class="empty"><span class="e-ic">${I(s.id === 'lost' ? 'check' : 'plus', 15)}</span><b>${s.id === 'lost' ? 'Отказов нет' : 'Пусто'}</b><span>${s.id === 'new' ? 'Новые заявки появятся здесь' : 'Перетащи сюда карточку'}</span></div>`}</div></section>`;
    }).join('')}</div>`;
  }, `<div class="board">${[...Array(5)].map(() => '<div class="sk" style="height:300px;border-radius:20px"></div>').join('')}</div>`);
  return `${head}<section class="tiles" data-n="4" style="--n:4">${tiles}</section>
  <div class="toolbar"><div class="seg" role="group" aria-label="Вид"><button type="button" data-dview="board" aria-pressed="${S.ui.dview === 'board'}">Доска</button><button type="button" data-dview="list" aria-pressed="${S.ui.dview === 'list'}">Список</button></div><div class="right legend">${['Telegram', 'Instagram', 'Сайт', 'Реклама', 'Рекомендация'].map((s) => `<span>${I(SRC_IC(s), 13)}${s}</span>`).join('')}</div></div>${body}`;
}

// Course leads from the bot (growth.leads): the funnel and the people, shared by Клиенты and Рост.
function leadsFunnel() {
  return need(['growth'], () => {
    const fn = D.growth?.leads?.funnel || [];
    if (!fn.length) return emptyBox('cap', 'Заявок пока нет', 'Они придут из бота курса');
    const cnt = (x) => Number(x.count) || 0, mx = Math.max(1, ...fn.map(cnt));
    return `<div class="rows">${fn.map((x, i) => `<div class="hrow"><span class="lab">${txt(x.label)}</span><span class="val num">${cnt(x)}</span><span class="track"><i style="width:${cnt(x) / mx * 100}%;--c:${PAL[i % PAL.length]};--d:${i * 70}ms"></i></span></div>`).join('')}</div>`;
  });
}
function leadsList() {
  return need(['growth'], () => {
    const people = D.growth?.leads?.leads || [];
    if (!people.length) return emptyBox('users', 'Людей пока нет', 'Заявки из бота появятся здесь');
    return `<div class="scrollbox">${people.map((l) => `<div class="lrow"><span class="ava g-${hashG(l.name || l.user)}" style="--s:32px" aria-hidden="true">${esc(initials(l.name || l.user))}</span><span class="grow"><b>${txt(l.name) || 'Без имени'}</b><small>${txt(l.user)}${l.source ? ` · ${txt(String(l.source).split('·').pop())}` : ''}</small></span>${l.stalled ? stChip('wait', 'застрял') : ''}<span class="chip gl hm">${txt(l.stageLabel || l.stage)}</span><small class="muted" style="white-space:nowrap">${when(l.lastAt || l.createdAt)}</small></div>`).join('')}</div>`;
  });
}

/* ================= Клиенты ================= */
function renderClients() {
  const all = clients(), L = D.growth?.leads;
  const counts = { all:all.length, work:openDeals().length, won:all.filter((c) => ['won', 'paid'].includes(c.stage)).length, lost:all.filter((c) => c.stage === 'lost').length };
  const list = all.filter((c) => S.ui.cf === 'all' || (S.ui.cf === 'work' ? !CLOSED.includes(c.stage) : S.ui.cf === 'won' ? ['won', 'paid'].includes(c.stage) : c.stage === 'lost'));
  const f = (id, name) => `<button class="fp" type="button" data-cf="${id}" aria-pressed="${S.ui.cf === id}">${name}<span class="num">${counts[id]}</span></button>`;
  const people = L?.leads || [];
  const paid = (L?.funnel || []).find((x) => x.stage === 'paid')?.count || 0;
  const st = stages();
  const grid = need(['crm'], () => (all.length ? `<div class="cgrid">${list.map((c, i) => {
    const s = stageOf(c.stage), k = Math.max(0, st.findIndex((x) => x.id === c.stage));
    return `<article class="gcard g-${G[i % G.length]}" data-deal="${esc(c.id)}">
      <div class="gc-top"><span class="chip">${esc(s.name)}</span><span class="gc-ic">${I(SRC_IC(c.source), 14)}</span></div>
      <div class="gc-vis">${ring(c.stage === 'lost' ? 0 : (k + 1) / Math.max(1, st.filter((x) => x.id !== 'lost').length) * 100, 'этап', `${k + 1}`)}</div>
      <div class="gc-b"><span class="chip">${c.amount ? money(Number(c.amount), c.currency || 'RUB', { short:true }) : 'без суммы'}</span><h3>${txt(c.name)}</h3><p>${txt(c.next_step || c.company) || 'Следующий шаг не задан'}</p><div class="gc-m">${txt(c.contact) || 'без контакта'} · ${when(c.updated_at || c.created_at)}</div></div>
      <button class="go" type="button" aria-label="Открыть карточку ${esc(c.name)}">${I('arrowR', 15)}</button>
    </article>`;
  }).join('') || emptyBox('clients', 'Здесь пусто', 'В этом фильтре клиентов нет')}</div>
  <section class="panel gap" style="padding:6px 8px;overflow-x:auto"><table class="tbl"><thead><tr><th>Клиент</th><th class="hm">Контакт</th><th>Этап</th><th class="r">Сумма</th><th class="hm">Заметок</th></tr></thead><tbody>${list.map((c) => { const s = stageOf(c.stage); return `<tr data-deal="${esc(c.id)}" tabindex="0"><td><b>${txt(c.name)}</b><small>${txt(c.company)}</small></td><td class="hm">${txt(c.contact)}</td><td><span class="st" style="color:${s.c};background:color-mix(in oklab,${s.c} 16%,transparent)">${esc(s.name)}</span></td><td class="r">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</td><td class="hm num">${(c.notes || []).length}</td></tr>`; }).join('')}</tbody></table></section>`
    : `<div class="banner"><span class="xi">${I('clients', 18)}</span><span><b>Клиентов пока нет</b><small>Клиент появится, как только ты добавишь сделку. Заявки на курс ниже.</small></span>${btn('Новая сделка', 'plus', 'data-act="new-deal"', true)}</div>`), skRows(2, 120));
  const funnel = leadsFunnel(), leadList = leadsList();
  return `${ph('Клиенты', D.crm ? `${all.length} в CRM · ${counts.work} в работе · ${counts.won} оплатили` : 'Клиенты и заявки', btn('Новая сделка', 'plus', 'data-act="new-deal"', true))}
  <section class="tiles" style="--n:3">
    ${tile({ lab:'Клиенты в CRM', ic:'clients', icr:true, dark:true, val: kv(['crm'], () => num(all.length)), cap: kc(['crm'], () => `${counts.work} в работе, ${counts.won} оплатили`) })}
    ${tile({ lab:'Заявки из бота', ic:'inbox', icr:true, val: kv(['growth'], () => num(people.length)), cap: kc(['growth'], () => (L?.tests ? `тестовые не считаем: ${L.tests}` : 'заявки на курс')) })}
    ${tile({ lab:'Оплатили курс', ic:'cap', icr:true, val: kv(['growth'], () => num(paid)), cap: kc(['growth'], () => (people.length ? `${Math.round(paid / people.length * 100)}% из заявок` : 'пока без оплат')) })}
  </section>
  ${all.length ? `<div class="filters" role="group" aria-label="Фильтр клиентов">${f('all', 'Все')}${f('work', 'В работе')}${f('won', 'Оплатили')}${f('lost', 'Отказ')}</div>` : ''}
  ${grid}
  <div class="sec-h" style="margin-top:18px"><h2>Заявки из бота</h2><div class="right muted" style="font-size:12px">${L?.at ? `обновлено ${when(L.at)}` : ''}</div></div>
  <div class="fin-b">
    <section class="panel"><div class="p-h"><div><h2>Воронка курса</h2><div class="sub">Сайт, бот, урок и оплата</div></div></div>${funnel}</section>
    <section class="panel"><div class="p-h"><div><h2>Люди</h2><div class="sub">Кто на каком шаге</div></div></div>${leadList}</section>
  </div>`;
}

/* ================= Задачи ================= */
const TGROUPS = [
  { id:'today', name:'Сегодня', c:'#f6b955', empty:'На сегодня пусто' },
  { id:'overdue', name:'Просрочено', c:'#ff8d8d', empty:'Просроченных нет' },
  { id:'inbox', name:'Входящие', c:'#86aaff', empty:'Входящие разобраны' },
  { id:'week', name:'На неделе', c:'#ad92ff', empty:'На неделю ничего' },
  { id:'waiting', name:'Ждёт ответа', c:'#58d6c9', empty:'Никого не ждём' },
];
function todoGroups() {
  const today = isoDay(Date.now());
  const items = (D.todos?.items || []).filter((t) => t.status !== 'done' && !S.gone.has(`t${t.id}`));
  const late = (t) => t.due && String(t.due).slice(0, 10) < today;
  const g = Object.fromEntries(TGROUPS.map((x) => [x.id, []]));
  for (const t of items) { if (S.ui.tday && String(t.due || '').slice(0, 10) !== S.ui.tday) continue; if (late(t)) g.overdue.push(t); else (g[t.status] || g.inbox).push(t); }
  return { g, items };
}
function renderTasks() {
  const c = D.todos?.counts || {};
  const now = new Date();
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const items = (D.todos?.items || []).filter((t) => t.status !== 'done');
  const days = [...Array(7)].map((_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); const k = isoDay(d); return { k, d, n: items.filter((t) => String(t.due || '').slice(0, 10) === k).length }; });
  const taskRow = (t) => `<label class="task" data-tid="${esc(t.id)}"><input class="cb" type="checkbox" data-todo="${esc(t.id)}" aria-label="Готово: ${txt(t.title)}"><span style="min-width:0"><span class="tt">${txt(t.title)}</span><span class="tm">${t.due ? `<span class="${String(t.due).slice(0, 10) < isoDay(Date.now()) ? 'down' : ''}">${I('calendar', 12)} ${dayWord(t.due)}</span>` : ''}${t.who === 'assistant' ? '<span>· помощник</span>' : ''}${t.notes ? `<span class="clamp1">· ${txt(t.notes)}</span>` : ''}</span></span></label>`;
  const cols = need(['todos'], () => {
    const { g } = todoGroups();
    return `<div class="tcols">${TGROUPS.map((x) => `<section class="col" style="--top:${x.c}" aria-label="${x.name}"><div class="col-h"><div class="r1"><h3>${x.name}</h3><span class="cnt num">${g[x.id].length}</span></div></div>
      <div class="col-list">${g[x.id].length ? g[x.id].map(taskRow).join('') : `<div class="empty"><span class="e-ic">${I('check', 15)}</span><b>${x.empty}</b>${x.id === 'today' || x.id === 'inbox' ? `<button class="btn sm" type="button" data-act="focus-todo">${I('plus', 14)}Добавить</button>` : ''}</div>`}</div></section>`).join('')}</div>`;
  }, `<div class="tcols">${[...Array(5)].map(() => '<div class="sk" style="height:260px;border-radius:20px"></div>').join('')}</div>`);
  const sched = need(['tasks'], () => {
    const ts = [...(D.tasks || [])].sort((a, b) => (b.enabled - a.enabled) || ((a.next_run || 9e15) - (b.next_run || 9e15)));
    if (!ts.length) return emptyBox('clock', 'Расписание пустое', 'Попроси Некита в боте делать что-то по расписанию');
    return `<div class="scrollbox">${ts.map((t) => { const p = (D.projects || []).find((x) => x.id === t.project_id); return `<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I('clock', 14)}</span><span class="grow"><b>${txt(t.name)}</b><small>${txt(cronHuman(t.cron))}${p ? ` · ${esc(empName(p))}` : ''}</small></span>${t.enabled ? `<small style="white-space:nowrap;color:var(--ink-2)">${t.next_run ? when(t.next_run) : ''}</small>` : stChip('free', 'на паузе')}</div>`; }).join('')}</div>`;
  });
  const dateStr = now.toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' });
  return `${ph('Задачи', D.todos ? `${dateStr[0].toUpperCase()}${dateStr.slice(1)} · сегодня ${Number(c.today) || 0}, просрочено ${Number(c.overdue) || 0}, готово за неделю ${Number(c.done) || 0}` : dateStr)}
  <form class="addbar" data-form="todo-add"><label class="vh" for="todoNew">Новая задача</label><input class="inp" id="todoNew" name="title" data-keep="todo-new" placeholder="Новая задача, например: позвонить бухгалтеру" autocomplete="off" maxlength="300"><button class="btn pri" type="submit">${I('plus', 15)}Добавить</button></form>
  <div class="week" role="group" aria-label="Неделя: задачи со сроком">${days.map(({ k, d, n }) => `<button class="day" type="button" data-day="${k}" aria-pressed="${S.ui.tday === k}"><small>${WD[d.getDay()]}${k === isoDay(now) ? ', сегодня' : ''}</small><b class="num">${d.getDate()}</b><span class="dots">${'<i></i>'.repeat(Math.min(n, 5))}</span><span class="vh">${n} задач</span></button>`).join('')}</div>
  ${S.ui.tday ? `<p class="muted" style="margin:-4px 2px 10px">Показаны задачи со сроком ${dayWord(S.ui.tday)}. <button class="linkbtn" type="button" data-day="${S.ui.tday}">Показать все</button></p>` : ''}
  ${cols}
  <section class="panel gap"><div class="p-h"><span class="p-ic">${I('clock', 12)}</span><div><h2>Расписание ИИ</h2><div class="sub">Что ИИ-сотрудники делают сами и когда</div></div></div>${sched}</section>`;
}

/* ================= Финансы ================= */
const monthKey = (ts) => isoDay(ts).slice(0, 7);
const MONTHS_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
function byMonth(items, n = 6) {
  const now = new Date(), keys = [...Array(n)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 15); return monthKey(d); });
  const inc = Object.fromEntries(keys.map((k) => [k, 0])), exp = { ...inc };
  for (const x of items || []) { const k = monthKey(x.at); if (!(k in inc)) continue; const v = toRub(x.amount, x.currency) || 0; if (x.direction === 'in') inc[k] += v; else exp[k] += v; }
  return { keys, labels: keys.map((k) => MONTHS[Number(k.slice(5)) - 1]), inc: keys.map((k) => inc[k]), exp: keys.map((k) => exp[k]) };
}
function catsRub(f) {
  const m = {};
  for (const c of f.categories || []) { const k = c.category || 'прочее'; m[k] = (m[k] || 0) + (toRub(c.total, c.currency) || 0); }
  const list = Object.entries(m).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((a, [, v]) => a + v, 0) || 1;
  return { list: list.map(([n, v], i) => ({ n, v, p: v / total * 100, c: PAL[i % PAL.length] })), total };
}
const pct = (p) => (p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`);
const curRows = (rows) => (rows || []).map((r) => r.currency);
function renderFinance() {
  const f = D.finance;
  const rd = toTs(f?.rates?.date) ? `курс ЦБ на ${dShort(toTs(f.rates.date))}` : '';
  const capOps = (rows) => { const n = countOps(rows), c = (rows || []).length; return n ? `${n} ${plural(n, 'операция', 'операции', 'операций')}${c > 1 ? `, ${c} ${plural(c, 'валюта', 'валюты', 'валют')}` : ''}` : 'операций нет'; };
  const tiles = [
    tile({ lab:'Доход за месяц', ic:'wallet', icr:true, dark:true, val: kv(['finance'], () => money(sumRub(f.incomeMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.incomeMonth)) }),
    tile({ lab:'Расходы за месяц', ic:'card', icr:true, val: kv(['finance'], () => money(sumRub(f.month), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.month)) }),
    tile({ lab:'За 7 дней', ic:'calendar', icr:true, val: kv(['finance'], () => money(sumRub(f.week), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.week)) }),
    tile({ lab:'Сегодня', ic:'clock', icr:true, val: kv(['finance'], () => money(sumRub(f.today), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.today)) }),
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
    return `<div class="sub muted" style="margin:-6px 0 10px;font-size:11.5px">Этот месяц, всего ${money(total, 'RUB', { approx:true })}</div>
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
    const its = (f.items || []).slice(0, S.ui.ops);
    if (!its.length) return emptyBox('card', 'Операций нет', 'Они появятся из писем банков и чеков');
    let lastDay = '';
    const rows = its.map((x) => {
      const k = isoDay(x.at), head = k !== lastDay ? `<div class="dayh">${dayWord(x.at)[0].toUpperCase()}${dayWord(x.at).slice(1)}</div>` : '';
      lastDay = k;
      return `${head}<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I(x.direction === 'in' ? 'up' : 'card', 13)}</span><span class="grow"><b>${txt(String(x.merchant || x.note || 'Операция').replace(/\s*\(.*\)\s*$/, ''))}</b><small>${esc(x.category || 'без категории')} · ${hm(x.at)}</small></span><span class="m ${x.direction === 'in' ? 'up' : ''}">${x.direction === 'in' ? '+' : '−'}${NB}${money(x.amount, x.currency)}</span></div>`;
    }).join('');
    return `<div class="scrollbox">${rows}</div>${(f.items || []).length > S.ui.ops ? `<button class="btn sm gap" type="button" data-act="more-ops">Показать ещё</button>` : ''}`;
  });
  return `${ph('Финансы', `${MONTHS_FULL[new Date().getMonth()]} ${new Date().getFullYear()}${rd ? ` · ${rd}` : ''} · ${S.money ? 'суммы видны, скрыть можно кнопкой с глазом' : 'суммы скрыты, показать можно кнопкой с глазом'}`)}
  <section class="tiles" data-n="4" style="--n:4">${tiles}</section>
  <div class="fin-a">
    <section class="panel"><div class="p-h"><div><h2>Доходы и расходы</h2><div class="sub">По месяцам, в рублях по курсу</div></div><div class="right legend"><span style="--c:#9a89ff"><i></i>Доходы</span><span style="--c:rgba(255,255,255,.5)"><i></i>Расходы</span></div></div>${chart}</section>
    <section class="panel"><div class="p-h"><div><h2>Счета и кошельки</h2><div class="sub">Последние остатки</div></div></div>${accs}</section>
  </div>
  <div class="fin-b">
    <section class="panel"><div class="p-h"><div><h2>Расходы по категориям</h2></div></div>${cats}</section>
    <section class="panel"><div class="p-h"><div><h2>По валютам</h2><div class="sub">Траты сегодня, за 7 дней и за месяц</div></div></div>${perCur}</section>
  </div>
  <section class="panel gap"><div class="p-h"><span class="p-ic">${I('chart', 12)}</span><div><h2>Трейдинг</h2><div class="sub">Крипто-бот на Bybit${D.trading?.lastCheck ? `, проверка ${when(D.trading.lastCheck)}` : ''}</div></div></div>${tradingBlock()}</section>
  <section class="panel gap"><div class="p-h"><div><h2>Последние операции</h2><div class="sub">По дням</div></div></div>${ops}</section>`;
}

/* ================= ИИ-сотрудники ================= */
function decsHtml() {
  const as = asked();
  if (!as.length) return `<div class="empty" style="grid-column:1/-1"><span class="e-ic">${I('check', 15)}</span><b>Все решения приняты</b><span>ИИ-сотрудники работают дальше</span></div>`;
  return as.map((a) => { const p = (D.projects || []).find((x) => x.id === a.project_id); const g = p ? empG(p, projIndex(p)) : 'amber';
    return `<div class="dq"><div class="r1">${p ? empAva(p, g, 26) : ''}<b>${p ? esc(empName(p)) : txt(a.project)}</b><span>спрашивает · ${when(a.at)}</span></div><p>${esc(scrub(clean(a.question || a.title)))}</p><div class="r2 choices">${(a.choices || []).map((c, i) => `<button class="btn sm ${i === 0 ? 'pri' : ''}" type="button" data-choice="${i}" data-ask="${esc(a.id)}">${txt(c)}</button>`).join('')}</div></div>`; }).join('');
}
function renderAI() {
  const ps = projectsSorted(), u = D.state?.usage || {};
  const week = worklog().filter((w) => w.at > Date.now() - 7 * 864e5).length;
  const wv = perDay(worklog(), 14, (w) => w.at);
  return `${ph('ИИ-сотрудники', D.projects ? `${ps.length} ${plural(ps.length, 'сотрудник', 'сотрудника', 'сотрудников')} · ${running().length} работают · ${asked().length} ${plural(asked().length, 'вопрос ждёт', 'вопроса ждут', 'вопросов ждут')} тебя` : 'Команда ИИ')}
  <section class="tiles" data-n="4" style="--n:4">
    ${tile({ lab:'Работ за неделю', ic:'check', icr:true, dark:true, val: kv(['worklog'], () => num(week)), cap:'по журналу работы' })}
    ${tile({ lab:'Ждут решения', ic:'help', icr:true, val: kv(['home'], () => num(asked().length)), cap:'ответь, и работа пойдёт дальше' })}
    ${tile({ lab:'Работают сейчас', ic:'ai', icr:true, val: kv(['state'], () => num(running().length)), cap: kc(['state'], () => (running().length ? esc(running().map((r) => r.project).join(', ')) : 'все свободны')) })}
    ${tile({ lab:'Модели сегодня', ic:'coins', icr:true, val: kv(['state'], () => money(u.cost || 0, 'USD')), cap: kc(['state'], () => `${Number(u.runs) || 0} ${plural(Number(u.runs) || 0, 'запуск', 'запуска', 'запусков')}, ${((u.tokens || 0) / 1e6).toFixed(1).replace('.', ',')} млн токенов`) })}
  </section>
  <div class="agrid">${need(['projects'], () => ps.map((p) => empCard(p)).join('') || emptyBox('ai', 'Сотрудников нет', 'Добавь проект в классическом пульте'), [...Array(5)].map(() => '<div class="sk" style="height:286px;border-radius:20px"></div>').join(''))}</div>
  <div class="ai-b">
    <section class="panel" aria-labelledby="dec-h"><div class="p-h"><span class="p-ic">${I('help', 12)}</span><h2 id="dec-h">Ждёт твоего решения</h2></div><div class="dec">${need(['home'], decsHtml, skRows(2, 120))}</div></section>
    <section class="panel"><div class="p-h"><div><h2>Сделано за 2 недели</h2><div class="sub">Записи журнала по дням</div></div></div>
      ${need(['worklog'], () => barChart({ labels: wv.keys.map((k, i) => (i % 2 ? '' : String(Number(k.slice(8))))), vals: wv.vals, now:13, h:170, label:'Работа ИИ по дням' }), '<div class="sk" style="height:170px"></div>')}</section>
  </div>`;
}

/* ================= Отчёты ================= */
function renderReports() {
  const f = D.finance, L = D.growth?.leads;
  const wv = perDay(worklog(), 14, (w) => w.at);
  const st = stages();
  const tiles = [
    tile({ lab:'Расходы за месяц', ic:'card', icr:true, dark:true, val: kv(['finance'], () => money(sumRub(f.month), 'RUB', { approx:true })), cap:'в рублях по курсу ЦБ' }),
    tile({ lab:'Работ ИИ за 14 дней', ic:'ai', icr:true, val: kv(['worklog'], () => num(wv.vals.reduce((a, b) => a + b, 0))), cap:'по журналу работы' }),
    tile({ lab:'Сделок в работе', ic:'layers', icr:true, val: kv(['crm'], () => num(openDeals().length)), cap: kc(['crm'], () => `всего в CRM ${clients().length}`) }),
    tile({ lab:'Заявок на курс', ic:'cap', icr:true, val: kv(['growth'], () => num((L?.leads || []).length)), cap: kc(['growth'], () => `оплатили ${(L?.funnel || []).find((x) => x.stage === 'paid')?.count || 0}`) }),
  ].join('');
  const spend = need(['finance'], () => { const m = byMonth(f.items, 6); return barChart({ labels:m.labels, vals:m.exp, money:true, now:5, h:236, label:'Траты по месяцам' }); }, '<div class="sk" style="height:236px"></div>');
  const ai = need(['worklog'], () => barChart({ labels: wv.keys.map((k, i) => (i % 2 ? '' : String(Number(k.slice(8))))), vals: wv.vals, now:13, h:236, label:'Работа ИИ по дням' }), '<div class="sk" style="height:236px"></div>');
  const crmF = need(['crm'], () => {
    const rows = st.map((s) => ({ s, ds: clients().filter((c) => c.stage === s.id) }));
    const mx = Math.max(1, ...rows.map((r) => r.ds.length));
    return `${clients().length ? '' : '<p class="muted" style="margin:-4px 0 10px;font-size:12px">Сделок пока нет, этапы ждут первую.</p>'}<div class="rows">${rows.map(({ s, ds }, i) => { const sm = dealSum(ds); return `<div class="hrow"><span class="lab">${esc(s.name)}</span><span class="val num">${ds.length}${ds.length ? `<small>${money(sm.v, sm.cur, { short:true })}</small>` : ''}</span><span class="track"><i style="width:${ds.length / mx * 100}%;--c:${s.c};--d:${i * 70}ms"></i></span></div>`; }).join('')}</div>`;
  });
  const lf = leadsFunnel();
  const donut = need(['finance'], () => {
    const { list } = catsRub(f);
    if (!list.length) return emptyBox('card', 'Трат пока нет', 'Категории появятся с первой тратой');
    let off = 0;
    const svg = `<div class="donut"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" stroke="rgba(255,255,255,.08)"/>${list.map((x) => { const s = `<circle cx="50" cy="50" r="40" stroke="${x.c}" pathLength="100" stroke-dasharray="${Math.max(x.p - 1.2, .5)} ${100 - x.p + 1.2}" stroke-dashoffset="${-off}"/>`; off += x.p; return s; }).join('')}</svg><div class="g-n"><b class="num">${list.length}</b><small>${plural(list.length, 'категория', 'категории', 'категорий')}</small></div></div>`;
    return `<div class="donut-w">${svg}<div class="leg">${list.slice(0, 7).map((x) => `<div><i style="--c:${x.c}"></i><span>${esc(x.n)}</span><b class="num">${pct(x.p)}</b></div>`).join('')}</div></div>`;
  });
  return `${ph('Отчёты', 'Траты, работа ИИ, сделки и заявки на курс')}
  <section class="tiles" data-n="4" style="--n:4">${tiles}</section>
  <div class="rep-a">
    <section class="panel"><div class="p-h"><div><h2>Траты по месяцам</h2><div class="sub">В рублях по курсу ЦБ, полгода</div></div><div class="right"><span class="p-ic">${I('reports', 12)}</span></div></div>${spend}</section>
    <section class="panel"><div class="p-h"><div><h2>Работа ИИ</h2><div class="sub">Записи журнала по дням, 14 дней</div></div></div>${ai}</section>
  </div>
  <div class="rep-b">
    <section class="panel"><div class="p-h"><div><h2>Воронка сделок</h2><div class="sub">Сколько сделок на каждом этапе</div></div></div>${crmF}</section>
    <section class="panel"><div class="p-h"><div><h2>Заявки на курс</h2><div class="sub">Воронка бота</div></div></div>${lf}</section>
    <section class="panel"><div class="p-h"><div><h2>Траты по категориям</h2><div class="sub">Доля за месяц</div></div></div>${donut}</section>
  </div>`;
}

/* ================= Ещё: the list of secondary sections ================= */
const MORE = [
  ['clients', 'CRM и заявки из бота'], ['finance', 'Траты, доходы, остатки и трейдинг'], ['reports', 'Графики за период'],
  ['memory', 'Что ИИ знает о тебе, поиск по истории'], ['people', 'Входящие, люди и чаты'], ['growth', 'Соцсети, посты и заявки на курс'], ['system', 'Подключения, расход и журнал'],
];
function renderMore() {
  const st = D.state;
  const bad = st ? lampsList(st).filter(([k]) => k === 'bad').length : 0;
  const badge = { system: st ? (bad ? `<span class="st bad">${bad} ${plural(bad, 'проблема', 'проблемы', 'проблем')}</span>` : '<span class="st ok">всё в порядке</span>') : '' };
  return `${ph('Ещё', 'Остальные разделы пульта')}
  <section class="panel"><div class="links">${MORE.map(([k, s]) => `<button class="lk" type="button" data-nav="${k}" style="text-align:left;font:inherit">${I(SECTIONS[k].ic, 18)}<span style="min-width:0"><b>${SECTIONS[k].t}</b><small>${s}</small></span>${badge[k] || ''}${I('chevR', 15)}</button>`).join('')}</div></section>`;
}

/* ================= Память ================= */
function renderMemory() {
  const m = D.memory, notes = (m?.notes || []).filter((n) => !n.replaced_by), types = m?.types || {};
  const list = notes.filter((n) => S.ui.mtype === 'all' || n.type === S.ui.mtype).sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  const counts = { all: notes.length }; notes.forEach((n) => { counts[n.type] = (counts[n.type] || 0) + 1; });
  const f = (id, name) => `<button class="fp" type="button" data-mtype="${esc(id)}" aria-pressed="${S.ui.mtype === id}">${esc(name)}<span class="num">${counts[id] || 0}</span></button>`;
  const rec = S.recall;
  const recall = rec ? `<section class="panel" style="margin-bottom:12px"><div class="p-h"><div><h2>Нашлось по «${esc(rec.q)}»</h2><div class="sub">Заметки, переписка, письма и сессии</div></div><div class="right"><button class="pill-sm" type="button" data-act="recall-clear">${I('x', 12)}Скрыть</button></div></div>${
    rec.busy ? skRows(3, 50) : rec.err ? errBox(['recall'], rec.err).replace('data-retry="recall"', 'data-act="recall-again"') : rec.items.length ? `<div class="scrollbox">${rec.items.map((r) => `<button class="lrow ci" type="button" data-recall="${esc(r.ref)}" style="border-radius:0"><span class="p-ic" style="width:30px;height:30px">${I(r.kind === 'memory' ? 'brain' : r.kind === 'mail' ? 'inbox' : r.kind === 'session' ? 'ai' : 'chat', 13)}</span><span class="grow"><b>${txt(r.title || r.chat)}</b><small>${esc(r.kindName || r.kind)}${r.who ? ` · ${esc(r.who)}` : ''} · ${when(r.at)}</small><small style="white-space:normal" class="clamp2">${txt(r.snip)}</small></span></button>`).join('')}</div>` : emptyBox('search', 'Ничего не нашлось', 'Попробуй другие слова')}</section>` : '';
  return `${ph('Память', m ? `${notes.length} ${plural(notes.length, 'заметка', 'заметки', 'заметок')} · ${Number(m.stats?.total) || 0} записей в поиске` : 'Что ИИ знает о тебе')}
  <section class="tiles" data-n="4" style="--n:4">
    ${tile({ lab:'Заметки', ic:'brain', icr:true, dark:true, val: kv(['memory'], () => num(notes.length)), cap: kc(['memory'], () => `ещё ${(m.notes || []).length - notes.length} в архиве`) })}
    ${tile({ lab:'Правила работы', ic:'check', icr:true, val: kv(['memory'], () => num(counts.feedback || 0)), cap: kc(['memory'], () => `${notes.filter((n) => n.always).length} всегда в голове`) })}
    ${tile({ lab:'Записей в поиске', ic:'layers', icr:true, val: kv(['memory'], () => num(m.stats?.total)), cap:'сессии, чаты, письма' })}
    ${tile({ lab:'Сообщений Telegram', ic:'send', icr:true, val: kv(['memory'], () => num(m.stats?.tgMessages)), cap: kc(['memory'], () => `из ${Number(m.stats?.tgChats) || 0} чатов`) })}
  </section>
  <form class="addbar" data-form="recall" role="search"><label class="vh" for="recallQ">Поиск по памяти и истории</label><input class="inp" id="recallQ" name="q" data-keep="recall-q" placeholder="Найти в памяти и переписке, например: цена курса" autocomplete="off" maxlength="200"><button class="btn pri" type="submit">${I('search', 15)}Найти</button></form>
  ${recall}
  ${m ? `<div class="filters" role="group" aria-label="Тип заметок">${f('all', 'Все')}${Object.entries(types).map(([k, v]) => f(k, clean(v))).join('')}</div>` : ''}
  <section class="panel">${need(['memory'], () => (list.length ? `<div class="scrollbox" style="max-height:none">${list.slice(0, S.ui.notes).map((n) => `<button class="lrow ci" type="button" data-note="${esc(n.name)}" style="border-radius:0"><span class="p-ic" style="width:30px;height:30px">${I(n.type === 'feedback' ? 'check' : n.type === 'people' ? 'users' : n.type === 'project' ? 'briefcase' : n.type === 'reference' ? 'link' : 'brain', 13)}</span><span class="grow"><b>${txt(n.title || n.name)}</b><small>${txt(n.description)}</small></span>${n.always ? '<span class="chip gl hm">всегда</span>' : ''}<small class="muted" style="white-space:nowrap">${n.updated ? dayWord(n.updated) : ''}</small></button>`).join('')}</div>${list.length > S.ui.notes ? `<button class="btn sm gap" type="button" data-act="more-notes">Показать ещё ${Math.min(30, list.length - S.ui.notes)}</button>` : ''}` : emptyBox('brain', 'Заметок нет', 'Некит сам запоминает важное из разговоров')), skRows(6, 50))}</section>`;
}

/* ================= Люди и сообщения ================= */
const MODE = { ask:['wait', 'спрашивает тебя'], auto:['ok', 'отвечает сам'], ignore:['free', 'не трогает'] };
const isMail = (x) => x.source === 'mail' || String(x.chat_id || '').startsWith('mail:');
function inboxCard(i) {
  let meta = {}; try { meta = typeof i.meta === 'string' ? JSON.parse(i.meta || '{}') : i.meta || {}; } catch { /* old row */ }
  // A suggested reply that names a sum is not put in the box while sums are hidden. The data-keep
  // name changes with the eye, so turning it on brings the draft in instead of the kept empty text.
  const draft = String(i.draft || ''), hideDraft = !S.money && draft.search(MONEY_RE) >= 0;
  const subject = meta.subject || '';
  const body = clean(subject && String(i.text || '').startsWith(subject) ? String(i.text).slice(subject.length) : i.text, true);
  return `<article class="dq" style="margin-bottom:8px"><div class="r1"><span class="ava g-${hashG(i.name || i.chat_id)}" style="--s:26px" aria-hidden="true">${esc(initials(i.name || i.chat_id))}</span><b class="clamp1">${txt(i.name || i.chat_id)}</b><span>${isMail(i) ? 'письмо · ' : ''}${when(i.created_at)}</span></div>
    ${subject ? `<b style="font-size:12.5px">${txt(subject)}</b>` : ''}<p class="clamp2" style="-webkit-line-clamp:4">${esc(scrub(body)) || 'Без текста'}</p>
    <form class="form" data-form="reply" data-id="${esc(i.id)}"><label class="vh" for="rp${esc(i.id)}">Ответ</label><textarea class="inp" id="rp${esc(i.id)}" name="text" data-keep="rp-${esc(i.id)}${hideDraft ? '-h' : ''}" placeholder="${hideDraft ? 'Черновик с суммой скрыт, включи глаз, чтобы его увидеть' : isMail(i) ? 'Ответ письмом, в той же цепочке' : 'Ответ от твоего имени'}" style="min-height:64px">${hideDraft ? '' : esc(draft)}</textarea>
    <div class="r2"><button class="btn pri sm" type="submit">${I('send', 14)}Ответить</button><button class="btn sm" type="button" data-ignore="${esc(i.id)}">${I('x', 14)}Пропустить</button></div></form></article>`;
}
function renderPeople() {
  const inbox = Array.isArray(D.inbox) ? D.inbox.filter((i) => !S.gone.has(`i${i.id}`)) : [];
  const cts = Array.isArray(D.contacts) ? D.contacts : [];
  const people = cts.filter((c) => !isMail(c)), mails = cts.filter(isMail);
  const tgIn = inbox.filter((i) => !isMail(i)), mailIn = inbox.filter(isMail);
  const cRow = (c) => { const [k, lab] = MODE[c.mode] || ['free', c.mode || '']; const p = (D.projects || []).find((x) => x.id === c.project_id);
    return `<div class="lrow"><span class="ava g-${hashG(c.name || c.chat_id)}" style="--s:32px" aria-hidden="true">${esc(initials(c.name || c.username || '?'))}</span><span class="grow"><b>${txt(c.name || c.username || c.chat_id)}</b><small>${c.username && !isMail(c) ? `@${txt(c.username)}` : isMail(c) ? txt(c.username) : String(c.chat_id).startsWith('-') ? 'группа' : 'чат'}${p ? ` · ${esc(empName(p))}` : ''}</small></span>${stChip(k, lab)}<small class="muted hm" style="white-space:nowrap">${when(c.updated_at)}</small></div>`; };
  const inboxHtml = need(['inbox'], () => (inbox.length ? `${tgIn.map(inboxCard).join('')}${mailIn.length ? `<details class="fold"${tgIn.length ? '' : ' open'}><summary>Письма · ${mailIn.length}</summary>${mailIn.map(inboxCard).join('')}</details>` : ''}` : emptyBox('inbox', 'Входящих нет', 'Новые сообщения из Telegram и почты появятся здесь')), skRows(2, 120));
  const ctsHtml = need(['contacts'], () => (cts.length ? `${people.map(cRow).join('')}${mails.length ? `<details class="fold"><summary>Рассылки и письма · ${mails.length}</summary>${mails.map(cRow).join('')}</details>` : ''}` : emptyBox('users', 'Людей пока нет', 'Они появятся, когда тебе напишут')), skRows(6, 44));
  return `${ph('Люди и сообщения', D.contacts ? `${inbox.length} ${plural(inbox.length, 'сообщение ждёт', 'сообщения ждут', 'сообщений ждут')} · ${people.length} людей и чатов` : 'Входящие и контакты')}
  <section class="tiles" style="--n:3">
    ${tile({ lab:'Входящие', ic:'inbox', icr:true, dark:true, val: kv(['inbox'], () => num(inbox.length)), cap: kc(['inbox'], () => (inbox.length ? `из них писем ${mailIn.length}` : 'всё разобрано')) })}
    ${tile({ lab:'Люди и чаты', ic:'users', icr:true, val: kv(['contacts'], () => num(people.length)), cap: kc(['contacts'], () => `${people.filter((c) => c.mode === 'auto').length} с автоответом`) })}
    ${tile({ lab:'Рассылки и письма', ic:'doc', icr:true, val: kv(['contacts'], () => num(mails.length)), cap:'отправители писем' })}
  </section>
  <div class="fin-b">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('inbox', 12)}</span><div><h2>Ждут ответа</h2><div class="sub">Telegram сначала, письма ниже</div></div></div>${inboxHtml}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Люди</h2><div class="sub">Как ИИ ведёт каждый чат</div></div></div><div class="scrollbox">${ctsHtml}</div></section>
  </div>`;
}

/* ================= Рост и соцсети ================= */
const NET = { instagram:['Instagram', 'camera'], youtube:['YouTube', 'chart'], threads:['Threads', 'chat'], telegram:['Telegram', 'send'], tiktok:['TikTok', 'megaphone'], linkedin:['LinkedIn', 'briefcase'], facebook:['Facebook', 'users'] };
const POST_ST = { draft:['free', 'черновик'], scheduled:['wait', 'по плану'], published:['ok', 'вышел'], failed:['bad', 'не вышел'], metricool_draft:['free', 'черновик'] };
function renderGrowth() {
  const rep = D.social?.report, nets = (rep?.networks || []).filter((n) => n.followers != null);
  const posts = (D.content?.posts || []).filter((p) => p.status !== 'published').sort((a, b) => (toTs(a.scheduled_at) || 9e15) - (toTs(b.scheduled_at) || 9e15) || (b.created_at || 0) - (a.created_at || 0));
  const netTiles = need(['social'], () => (nets.length ? nets.map((n) => { const [name, ic] = NET[n.network] || [n.network, 'chart']; const ch = n.followers_change == null ? null : Number(n.followers_change) || 0; return tile({ lab:name, ic, icr:true, val: num(n.followers), cap: ch == null ? 'прирост не посчитан' : ch > 0 ? `<span class="up">+${ch}</span> за неделю` : ch < 0 ? `<span class="down">${ch}</span> за неделю` : 'без изменений за неделю' }); }).join('') : emptyBox('chart', 'Сводки пока нет', 'Она соберётся по расписанию')), [...Array(4)].map(() => '<div class="sk" style="height:92px;border-radius:16px"></div>').join(''));
  const summary = need(['social'], () => (rep ? `<p style="font-size:13px;line-height:1.55;color:var(--ink-2)">${txt(rep.summary)}</p>${(rep.advice || []).length ? `<ul class="tl" style="margin-top:14px;padding-left:18px">${rep.advice.map((a) => `<li>${txt(typeof a === 'string' ? a : a.text || a.title)}</li>`).join('')}</ul>` : ''}` : emptyBox('doc', 'Сводки пока нет', 'Некит соберёт её утром')));
  const postsHtml = need(['content'], () => (posts.length ? `<div class="scrollbox">${posts.slice(0, S.ui.posts).map((p) => { const [k, lab] = POST_ST[p.status] || ['free', p.status]; const [nn] = NET[p.network] || [p.network];
    return `<div class="lrow" style="align-items:flex-start"><span class="p-ic" style="width:30px;height:30px;margin-top:2px">${I((NET[p.network] || [0, 'doc'])[1], 13)}</span><span class="grow"><b>${esc(nn)}${p.topic ? ` · ${txt(p.topic)}` : ''}</b><small style="white-space:normal" class="clamp2">${txt(p.text)}</small><small>${p.scheduled_at ? `${p.status === 'failed' ? 'должен был выйти' : 'выйдет'} ${when(p.scheduled_at)}` : `создан ${when(p.created_at)}`}</small>${p.status === 'failed' && p.error ? `<small class="down">${txt(p.error)}</small>` : ''}</span><span style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">${stChip(k, lab)}<button class="btn sm" type="button" data-publish="${esc(p.id)}">${I('send', 13)}Опубликовать</button></span></div>`; }).join('')}</div>${posts.length > S.ui.posts ? `<button class="btn sm gap" type="button" data-act="more-posts">Показать ещё</button>` : ''}` : emptyBox('doc', 'Черновиков нет', 'Попроси Некита написать посты на неделю')));
  return `${ph('Рост и соцсети', rep?.period ? `Неделя ${esc(rep.period)}` : 'Соцсети, посты и заявки на курс')}
  <section class="tiles" style="--n:${Math.max(3, Math.min(5, nets.length || 4))}">${netTiles}</section>
  <div class="fin-a">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('chart', 12)}</span><div><h2>Итоги недели</h2><div class="sub">${rep?.generated_at ? `собрано ${when(rep.generated_at)}` : 'Сводка по соцсетям'}</div></div></div>${summary}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('cap', 12)}</span><div><h2>Заявки на курс</h2><div class="sub">Воронка бота</div></div></div>${leadsFunnel()}</section>
  </div>
  <div class="fin-b">
    <section class="panel"><div class="p-h"><div><h2>Посты</h2><div class="sub">Черновики и запланированные</div></div><div class="right"><span class="cnt num">${posts.length}</span></div></div>${postsHtml}</section>
    <section class="panel"><div class="p-h"><div><h2>Люди из бота</h2><div class="sub">Кто на каком шаге</div></div></div>${leadsList()}</section>
  </div>`;
}

/* ================= Система ================= */
function lampsList(st) {
  const L = [];
  const lim = st.claude?.limitUntil && st.claude.limitUntil > Date.now();
  L.push([st.authError ? 'bad' : lim || st.claude?.breaker ? 'wait' : 'ok', 'Claude', st.authError ? 'нужен вход' : lim ? `лимит до ${hm(st.claude.limitUntil)}` : st.claude?.breaker ? 'пауза после ошибки' : txt(st.model?.name) || 'работает']);
  if (st.paused) L.push(['wait', 'Автоматика', 'на паузе']);
  L.push([st.telegram?.client === 'connected' ? 'ok' : st.telegram?.enabled ? 'bad' : 'free', 'Telegram', esc(st.telegram?.account || st.telegram?.client || 'выключен')]);
  L.push([st.bot?.status === 'running' ? 'ok' : 'bad', 'Бот', st.bot?.username ? `@${esc(st.bot.username)}` : esc(st.bot?.status || '')]);
  if (st.mail) L.push([st.mail.error ? 'bad' : st.mail.status === 'running' ? 'ok' : 'free', 'Почта', st.mail.error ? 'ошибка' : st.mail.lastCheck ? `проверена ${when(st.mail.lastCheck)}` : esc(st.mail.status || '')]);
  if (st.voice) L.push([st.voice.status === 'running' ? 'ok' : 'free', 'Голос', st.voice.status === 'running' ? 'работает' : 'выключен']);
  const BR = { apple:'Apple', computer:'Компьютер', chrome:'Chrome', jev:'Jev', cua:'Cua' };
  for (const [k, b] of Object.entries(st.bridges || {})) L.push([b.up ? 'ok' : 'bad', `Мост ${BR[k] || txt(k)}`, b.up ? 'на связи' : `нет связи${b.downSince ? ` с ${when(b.downSince)}` : ''}`]);
  if (st.tunnel) L.push([['static', 'running', 'up'].includes(st.tunnel.status) ? 'ok' : 'wait', 'Доступ снаружи', st.tunnel.status === 'static' ? 'постоянный адрес' : esc(st.tunnel.status || '')]);
  return L;
}
const LOG_K = { system:'система', run:'сессия', tool:'инструмент', cron:'расписание', telegram:'Telegram', error:'ошибка', mail:'почта' };
function renderSystem() {
  const st = D.state, u = st?.usage || {};
  const lamps = need(['state'], () => `<div class="lamps">${lampsList(st).map(([k, n, s]) => `<div class="lamp ${k}"><i aria-hidden="true"></i><span style="min-width:0"><b>${n}</b><small class="clamp1">${s}</small></span><span class="vh">${k === 'ok' ? 'в порядке' : k === 'bad' ? 'проблема' : 'внимание'}</span></div>`).join('')}</div>`, skRows(4, 48));
  const log = need(['log'], () => { const rows = (Array.isArray(D.log) ? D.log : []).slice(0, 30); return rows.length ? `<div class="scrollbox">${rows.map((l) => `<div class="lrow"><small class="num" style="width:44px;flex:none">${hm(l.created_at)}</small><span class="chip gl" style="flex:none">${LOG_K[l.kind] || txt(l.kind)}</span><span class="grow"><b style="font-weight:500;white-space:normal" class="clamp2">${txt(l.message) || '…'}</b></span></div>`).join('')}</div>` : emptyBox('doc', 'Журнал пуст', 'Здесь будут события мейнфрейма'); }, skRows(8, 34));
  const action = st ? (st.paused ? btn('Включить', 'refresh', 'data-act="resume"', true) : btn('Остановить всё', 'stop', 'data-act="stop-all"')) : '';
  return `${ph('Система', st?.tunnel?.url ? `Мейнфрейм на ${esc(st.tunnel.url.replace(/^https?:\/\//, ''))}` : 'Мейнфрейм и подключения', action)}
  <section class="tiles" data-n="4" style="--n:4">
    ${tile({ lab:'Запусков сегодня', ic:'ai', icr:true, dark:true, val: kv(['state'], () => num(u.runs)), cap: kc(['state'], () => `${running().length} работают сейчас`) })}
    ${tile({ lab:'Токенов', ic:'layers', icr:true, val: kv(['state'], () => `<span class="num">${((u.tokens || 0) / 1e6).toFixed(1).replace('.', ',')}${NB}млн</span>`), cap: kc(['state'], () => `ответы: ${Math.round((u.out || 0) / 1000)}${NB}тыс.`) })}
    ${tile({ lab:'Стоимость сегодня', ic:'coins', icr:true, val: kv(['state'], () => money(u.cost || 0, 'USD')), cap:'по ценам API' })}
    ${tile({ lab:'Модель', ic:'settings', icr:true, val: kv(['state'], () => `<span style="font-size:17px">${txt(st.model?.name) || 'не указано'}</span>`), cap: kc(['state'], () => esc(st.model?.main || '')) })}
  </section>
  <div class="more-a">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('settings', 12)}</span><div><h2>Подключения</h2><div class="sub">Что работает прямо сейчас</div></div></div>${lamps}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('history', 12)}</span><div><h2>Журнал</h2><div class="sub">Последние 30 событий</div></div></div>${log}</section>
  </div>`;
}

/* ================= Трейдинг (a block inside Финансы) ================= */
function tradingBlock() {
  return need(['trading'], () => {
    const t = D.trading, tot = t.totals || {}, open = t.open || [];
    if (!t.hasKeys && !tot.n) return emptyBox('chart', 'Бот не подключён', 'Ключи Bybit не заданы');
    const usd = (v) => money(v, 'USD');
    return `<div class="accs" style="margin-bottom:12px">
      <div class="acc"><div class="r1"><span class="p-ic">${I('wallet', 12)}</span>Баланс ${t.settings?.mode === 'demo' ? '<span class="chip gl">демо</span>' : ''}</div><div class="big">${t.balance ? usd(t.balance.total) : 'не указано'}</div><small>${(t.balance?.coins || []).map((c) => esc(c.coin)).join(', ') || 'монет нет'}</small></div>
      <div class="acc"><div class="r1"><span class="p-ic">${I('chart', 12)}</span>Итог сделок</div><div class="big">${usd(tot.pnl || 0)}</div><small>${Number(tot.n) || 0} ${plural(Number(tot.n) || 0, 'сделка', 'сделки', 'сделок')}, в плюс ${Number(tot.wins) || 0}${tot.n ? ` (${Math.round((Number(tot.wins) || 0) / tot.n * 100)}%)` : ''}</small></div>
    </div>
    ${open.length ? open.map((o) => `<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I('chart', 13)}</span><span class="grow"><b>${esc(o.symbol)}</b><small>${esc(t.strategyNames?.[o.strategy] || o.strategy || '')} · открыта ${when(o.opened_at)}</small></span><span class="m">${usd(o.cost || 0)}</span></div>`).join('') : `<p class="muted" style="font-size:12.5px">Открытых позиций нет${t.nextCheck ? `, следующая проверка ${when(t.nextCheck)}` : ''}.</p>`}`;
  }, skRows(2, 70));
}

// Telegram's own confirm inside the Mini App (some clients ignore window.confirm there).
function ask(text) {
  if (inTG && tg.showConfirm) return new Promise((r) => tg.showConfirm(text, (ok) => r(Boolean(ok))));
  return Promise.resolve(window.confirm(text));
}
async function runRecall(q) {
  const mine = { q, busy:true, items:[] };
  S.recall = mine; render({ calm:true });
  let next;
  try { const items = await api(`/api/recall?q=${encodeURIComponent(q)}`); next = { q, items: Array.isArray(items) ? items : [] }; }
  catch (e) { next = { q, items:[], err: e instanceof AuthError ? 'Нет доступа' : e.message }; }
  if (S.recall !== mine) return; // a newer search (or «Скрыть») won
  S.recall = next;
  if (S.route === 'memory') render({ calm:true });
}
// A search hit: memory notes open from the loaded notes, the rest through /api/recall/open.
async function openRecall(ref) {
  const mem = /^mem:(.+?)(?:\.md)?$/.exec(ref);
  if (mem && (D.memory?.notes || []).some((n) => n.name === mem[1])) return openDrawer({ type:'note', id: mem[1] });
  openDrawer({ type:'doc', ref, busy:true });
  try { const d = await api(`/api/recall/open?ref=${encodeURIComponent(ref)}`); if (S.drawer?.ref === ref) { S.drawer = { type:'doc', ref, doc:d }; renderDrawer(); } }
  catch (e) { if (S.drawer?.ref === ref) { S.drawer = { type:'doc', ref, err:e.message }; renderDrawer(); } }
}
function noteDrawer(name) {
  const n = (D.memory?.notes || []).find((x) => x.name === name); if (!n) return '';
  const types = D.memory?.types || {};
  return `<aside class="drawer g-purple" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('brain', 12)}${esc(types[n.type] || n.type || 'Заметка')}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(n.title || n.name)}</h2><p>${txt(n.description)}</p>
      <div class="acts">${n.always ? '<span class="chip">всегда в голове</span>' : ''}${n.updated ? `<span class="chip">обновлена ${dayWord(n.updated)}</span>` : ''}</div></div>
    <div class="dr-body"><div class="prose">${txtLines(n.body) || '<span class="muted">Текста нет</span>'}</div></div>
  </aside>`;
}
function docDrawer(d) {
  const doc = d.doc;
  return `<aside class="drawer g-teal" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('search', 12)}${esc(doc?.kindName || doc?.kind || 'Из истории')}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${doc ? txt(doc.title || doc.chat) : 'Открываю…'}</h2><p>${doc ? `${esc(doc.who || '')}${doc.at ? ` · ${when(doc.at)}` : ''}` : ''}</p></div>
    <div class="dr-body">${d.err ? `<div class="err" style="margin-top:14px"><span class="e-ic">${I('alert', 15)}</span><b>Не открылось</b><span>${esc(d.err)}</span></div>` : doc ? `<div class="prose">${txtLines(doc.body || doc.text || doc.snip)}</div>` : skRows(5, 30)}</div>
  </aside>`;
}
async function loadPast(id) {
  S.past[id] = { busy:true }; renderDrawer();
  try { S.past[id] = await api(`/api/projects/${id}/past?limit=60`); }
  catch (e) { S.past[id] = { err: e.message }; }
  renderDrawer();
}

/* ================= Drawers ================= */
// Focus goes back to the control that opened the drawer. The page may have been re-rendered meanwhile,
// so the control is remembered by its data attributes, not as a DOM node.
let lastFocus = null;
function openDrawer(d) {
  if (!S.drawer) { const el = document.activeElement; lastFocus = { el, sel: focusSel(el) }; }
  S.drawer = d; renderDrawer(true);
  if (inTG) try { tg.BackButton?.show(); } catch { /* old client */ }
}
function closeDrawer() {
  if (!S.drawer) return;
  S.drawer = null; $('#drawerHost').innerHTML = '';
  if (inTG) try { tg.BackButton?.hide(); } catch { /* old client */ }
  const f = lastFocus; lastFocus = null;
  const el = f?.el?.isConnected ? f.el : f?.sel ? document.querySelector(f.sel) : null;
  (el || $('#page')).focus?.({ preventScroll:true });
}
function renderDrawer(first = false) {
  const host = $('#drawerHost');
  if (!S.drawer) { host.innerHTML = ''; return; }
  const kept = keepInputs(host);
  const d = S.drawer;
  let html;
  try { html = d.type === 'deal' ? dealDrawer(d.id) : d.type === 'proj' ? projDrawer(d.id) : d.type === 'note' ? noteDrawer(d.id) : d.type === 'doc' ? docDrawer(d) : newDealDrawer(); }
  catch { html = ''; }
  if (!html) { closeDrawer(); return; }
  host.innerHTML = `<div class="scrim" data-close></div>${html}`;
  if (!first) { host.querySelector('.drawer').style.animation = 'none'; host.querySelector('.scrim').style.animation = 'none'; }
  restoreInputs(host, kept);
  markBusy(host);
  const chat = host.querySelector('#chatBody'); if (chat && (first || S.drawer.stick)) chat.scrollTop = chat.scrollHeight;
  if (first) (host.querySelector('[data-autofocus]') || host.querySelector('.drawer [data-close]'))?.focus();
}
function dealDrawer(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return '';
  const s = stageOf(c.stage), g = G[clients().indexOf(c) % G.length];
  const tgUser = /^@?[a-z0-9_]{4,}$/i.test(String(c.contact || '').trim()) && !/^\+?\d+$/.test(c.contact) ? String(c.contact).trim().replace(/^@/, '') : null;
  const notes = [...(c.notes || [])].sort((a, b) => (toTs(b.at) || 0) - (toTs(a.at) || 0));
  return `<aside class="drawer g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="chip">${I(SRC_IC(c.source), 12)}${esc(s.name)}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(c.name)}</h2>
      <p>${[c.company, c.contact].filter(Boolean).map(txt).join(' · ') || 'Контакт не указан'}</p>
      <div class="acts">${tgUser ? `<a class="btn" href="https://t.me/${encodeURIComponent(tgUser)}" target="_blank" rel="noopener">${I('send', 15)}Написать</a>` : ''}<span class="btn" style="cursor:default">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'без суммы'}</span></div>
    </div>
    <div class="dr-body">
      <section class="dr-s"><h3>Этап</h3><div class="stgs" role="group" aria-label="Перенести на этап">${stages().map((x) => `<button type="button" data-stage-set="${esc(x.id)}" data-id="${esc(c.id)}" aria-pressed="${x.id === c.stage}">${esc(x.name)}</button>`).join('')}</div></section>
      <section class="dr-s"><h3>Детали</h3><div class="kv">
        <span class="k">${I('users', 14)}Контакт</span><span>${txt(c.contact) || 'не указано'}</span>
        <span class="k">${I('briefcase', 14)}Компания</span><span>${txt(c.company) || 'не указано'}</span>
        <span class="k">${I('wallet', 14)}Сумма</span><span>${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</span>
        <span class="k">${I(SRC_IC(c.source), 14)}Источник</span><span>${txt(c.source) || 'не указано'}</span>
        <span class="k">${I('calendar', 14)}Следующий шаг</span><span>${txt(c.next_step) || 'не указано'}${c.next_at ? `, ${dayWord(c.next_at)}` : ''}</span>
        <span class="k">${I('clock', 14)}Создана</span><span>${when(c.created_at) || 'не указано'}</span>
      </div></section>
      <section class="dr-s"><h3>Заметки · ${notes.length}</h3>
        <form class="form" data-form="note" data-id="${esc(c.id)}" style="margin-bottom:14px"><label class="vh" for="noteNew">Новая заметка</label><textarea class="inp" id="noteNew" name="text" data-keep="note-${esc(c.id)}" placeholder="Что было на созвоне, о чём договорились" required maxlength="2000"></textarea><div><button class="btn pri sm" type="submit">${I('plus', 14)}Сохранить заметку</button></div></form>
        ${notes.length ? `<ul class="tl">${notes.map((n) => `<li><small>${when(n.at)}</small>${txtLines(n.text)}</li>`).join('')}</ul>` : '<p class="muted" style="font-size:12.5px">Заметок пока нет.</p>'}
      </section>
    </div>
  </aside>`;
}
function newDealDrawer() {
  const st = stages();
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('deals', 12)}Сделки</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div><h2 id="dr-t">Новая сделка</h2><p>Обязательно только имя. Остальное можно дописать потом.</p></div>
    <div class="dr-body"><form class="form" data-form="deal" style="padding-top:14px">
      <label class="fld">Имя или название*<input class="inp" name="name" required maxlength="200" data-keep="nd-name" data-autofocus autocomplete="off"></label>
      <div class="two"><label class="fld">Компания<input class="inp" name="company" maxlength="200" data-keep="nd-company"></label><label class="fld">Контакт<input class="inp" name="contact" maxlength="200" placeholder="@telegram или телефон" data-keep="nd-contact"></label></div>
      <div class="two"><label class="fld">Этап<select class="inp" name="stage">${st.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><label class="fld">Источник<input class="inp" name="source" list="srcs" maxlength="100" data-keep="nd-source"><datalist id="srcs"><option>Telegram</option><option>Instagram</option><option>Сайт</option><option>Реклама</option><option>Рекомендация</option></datalist></label></div>
      <div class="two"><label class="fld">Сумма<input class="inp" name="amount" type="number" min="0" step="any" inputmode="decimal" data-keep="nd-amount"></label><label class="fld">Валюта<select class="inp" name="currency">${['RUB', 'USD', 'EUR', 'VND', 'USDT'].map((c) => `<option>${c}</option>`).join('')}</select></label></div>
      <label class="fld">Следующий шаг<input class="inp" name="next_step" maxlength="300" placeholder="Например: созвон, отправить КП" data-keep="nd-next"></label>
      <label class="fld">Когда<input class="inp" name="next_at" type="date" data-keep="nd-at"></label>
      <div style="display:flex;gap:8px;margin-top:6px"><button class="btn pri" type="submit">${I('plus', 15)}Добавить сделку</button><button class="btn" type="button" data-close>Отмена</button></div>
    </form></div>
  </aside>`;
}
function projDrawer(id) {
  const p = (D.projects || []).find((x) => x.id === Number(id)); if (!p) return '';
  const g = empG(p, projIndex(p)), [k, lab] = empStatus(p);
  const run = running().find((r) => r.project_id === p.id);
  const tl = S.tl[p.id], past = S.past[p.id];
  const pastHtml = !past ? `<button class="btn sm" type="button" data-past="${esc(p.id)}" style="margin-bottom:10px">${I('history', 14)}Показать раньше</button>`
    : past.busy ? skRows(2, 50) : past.err ? `<p class="muted" style="font-size:12px">Раньше: ${esc(past.err)}</p>`
      : (past.items || []).length ? `<div class="sep-l">Раньше в этой сессии</div>${past.items.map((m) => bubble(m.role === 'user' ? 'me' : 'ai', m.text)).join('')}<div class="sep-l">Дальше из мейнфрейма</div>` : '<p class="muted" style="font-size:12px;margin-bottom:8px">Раньше ничего не было.</p>';
  const hist = tl ? (tl.length ? pastHtml + tl.map(runHtml).join('') : emptyBox('history', 'Переписка пустая', 'Дай задачу ниже, и здесь появится работа'))
    : S.tlErr[p.id] ? errBox(['tl'], S.tlErr[p.id]).replace('data-retry="tl"', `data-tl="${esc(p.id)}"`) : skRows(4, 60);
  return `<aside class="drawer g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1">${stChip(k, lab)}<button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <div style="display:flex;align-items:center;gap:12px;margin-top:18px">${empAva(p, g, 44)}<h2 id="dr-t" style="margin:0">${esc(empName(p))}</h2></div>
      <p class="clamp2">${isNekit(p) ? 'Главный помощник. ' : ''}${txt(p.description) || 'ИИ-сотрудник'}</p>
      <div class="acts">${btn('Дать задачу', 'send', 'data-act="focus-msg"', true)}${run ? btn('Остановить', 'stop', `data-stop="${esc(run.id)}"`) : ''}</div>
    </div>
    <div class="dr-body chat" id="chatBody">${hist}</div>
    <form class="dr-send" data-form="msg" data-id="${esc(p.id)}"><label class="vh" for="pmsg">Задача для ${esc(empName(p))}</label><textarea class="inp" id="pmsg" name="prompt" data-keep="pm-${esc(p.id)}" required maxlength="8000" rows="2" placeholder="Что сделать? Например: собери итоги недели"></textarea><button class="btn pri" type="submit" aria-label="Отправить">${I('send', 16)}</button></form>
  </aside>`;
}
const RUN_ST = { done:['ok', 'готово'], error:['bad', 'ошибка'], running:['ok', 'работает'], queued:['wait', 'в очереди'], stopped:['free', 'остановлено'] };
const ORIGIN = { ui:'из пульта', bot:'из бота', cron:'по расписанию', inbox:'из Telegram' };
function bubble(who, text, id) {
  const a = who === 'me' ? scrub(runTitle(text)) : scrub(clean(text, true));
  if (!a) return '';
  const long = a.length > 700;
  return `<div class="bub ${who}"><div class="${long ? 'cut' : ''}" ${id ? `id="${id}"` : ''}>${esc(a)}</div>${long && id ? `<button class="linkbtn" type="button" data-expand="${id}">Показать полностью</button>` : ''}</div>`;
}
function runHtml(r) {
  const texts = (r.events || []).filter((e) => e.kind === 'text');
  const live = ['running', 'queued'].includes(r.status);
  const answer = live ? '' : r.result || texts[texts.length - 1]?.content || '';
  const err = (r.events || []).filter((e) => e.kind === 'error').pop()?.content;
  const [k, lab] = RUN_ST[r.status] || ['free', r.status];
  return `<div class="run"><div class="r1">${stChip(k, lab)}<span>${ORIGIN[r.origin] || ''}</span><span>· ${when(r.started_at)}</span></div>
    ${bubble('me', r.prompt)}${answer ? bubble('ai', answer, `ans${r.id}`) : live ? '<div class="bub ai muted">Работает над этим…</div>' : ''}
    ${r.status === 'error' && err ? `<div class="bub ai" style="color:var(--bad)">${txt(err)}</div>` : ''}</div>`;
}
async function loadTimeline(id) {
  delete S.tlErr[id];
  const had = Boolean(S.tl[id]), cb = $('#chatBody');
  const atEnd = cb ? cb.scrollHeight - cb.scrollTop - cb.clientHeight < 80 : true;
  const n = (seq[`tl${id}`] = (seq[`tl${id}`] || 0) + 1);
  try { const tl = await api(`/api/projects/${id}/timeline`); if (n !== seq[`tl${id}`]) return; S.tl[id] = Array.isArray(tl) ? tl : []; }
  catch (e) { if (n !== seq[`tl${id}`]) return; if (!(e instanceof AuthError)) S.tlErr[id] = e.message; }
  if (S.drawer?.type === 'proj' && S.drawer.id === id) {
    renderDrawer();
    const c = $('#chatBody'); if (c && (!had || atEnd)) c.scrollTop = c.scrollHeight;
  }
}
function openProject(id) { id = Number(id); openDrawer({ type:'proj', id }); loadTimeline(id); }

/* ================= Render ================= */
const SECTIONS = {
  home:{ t:'Обзор', ic:'home', r:renderHome },
  deals:{ t:'Сделки', ic:'deals', r:renderDeals },
  clients:{ t:'Клиенты', ic:'clients', r:renderClients },
  tasks:{ t:'Задачи', ic:'tasks', r:renderTasks },
  finance:{ t:'Финансы', ic:'finance', r:renderFinance },
  ai:{ t:'ИИ-сотрудники', ic:'ai', r:renderAI },
  reports:{ t:'Отчёты', ic:'reports', r:renderReports },
  more:{ t:'Ещё', ic:'grid', r:renderMore },
  memory:{ t:'Память', ic:'brain', r:renderMemory },
  people:{ t:'Люди и сообщения', ic:'users', r:renderPeople },
  growth:{ t:'Рост и соцсети', ic:'chart', r:renderGrowth },
  system:{ t:'Система', ic:'settings', r:renderSystem },
};
const EXTRA = ['memory', 'people', 'growth', 'system'];
const MOBILE_TABS = ['home', 'deals', 'tasks', 'ai', 'more'];
// A focused control, found again after a re-render by its data attributes.
const FOCUS_ATTR = /^(id|data-(deal|proj|nav|act|ask|choice|hero|stage-set|id|day|cf|dview|mtype|note|recall|retry|todo|ignore|publish|stop|past|tl|close|expand|form))$/;
function focusSel(el) {
  if (!el || el === document.body || el.id === 'page') return null;
  const a = [...el.attributes].filter((x) => FOCUS_ATTR.test(x.name));
  return a.length ? `${el.tagName.toLowerCase()}${a.map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('')}` : null;
}
// Where an element sits under root (child indexes), to find its twin in freshly rendered HTML.
const pathOf = (el, root) => { const p = []; for (; el && el !== root; el = el.parentElement) p.unshift([...el.parentElement.children].indexOf(el)); return p; };
const atPath = (p, root) => p.reduce((n, i) => n?.children[i], root);
// Everything a re-render must not lose: input values, caret and focus (by data-keep), the focused
// button, scroll inside lists and boards, and which folds are open.
function keepInputs(root) {
  const out = { inputs:{}, scroll:[], folds:[], focus:null };
  root.querySelectorAll('[data-keep]').forEach((el) => { out.inputs[el.dataset.keep] = { v: el.value, f: el === document.activeElement, s: el.selectionStart, e: el.selectionEnd }; });
  root.querySelectorAll('*').forEach((el) => { if (el.scrollTop || el.scrollLeft) out.scroll.push([pathOf(el, root), el.className, el.scrollTop, el.scrollLeft]); });
  root.querySelectorAll('details').forEach((el) => out.folds.push([pathOf(el, root), el.open]));
  const a = document.activeElement;
  if (a && root.contains(a) && !a.dataset.keep) out.focus = focusSel(a);
  return out;
}
function restoreInputs(root, kept) {
  root.querySelectorAll('[data-keep]').forEach((el) => {
    const k = kept.inputs[el.dataset.keep]; if (!k) return;
    el.value = k.v;
    if (k.f) { el.focus({ preventScroll:true }); try { el.setSelectionRange(k.s, k.e); } catch { /* number inputs */ } }
  });
  for (const [p, open] of kept.folds) { const el = atPath(p, root); if (el?.tagName === 'DETAILS') el.open = open; }
  for (const [p, cls, t, l] of kept.scroll) { const el = atPath(p, root); if (el && el.className === cls) { el.scrollTop = t; el.scrollLeft = l; } }
  if (kept.focus) { try { root.querySelector(kept.focus)?.focus({ preventScroll:true }); } catch { /* selector from odd data */ } }
}
function render({ calm = false } = {}) {
  const page = $('#page'), sc = $('#scroll'), top = sc.scrollTop;
  // A calm re-render keeps what the old DOM had; a section switch starts clean.
  const kept = calm ? keepInputs(page) : { inputs:{}, scroll:[], folds:[], focus:null };
  page.classList.toggle('calm', calm);
  // A surprise in the data must not leave a blank page: the section shows its error state instead.
  try { page.innerHTML = SECTIONS[S.route].r(); }
  catch { page.innerHTML = `${ph(SECTIONS[S.route].t, '')}${errBox(NEEDS[S.route], 'Не получилось показать раздел')}`; }
  restoreInputs(page, kept);
  markBusy(page);
  if (calm) sc.scrollTop = top;
  topbar();
}
function topbar() {
  const n = asked().length, bell = $('#bell');
  bell.classList.toggle('has', n > 0);
  bell.setAttribute('aria-label', n ? `${n} ${plural(n, 'вопрос ждёт', 'вопроса ждут', 'вопросов ждут')} тебя` : 'Новых вопросов нет');
  bell.title = bell.getAttribute('aria-label');
  if (D.state?.owner) $('#ownerName').textContent = D.state.owner;
}
function setRoute(s, focus) {
  if (!SECTIONS[s]) s = 'home';
  const changed = s !== S.route;
  S.route = s;
  closeDrawer();
  render();
  const page = $('#page');
  if (changed) { page.classList.remove('in'); void page.offsetWidth; page.classList.add('in'); }
  document.querySelectorAll('[data-nav]').forEach((b) => (b.dataset.nav === s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const moreTab = $('#tabbar [data-nav="more"]');
  if (moreTab && !MOBILE_TABS.includes(s)) moreTab.setAttribute('aria-current', 'page');
  $('#scroll').scrollTop = 0;
  document.title = `${SECTIONS[s].t} · Пульт Кая`;
  if (focus) page.focus({ preventScroll:true });
  const keys = NEEDS[s];
  load(keys).then(() => { if (S.route === s) render({ calm:true }); });
}
const go = (s) => { if (location.hash.slice(1) === s) setRoute(s, true); else location.hash = s; };

/* ================= Live updates ================= */
let evTimer = null; const evKeys = new Set(); let evRun = false;
function onEvent(e) {
  if (!e || !e.type) return;
  (EV_KEYS[e.type] || []).forEach((k) => evKeys.add(k));
  if (e.type === 'run' || e.type === 'run_event') evRun = true;
  clearTimeout(evTimer);
  evTimer = setTimeout(async () => {
    // Only what the open section (and an open drawer) shows is refetched.
    const dr = S.drawer?.type === 'deal' ? ['crm'] : S.drawer?.type === 'proj' ? ['projects', 'state'] : S.drawer?.type === 'note' ? ['memory'] : [];
    const keys = [...evKeys].filter((k) => NEEDS[S.route].includes(k) || dr.includes(k)); evKeys.clear();
    const tlId = evRun && S.drawer?.type === 'proj' ? S.drawer.id : null; evRun = false;
    if (keys.length) { await load(keys); render({ calm:true }); if (S.drawer && S.drawer.type !== 'proj') renderDrawer(); }
    if (tlId) loadTimeline(tlId);
    else if (keys.includes('projects') && S.drawer?.type === 'proj') renderDrawer();
  }, 400);
}
function stream() {
  // A streamed fetch, not EventSource: the server wants the x-mf-client header (and inside Telegram
  // the init data header) on every API call, and EventSource cannot send headers.
  (async () => {
    for (;;) {
      if (S.authShown) return; // signed out: the sign-in screen reloads the page after login
      try {
        const res = await fetch('/api/events', { headers: headers(), credentials:'same-origin' });
        if (res.status === 401 || res.status === 403) { showLogin(); return; }
        if (!res.ok) throw new Error(String(res.status));
        const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream:true });
          const parts = buf.split('\n\n'); buf = parts.pop();
          for (const p of parts) if (p.startsWith('data:')) { try { onEvent(JSON.parse(p.slice(5))); } catch { /* skip */ } }
        }
      } catch { /* reconnect */ }
      await new Promise((r) => setTimeout(r, 3000));
    }
  })();
}

/* ================= Sign-in ================= */
function showLogin() {
  if (S.authShown) return; S.authShown = true;
  closeDrawer();
  $('#scroll').style.visibility = 'hidden'; $('#tabbar').style.visibility = 'hidden'; $('#rail').style.visibility = 'hidden';
  $('#loginHost').innerHTML = `<div class="login"><div class="login-card" role="dialog" aria-labelledby="lg-t">
    <div class="logo" aria-hidden="true">К</div>
    <h1 id="lg-t">Вход в пульт</h1>
    <p>Нажми кнопку, и Некит спросит тебя в Telegram, пустить ли этот браузер</p>
    <button class="btn pri" type="button" id="loginBtn">${I('send', 16)}Войти через Telegram</button>
    <div class="stat" id="loginStat" role="status" aria-live="polite"></div>
  </div></div>`;
  $('#loginBtn').addEventListener('click', login);
  $('#loginBtn').focus();
}
let pollTimer = null;
async function login() {
  const b = $('#loginBtn'), st = $('#loginStat');
  b.disabled = true; st.textContent = 'Отправляю запрос…';
  clearTimeout(pollTimer);
  try {
    const r = await fetch('/api/login-request', { method:'POST', headers: headers(true), body:'{}', credentials:'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) throw new Error(j.error || 'Не получилось отправить запрос');
    st.textContent = 'Открой Telegram и подтверди вход';
    const until = Date.now() + 10 * 60000;
    const poll = async () => {
      if (Date.now() > until) { st.textContent = 'Время вышло, нажми ещё раз'; b.disabled = false; return; }
      try {
        const p = await (await fetch(`/api/login-poll?id=${encodeURIComponent(j.id)}`, { headers: headers(), credentials:'same-origin' })).json();
        if (p.ok) { location.replace('/'); return; }
        if (p.expired) { st.textContent = 'Время вышло, нажми ещё раз'; b.disabled = false; return; }
      } catch { /* try again */ }
      pollTimer = setTimeout(poll, 2000);
    };
    pollTimer = setTimeout(poll, 2000);
  } catch (e) { st.textContent = e.message; b.disabled = false; }
}

/* ================= Small UI ================= */
let tt;
function toast(msg, isError = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), isError ? 4000 : 2600);
  if (inTG) try { tg.HapticFeedback?.notificationOccurred?.(isError ? 'error' : 'success'); } catch { /* old client */ }
}
function setEye(on, rerender = true) {
  S.money = on; LS.set('mf_money', on ? '1' : '0');
  const e = $('#eye');
  e.setAttribute('aria-pressed', on);
  e.setAttribute('aria-label', on ? 'Скрыть суммы' : 'Показать суммы');
  e.title = on ? 'Скрыть суммы' : 'Показать суммы';
  e.innerHTML = I(on ? 'eye' : 'eyeoff', 17);
  if (rerender) { render({ calm:true }); renderDrawer(); }
}
function buildNav() {
  const keys = ['home', 'deals', 'clients', 'tasks', 'finance', 'ai', 'reports'];
  $('#rail').innerHTML = `<span class="logo" aria-hidden="true">К</span>${keys.map((k) => `<button class="rbtn" type="button" data-nav="${k}" aria-label="${SECTIONS[k].t}">${I(SECTIONS[k].ic, 18)}<span class="tip" aria-hidden="true">${SECTIONS[k].t}</span></button>`).join('')}<span class="sep"></span>${EXTRA.map((k) => `<button class="rbtn" type="button" data-nav="${k}" aria-label="${SECTIONS[k].t}">${I(SECTIONS[k].ic, 18)}<span class="tip" aria-hidden="true">${SECTIONS[k].t}</span></button>`).join('')}`;
  $('#tabs').innerHTML = keys.map((k) => `<button class="tab" type="button" data-nav="${k}">${SECTIONS[k].t}</button>`).join('');
  $('#tabbar').innerHTML = MOBILE_TABS.map((k) => `<button class="tb" type="button" data-nav="${k}">${I(SECTIONS[k].ic, 20)}<span>${k === 'ai' ? 'ИИ' : SECTIONS[k].t}</span></button>`).join('');
  $('#bell').innerHTML = I('bell', 17);
}
// Search across deals, AI employees, tasks and course leads that are loaded.
function search(q) {
  const box = $('#sres'), inp = $('#q');
  q = q.trim().toLowerCase();
  if (!q) { box.classList.remove('on'); inp.setAttribute('aria-expanded', 'false'); return; }
  const has = (...xs) => xs.join(' ').toLowerCase().includes(q);
  const cs = clients().filter((c) => has(c.name, c.company, c.contact)).slice(0, 4);
  const ps = (D.projects || []).filter((p) => has(empName(p), p.name, p.description)).slice(0, 4);
  const ts = (D.todos?.items || []).filter((t) => t.status !== 'done' && has(t.title)).slice(0, 3);
  const ls = (D.growth?.leads?.leads || []).filter((l) => has(l.name, l.user)).slice(0, 3);
  const row = (attr, ic, b, s) => `<button type="button" role="option" ${attr}><span class="p-ic" style="width:28px;height:28px">${I(ic, 13)}</span><span style="min-width:0"><b class="clamp1" style="display:block">${b}</b><small class="clamp1">${s}</small></span></button>`;
  const html = [
    ...cs.map((c) => row(`data-deal="${esc(c.id)}"`, 'deals', txt(c.name), `${esc(stageOf(c.stage).name)}${c.company ? ` · ${txt(c.company)}` : ''}`)),
    ...ps.map((p) => row(`data-proj="${esc(p.id)}"`, 'ai', esc(empName(p)), txt(p.description) || 'ИИ-сотрудник')),
    ...ts.map((t) => row('data-nav="tasks"', 'tasks', txt(t.title), `задача${t.due ? ` · ${dayWord(t.due)}` : ''}`)),
    ...ls.map((l) => row('data-nav="clients"', 'cap', txt(l.name || l.user), `заявка на курс · ${txt(l.stageLabel)}`)),
  ].join('');
  box.innerHTML = html || '<div class="empty" style="border:0;padding:12px">Ничего не нашлось. Попробуй имя клиента или сотрудника.</div>';
  box.classList.add('on'); inp.setAttribute('aria-expanded', 'true');
}

/* ================= Events ================= */
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!t.closest('.search')) $('#sres').classList.remove('on');
  if (t.closest('[data-close]')) return closeDrawer();
  if (t.closest('#eye')) { setEye(!S.money); toast(S.money ? 'Суммы показаны' : 'Суммы скрыты'); return; }
  if (t.closest('#bell')) { if (asked().length) { S.ui.hero = 0; go('home'); } else toast('Новых вопросов нет'); return; }
  const nav = t.closest('[data-nav]'); if (nav) { e.preventDefault(); $('#sres').classList.remove('on'); return go(nav.dataset.nav); }
  const retry = t.closest('[data-retry]'); if (retry) { const keys = retry.dataset.retry.split(',').filter((k) => EP[k]); keys.forEach((k) => { delete S.err[k]; delete S.data[k]; }); render({ calm:true }); await load(keys); return render({ calm:true }); }
  const tlr = t.closest('[data-tl]'); if (tlr) { delete S.tlErr[tlr.dataset.tl]; renderDrawer(); return loadTimeline(Number(tlr.dataset.tl)); }
  const hn = t.closest('[data-hero]'); if (hn) { const n = asked().length || 1; S.ui.hero = (S.ui.hero + Number(hn.dataset.hero) + n) % n; return render({ calm:true }); }
  const ch = t.closest('[data-choice]'); if (ch) {
    const a = asked().find((x) => String(x.id) === ch.dataset.ask); if (!a) return;
    const choice = a.choices[Number(ch.dataset.choice)];
    // One answer per question: every choice button of this question waits for the server.
    return once(`[data-ask="${CSS.escape(ch.dataset.ask)}"]`, () => act(() => api(`/api/projects/${a.project_id}/message`, { method:'POST', body:{ prompt: choice } }), 'Отправил', [], () => { S.gone.add(`a${a.id}`); S.ui.hero = 0; render({ calm:true }); }));
  }
  const stop = t.closest('[data-stop]'); if (stop) { const id = stop.dataset.stop; return once(`[data-stop="${CSS.escape(id)}"]`, () => act(() => api(`/api/runs/${id}/stop`, { method:'POST' }), 'Остановил', ['state', 'home', 'projects'])); }
  const ex = t.closest('[data-expand]'); if (ex) { document.getElementById(ex.dataset.expand)?.classList.remove('cut'); ex.remove(); return; }
  const ss = t.closest('[data-stage-set]'); if (ss) return changeStage(ss.dataset.id, ss.dataset.stageSet);
  const pr = t.closest('[data-proj]'); if (pr) { $('#sres').classList.remove('on'); return openProject(pr.dataset.proj); }
  const dl = t.closest('[data-deal]'); if (dl) { $('#sres').classList.remove('on'); return openDrawer({ type:'deal', id: dl.dataset.deal }); }
  const a = t.closest('[data-act]');
  if (a) {
    const k = a.dataset.act;
    if (k === 'new-deal') { if (!D.crm) await load(['crm']); return openDrawer({ type:'new' }); }
    if (k === 'focus-todo') return $('#todoNew')?.focus();
    if (k === 'focus-msg') return $('#pmsg')?.focus();
    if (k === 'more-ops') { S.ui.ops += 40; return render({ calm:true }); }
    if (k === 'more-notes') { S.ui.notes += 30; return render({ calm:true }); }
    if (k === 'more-posts') { S.ui.posts += 20; return render({ calm:true }); }
    if (k === 'recall-clear') { S.recall = null; return render({ calm:true }); }
    if (k === 'recall-again' && S.recall) return runRecall(S.recall.q);
    if (k === 'stop-all') { if (await ask('Остановить все сессии и поставить автоматику на паузу?')) await once('[data-act="stop-all"]', () => act(() => api('/api/stop-all', { method:'POST' }), 'Всё остановлено', ['state', 'home', 'projects'])); return; }
    if (k === 'resume') return once('[data-act="resume"]', () => act(() => api('/api/resume', { method:'POST' }), 'Автоматика включена', ['state']));
  }
  const mt = t.closest('[data-mtype]'); if (mt) { S.ui.mtype = mt.dataset.mtype; return render({ calm:true }); }
  const nt = t.closest('[data-note]'); if (nt) return openDrawer({ type:'note', id: nt.dataset.note });
  const rc = t.closest('[data-recall]'); if (rc) return openRecall(rc.dataset.recall);
  const ig = t.closest('[data-ignore]'); if (ig) { const id = ig.dataset.ignore; return once(`[data-ignore="${CSS.escape(id)}"]`, () => act(() => api(`/api/inbox/${id}/ignore`, { method:'POST' }), 'Пропустил', [], () => { S.gone.add(`i${id}`); render({ calm:true }); })); }
  const pb = t.closest('[data-publish]'); if (pb) {
    const id = pb.dataset.publish, sel = `[data-publish="${CSS.escape(id)}"]`;
    if (inflight.has(sel) || !(await ask('Опубликовать этот пост сейчас?'))) return;
    return once(sel, () => act(() => api(`/api/content/posts/${id}/publish`, { method:'POST' }), 'Отправил в публикацию', ['content']));
  }
  const pm = t.closest('[data-past]'); if (pm) return loadPast(Number(pm.dataset.past));
  const cf = t.closest('[data-cf]'); if (cf) { S.ui.cf = cf.dataset.cf; return render({ calm:true }); }
  const dv = t.closest('[data-dview]'); if (dv) { S.ui.dview = dv.dataset.dview; return render({ calm:true }); }
  const dy = t.closest('[data-day]'); if (dy) { S.ui.tday = S.ui.tday === dy.dataset.day ? null : dy.dataset.day; return render({ calm:true }); }
});
// Optimistic: the card moves at once and goes back if the server says no. One move per deal at a time.
function changeStage(id, stage) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c || c.stage === stage) return null;
  return once(`[data-stage-set][data-id="${CSS.escape(String(id))}"]`, async () => {
    const prev = c.stage; c.stage = stage; render({ calm:true }); renderDrawer();
    const ok = await act(() => api(`/api/crm/${id}`, { method:'POST', body:{ stage } }), `Перенёс в «${stageOf(stage).name}»`);
    if (!ok) { c.stage = prev; render({ calm:true }); renderDrawer(); }
  });
}
document.addEventListener('change', (e) => {
  const cb = e.target.closest('.cb[data-todo]'); if (!cb) return;
  const id = cb.dataset.todo;
  if (!cb.checked) { cb.checked = true; return; } // a done task cannot be unticked here
  cb.closest('.task')?.classList.add('done');
  once(`[data-todo="${CSS.escape(id)}"]`, () => act(() => api(`/api/todos/${id}/done`, { method:'POST' }), 'Готово', [], () => { S.gone.add(`t${id}`); setTimeout(() => render({ calm:true }), 350); }))
    .then((ok) => { if (!ok) { const live = document.querySelector(`.cb[data-todo="${CSS.escape(id)}"]`); if (live) { live.checked = false; live.closest('.task')?.classList.remove('done'); } } });
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f).entries());
  const kind = f.dataset.form, id = f.dataset.id || '';
  const str = (v) => String(v || '').trim();
  if (kind === 'recall') { const q = str(fd.q); if (q) runRecall(q); return; }
  // The form can be re-rendered while the request runs: clear the live inputs by their data-keep names.
  const keepNames = [...f.querySelectorAll('[data-keep]')].map((el) => el.dataset.keep);
  const clear = () => keepNames.forEach((k) => document.querySelectorAll(`[data-keep="${CSS.escape(k)}"]`).forEach((el) => { el.value = ''; }));
  const sel = `form[data-form="${kind}"]${id ? `[data-id="${CSS.escape(id)}"]` : ''} [type="submit"]`;
  await once(sel, async () => {
    if (kind === 'todo-add') {
      const title = str(fd.title); if (!title) return;
      if (await act(() => api('/api/todos', { method:'POST', body:{ title } }), 'Записал', ['todos'], clear)) $('#todoNew')?.focus();
    } else if (kind === 'msg') {
      const prompt = str(fd.prompt); if (!prompt) return;
      await act(() => api(`/api/projects/${id}/message`, { method:'POST', body:{ prompt } }), 'Отправил', [], () => { clear(); loadTimeline(Number(id)); });
    } else if (kind === 'reply') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/inbox/${id}/reply`, { method:'POST', body:{ text } }), 'Ответ отправлен', [], () => { S.gone.add(`i${id}`); render({ calm:true }); });
    } else if (kind === 'note') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/crm/${id}/note`, { method:'POST', body:{ text } }), 'Заметка сохранена', ['crm'], clear);
    } else if (kind === 'deal') {
      const amount = fd.amount === '' || fd.amount == null ? null : Number(fd.amount);
      const body = { name: str(fd.name), company: str(fd.company), contact: str(fd.contact), stage: fd.stage, amount: Number.isFinite(amount) ? amount : null, currency: fd.currency || 'RUB', source: str(fd.source), next_step: str(fd.next_step), next_at: fd.next_at ? Date.parse(`${fd.next_at}T10:00`) : null };
      if (!body.name) return;
      await act(() => api('/api/crm', { method:'POST', body }), 'Сделка добавлена', ['crm'], () => { clear(); closeDrawer(); });
    }
  });
});
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') { closeDrawer(); $('#sres').classList.remove('on'); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-deal][tabindex], [role="button"][data-deal]') && !e.target.matches('button')) { e.preventDefault(); openDrawer({ type:'deal', id: e.target.dataset.deal }); }
  if (e.key === 'Tab') {
    const dr = $('.drawer'); if (!dr) return;
    const f = [...dr.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => x.getClientRects().length); if (!f.length) return;
    // Focus that slipped out of the open drawer (a re-render, a click on the scrim) is pulled back in.
    if (!dr.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); return; }
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
});
// Drag a deal card onto another stage column (desktop); on the phone the drawer's stage buttons do it.
document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.dc[data-deal]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.deal); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); });
document.addEventListener('dragend', (e) => { e.target.closest?.('.dc')?.classList.remove('dragging'); document.querySelectorAll('.col.over').forEach((x) => x.classList.remove('over')); });
document.addEventListener('dragover', (e) => { const col = e.target.closest?.('.col[data-stage]'); if (!col) return; e.preventDefault(); document.querySelectorAll('.col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
document.addEventListener('drop', (e) => { const col = e.target.closest?.('.col[data-stage]'); if (!col) return; e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); if (id) changeStage(id, col.dataset.stage); });
$('#q').addEventListener('input', (e) => search(e.target.value));
$('#q').addEventListener('focus', () => { const miss = ['crm', 'projects', 'todos'].filter((k) => !S.data[k]); if (miss.length) load(miss).then(() => search($('#q').value)); });
window.addEventListener('hashchange', () => setRoute(location.hash.slice(1) || 'home', true));

/* Grain over the background so it reads as a photo */
(function noise() {
  const c = $('#noise'), s = 180; c.width = s; c.height = s;
  const x = c.getContext('2d'), d = x.createImageData(s, s);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  c.style.width = '100%'; c.style.height = '100%';
  c.style.background = `url(${c.toDataURL()})`; c.width = 1; c.height = 1;
})();

/* ================= Start ================= */
// Telegram's Back button (and Android's back) closes an open drawer instead of the Mini App.
if (inTG) try { tg.BackButton?.onClick(() => closeDrawer()); } catch { /* old client */ }
import('/spark.js').catch(() => { /* the cat is optional */ });
buildNav();
setEye(S.money, false);
setRoute(location.hash.slice(1) || 'home');
stream();
