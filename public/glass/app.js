// Пульт «стекло»: Kai's dashboard on live mainframe data.
// One vanilla module, no build step. Sections render to strings from S.data; a live event stream
// refetches only what the open section needs and re-renders it quietly (scroll and inputs kept).

/* ================= Team: which AI employee leads which place =================
   Every project from /api/projects is an AI employee. Projects are matched by name (case does not
   matter). A project that is not listed here lives on Главная only. Edit freely. */
// name: the project in the mainframe; nick: what Kai calls the agent; role and job: the line under the name
// (Kai 28.11.2026: «всем агентам нужны имена, а подзаголовок должен показывать, за что ответственен»).
const TEAM = {
  marketing: [
    { name:'Соцсети', nick:'Лиза', role:'СММщик', job:'посты в Threads, LinkedIn и Instagram' },
    { name:'Видео', nick:'Марк', role:'Видеомонтажёр', job:'рилсы и рекламные ролики, на Mac' },
    { name:'Реклама', nick:'Тимур', role:'Таргетолог', job:'реклама в Meta и заявки с неё' },
    { name:'Сайты', nick:'Артём', role:'Разработчик', job:'everydayagent.app и блог' },
  ],
  crm: [
    { name:'Входящие', nick:'Макс', role:'Продажник', job:'заявки и переписка с клиентами' },
    { name:'Задачи', nick:'Аня', role:'Секретарь', job:'дела, календарь и 3 главных дела утром' },
    { name:'Ева', nick:'Ева', role:'Бот Everyday Agent', job:'отвечает клиентам бизнеса' },
  ],
  finance: [
    { name:'Деньги', nick:'Вера', role:'Бухгалтер', job:'траты, доходы и счета' },
    { name:'Трейдинг', nick:'Лев', role:'Трейдер', job:'крипто-бот на Bybit' },
  ],
  other: [
    { name:'Сводки', nick:'Соня', role:'Аналитик', job:'утренняя и вечерняя сводка' },
  ],
};
const NEKIT_JOB = 'Главный помощник: задачи из бота, расписание и память';
const DEPT_NAMES = { marketing:'Маркетинг', crm:'Продажи', finance:'Деньги', other:'Аналитика и другое' };
// Projects are work, not employees: they live in «Проекты» (Kai 28.11.2026: «убери из команды проекты»).
const PROJECTS = [
  { name:'Весь проект', title:'VERDEECT', about:'SaaS для компаний: чат с ИИ, нейросотрудники, Диск, биллинг' },
  { name:'mainframe', title:'Мейнфрейм', about:'Код самого мейнфрейма, бота и пульта' },
  { name:'Структура курсов B2C и B2B', title:'Структура курсов', about:'Курсы B2C и B2B, архив' },
];
// «Мейнфрейм» runs Некит's scheduled tasks: its work shows under Некит.
const HIDDEN = ['Мейнфрейм'];
// The project that makes videos from the «Видео» form.
const VIDEO_PROJECT = 'Видео';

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
  down:'<path d="M7 7l10 10M17 9v8H9"/>',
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
  film:'<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4"/>',
  download:'<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>',
  dots:'<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>',
  bulb:'<path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3.5z"/>',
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
// Where a bot lead came from, in words (no button ids, no utm tails).
function srcName(v) {
  const t = String(v || '').split('·').pop().replace(/\butm_[a-z]+=[^\s&·]*&?/gi, '').trim();
  if (/hero/i.test(t)) return 'с главной сайта';
  if (/dock|menu|меню/i.test(t)) return 'из меню сайта';
  if (/^кнопка\s+/i.test(t)) return 'с сайта';
  return t.replace(/[?&]+$/, '').trim();
}
// A card statement line like «GRAB* A-A3UUODX» or «FACEBK *LXG7QD» becomes a readable name.
function merchantName(v) {
  const t = String(v || '').replace(/\s*\(.*\)\s*$/, '').trim();
  if (/^FACEBK|^FB\s*\*|^META\s*\*/i.test(t)) return 'Реклама Meta';
  if (/^GOOGLE\s*\*/i.test(t)) return 'Google';
  if (/^APPLE\.COM/i.test(t)) return 'Apple';
  const head = t.includes('*') ? t.split('*')[0].trim() : t;
  const out = head || t;
  return /^[A-Z0-9 .&'-]+$/.test(out) && out.length > 3 ? out.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : out;
}
const cap1 = (t) => { t = String(t || ''); return t ? t[0].toUpperCase() + t.slice(1) : t; };
// Post topics carry the source stats and link («По мотивам «…» (31173 просм., ×1.1): https://…»).
const topicName = (t) => clean(String(t || '').replace(/\s*\([^)]*просм[^)]*\)/gi, '').replace(/:?\s*https?:\/\/\S+/g, '')).replace(/[:\s]+$/, '');
// A prompt that is a shell command (a check of the tools) is service work, not a task to show.
const isCmd = (t) => /^\s*(node|npm|npx|ffprobe|ffmpeg|ls|cd|git|python3?|uv|which|echo|cat|ssh|hostname)\b[^\n]*(;|\||&&|-v|--version)/i.test(String(t || ''));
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
const hbars = (vals) => { const mx = Math.max(1, ...vals); return `<div class="hbars" aria-hidden="true">${vals.map((v, i) => `<i style="height:${Math.max(10, v / mx * 100)}%;--d:${i * 45}ms"></i>`).join('')}</div>`; };
// Bar chart in the mockup's style. money: true hides the y axis values like any sum.
function barChart({ labels, vals, vals2, money: isMoney, now, h = 220, label, tips }) {
  const tipOf = (i) => `${tips?.[i] || labels[i] || ''}: ${isMoney ? money(vals[i], 'RUB', { approx:true }) : num(vals[i])}${vals2 ? `, расходы ${isMoney ? money(vals2[i], 'RUB', { approx:true }) : num(vals2[i])}` : ''}`.replace(/<[^>]+>/g, '');
  const mx = Math.max(1, ...vals, ...(vals2 || []));
  const step = isMoney ? mx / 3 : Math.max(1, Math.ceil(mx / 3));
  const ticks = [3, 2, 1, 0].map((k) => k * step);
  const top = ticks[0] || 1;
  return `<div class="chart" style="height:${h}px" role="img" aria-label="${esc(label || '')}"><div class="yax">${ticks.map((v) => `<span class="num">${isMoney ? axMoney(v) : Math.round(v)}</span>`).join('')}</div><div class="plot"><div class="gridl">${'<i></i>'.repeat(4)}</div><div class="cols">${labels.map((m, i) => `<div class="bc" data-tip="${esc(tipOf(i))}"><div class="bw"><div class="bar ${vals2 ? 'inc' : ''}" style="height:${vals[i] / top * 100}%;--d:${i * 40}ms"></div>${vals2 ? `<div class="bar exp" style="height:${vals2[i] / top * 100}%;--d:${i * 40 + 30}ms"></div>` : ''}</div><span class="xl ${i === now ? 'now' : ''}">${esc(m)}</span></div>`).join('')}</div></div></div>`;
}
function perDay(items, days, getTs) {
  const keys = [...Array(days)].map((_, i) => isoDay(Date.now() - (days - 1 - i) * 864e5));
  const c = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const x of items || []) { const t = getTs(x); if (t) { const k = isoDay(t); if (k in c) c[k]++; } }
  return { keys, vals: keys.map((k) => c[k]) };
}

const curRows = (rows) => (rows || []).map((r) => r.currency);

/* ================= State ================= */
const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const S = {
  route:'home', data:{}, err:{}, busy:{}, money: LS.get('mf_money') === '1',
  ui:{ hero:0, dview:'board', tday:null, ops:40, mtype:'all', posts:12, notes:30, ideas:8, ideaSrc:'all', smmNet:'all', smmSt:'all', qadd:'todo',
    // Calendar state per place: Дела show meetings, deals and tasks (publications one tap away), the plan only publications.
    cal:{
      crm:{ view:'month', at:null, layers:{ meet:true, deal:true, todo:true, post:false, ai:false } },
      plan:{ view:'month', at:null, layers:{ post:true, ai:true } },
    },
    inb:{ ch:'all', st:'all', promo:false } },
  recall:null, past:{}, photos:{}, drawer:null, tl:{}, tlErr:{}, gone:new Set(), authShown:false, menu:null,
};
const EP = { rivals:'/api/content/insights?part=rivals', home:'/api/home', state:'/api/state', crm:'/api/crm', todos:'/api/todos', finance:'/api/finance', worklog:'/api/worklog', projects:'/api/projects', growth:'/api/growth', tasks:'/api/tasks', trading:'/api/trading', memory:'/api/memory', inbox:'/api/inbox', inboxAll:'/api/inbox?filter=all&limit=300&lite=1', wa:'/api/whatsapp/status', web:'/api/webchats/status', team:'/api/team', notif:'/api/push/feed', zalo:'/api/zalo/status', contacts:'/api/contacts', social:'/api/social', content:'/api/content', log:'/api/log', agenda:'/api/agenda', vgen:'/api/video', studio:'/api/video/studio', factory:'/api/factory', crmPosts:'/api/crm/posts', igc:'/api/igcomments', thr:'/api/threads' };
// Every employees row needs the projects and the open questions (for «ждёт тебя»).
const TEAMK = ['projects', 'home', 'team'];
// Live events → the data they make stale.
const EV_KEYS = { run:['home', 'state', 'projects', 'worklog'], project:['projects', 'team'], todo:['todos', 'home'], crm:['crm'], inbox:['home', 'inbox', 'inboxAll'], whatsapp:['wa'], notif:['notif'], finance:['finance'], task:['tasks'], growth:['growth'], lead:['growth'], kv:['state'], telegram:['state'], tunnel:['state'], mail:['state'], memory:['memory'], contact:['contacts'], social:['social'], content:['content', 'factory'], log:['log'], trading:['trading'], agenda:['agenda'], calendar:['agenda'], event:['agenda'] };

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
// Two loads of the same key can overlap (the start of the pult and the section both ask for the inbox): only
// the newest answer is kept, and the older call waits for it. Without the wait the section drew itself before
// the data came and stayed on its skeleton (audit 28.11.2026, the pult opened straight on «Входящие»).
const pend = {};
async function load(keys) {
  keys = [...new Set(keys)];
  keys.forEach((k) => { S.busy[k] = true; });
  await Promise.all(keys.map((k) => {
    const n = (seq[k] = (seq[k] || 0) + 1);
    const p = (async () => {
      try { const d = await api(EP[k]); if (n === seq[k]) { S.data[k] = d; delete S.err[k]; } }
      catch (e) { if (n === seq[k] && !(e instanceof AuthError)) S.err[k] = e.message; }
      finally { if (n === seq[k]) S.busy[k] = false; }
    })().then(() => (n === seq[k] ? null : pend[k]));
    pend[k] = p;
    return p;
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
const STAGE_C = { new:'#86aaff', booking:'#7fd6ff', noanswer:'#ffc98a', thinking:'#d6b8ff', expensive:'#e8a87c', talk:'#f6b955', call:'#f6b955', offer:'#ad92ff', invoice:'#58d6c9', won:'#86db8f', paid:'#86db8f', lost:'#ff8d8d', unfit:'#c9a7a0', wrongnum:'#e39a9a', dup:'#a9a29c' };
const PAL = ['#86aaff', '#f6b955', '#ad92ff', '#58d6c9', '#86db8f', '#ff8d8d', '#ff9fd6', '#d8cfc8'];
const G = ['amber', 'indigo', 'crimson', 'emerald', 'teal', 'magenta', 'blue', 'purple'];
const HC = { amber:'#c98a1e', indigo:'#4b40d2', crimson:'#c0323f', emerald:'#3e8c1f', teal:'#138a85', magenta:'#b4287f', blue:'#2b5fd0', purple:'#6c31d2' };
const hashG = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 997; return G[h % G.length]; };
function stages() {
  // The server sends the editable list (id, name, kind, system); the old map stays as a fallback.
  if (Array.isArray(D.crm?.stageList) && D.crm.stageList.length) {
    const sl = D.crm.stageList.map((s, i) => ({ ...s, name: clean(s.name) || String(s.id), c: STAGE_C[s.id] || PAL[i % PAL.length] }));
    NEG.splice(0, NEG.length, ...sl.filter((s) => s.kind === 'lost').map((s) => s.id));
    CLOSED.splice(0, CLOSED.length, 'paid', ...sl.filter((s) => s.kind !== 'open').map((s) => s.id));
    return sl;
  }
  const st = D.crm?.stages || {};
  const list = Array.isArray(st) ? st.map((x) => (Array.isArray(x) ? { id:x[0], name:x[1] } : { id:x.id, name:x.name || x.title || x.id })) : Object.entries(st).map(([id, name]) => ({ id, name }));
  return list.map((s, i) => ({ ...s, name: clean(s.name) || String(s.id), c: STAGE_C[s.id] || PAL[i % PAL.length] }));
}
const stageOf = (id) => stages().find((s) => s.id === id) || { id, name: clean(id) || 'без этапа', c:'#d8cfc8' };
// Closed without a payment (Kai 27.11.2026): a refusal, a lead that does not fit, a wrong number, a duplicate.
// Filled from the stages' kinds (stages()); the defaults hold until the CRM loads.
const NEG = ['lost', 'expensive', 'unfit', 'wrongnum', 'dup'];
const CLOSED = ['won', 'paid', ...NEG];
const clients = () => D.crm?.clients || [];
const openDeals = () => clients().filter((c) => !CLOSED.includes(c.stage));
const SRC_IC = (s = '') => (/telegram|tg|телеграм/i.test(s) ? 'send' : /insta/i.test(s) ? 'camera' : /сайт|site|web/i.test(s) ? 'globe' : /реклам|ads/i.test(s) ? 'megaphone' : /рекоменд|друг/i.test(s) ? 'users' : 'inbox');
// Sum of deals: in their own currency when they share one; mixed ones in rubles when rates are loaded
// (mixed: true, shown with «≈»), otherwise in the most common currency.
function dealSum(list) {
  if (!list.length) return { v:0, cur:'RUB' };
  // One currency in the list: the sum stays in it, so a column of $ deals does not read in ₽ (audit 4.12.2026).
  const curs = new Set(list.map((c) => c.currency || 'RUB'));
  if (curs.size === 1) { const cur = [...curs][0]; return { v: list.reduce((a, c) => a + (Number(c.amount) || 0), 0), cur }; }
  if (rates()) return { v: list.reduce((a, c) => a + (toRub(Number(c.amount) || 0, c.currency || 'RUB') || 0), 0), cur:'RUB', mixed:true };
  const cur = list[0].currency || 'RUB';
  return { v: list.filter((c) => (c.currency || 'RUB') === cur).reduce((a, c) => a + (Number(c.amount) || 0), 0), cur };
}

// AI employees: every project. The main session (or the default project) is Некит.
const nekit = () => { const ps = D.projects || []; return ps.find((p) => p.name === 'Главная сессия') || ps.find((p) => p.is_default); };
const isNekit = (p) => nekit()?.id === p.id;
const isHidden = (p) => HIDDEN.some((h) => sameName(h, p?.name));
// Kai's edits (kv team_meta on the server) win over the defaults above.
const teamMeta = (p) => (p && D.team?.[p.id]) || {};
const kindOf = (p) => teamMeta(p).kind || (PROJECTS.some((x) => sameName(x.name, p?.name)) ? 'project' : 'agent');
const isProject = (p) => kindOf(p) === 'project';
const isArchived = (p) => Boolean(teamMeta(p).archived);
function projectOf(p) {
  if (!isProject(p)) return null;
  const d = PROJECTS.find((x) => sameName(x.name, p.name)) || {}, m = teamMeta(p);
  return { title: m.nick || d.title || p.name, about: m.job || d.about || clean(p.description).split(/[.:;(]/)[0] || 'Проект' };
}
const empName = (p) => (isNekit(p) || isHidden(p) ? teamMeta(nekit()).nick || 'Некит' : projectOf(p)?.title || teamEntry(p)?.nick || p.name);
// The agent's name by its project name (flows name agents by project).
const nickOf = (project) => { const p = (D.projects || []).find((x) => projMatch(x.name, project)); return p ? empName(p) : project; };
// The employee that shows a project's work: a hidden project's work belongs to Некит.
const shownProj = (p) => (p && isHidden(p) ? nekit() || p : p);
const projById = (id) => shownProj((D.projects || []).find((x) => x.id === Number(id)));
const projByName = (n) => shownProj((D.projects || []).find((x) => projMatch(x.name, n)));
// Project ids an employee answers for: Некит also covers the hidden ones.
const idsOf = (p) => (isNekit(p) ? (D.projects || []).filter((x) => x.id === p.id || isHidden(x)).map((x) => x.id) : [p.id]);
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
  const ids = idsOf(p);
  if (p.running || (D.projects || []).some((x) => x.running && ids.includes(x.id)) || running().some((r) => ids.includes(r.project_id))) return ['ok', 'работает'];
  if (asked().some((a) => ids.includes(a.project_id))) return ['wait', 'ждёт тебя'];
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
  const ps = (D.projects || []).filter((p) => !isHidden(p) && !isProject(p) && !isArchived(p));
  return ps.sort((a, b) => (isNekit(b) - isNekit(a)) || ((b.running ? 1 : 0) - (a.running ? 1 : 0)) || (lastAt(b) - lastAt(a)));
};
const projIndex = (p) => (D.projects || []).findIndex((x) => x.id === p.id);
// TEAM lookups: a project's place and role, and the employees of a place in TEAM order.
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
function teamEntry(p) {
  let def = null;
  for (const [place, list] of Object.entries(TEAM)) { const e = list.find((x) => sameName(x.name, p.name)); if (e) { def = { place, ...e }; break; } }
  const m = teamMeta(p), own = Object.fromEntries(['nick', 'role', 'job', 'place'].filter((k) => m[k]).map((k) => [k, m[k]]));
  if (!def && !Object.keys(own).length) return null;
  return { place:'other', ...(def || {}), ...own };
}
const placeOfAgent = (p) => teamEntry(p)?.place || 'other';
function roleOf(p) {
  if (isNekit(p)) { const m = teamMeta(p); return m.role || m.job ? `${m.role || 'Главный помощник'}: ${m.job || NEKIT_JOB.split(': ')[1]}` : NEKIT_JOB; }
  if (isProject(p)) return projectOf(p).about;
  const e = teamEntry(p);
  if (e) return `${e.role}: ${e.job}`;
  const d = clean(p.description).split(/[.:;(]/)[0].trim();
  return d ? (d.length > 44 ? `${d.slice(0, 42).trim()}…` : d) : 'Сотрудник';
}
function teamOf(place) {
  if (!DEPT_NAMES[place] || place === 'other') return projectsSorted();
  const order = (p) => { const i = (TEAM[place] || []).findIndex((e) => sameName(e.name, p.name)); return i < 0 ? 99 : i; };
  return projectsSorted().filter((p) => !isNekit(p) && placeOfAgent(p) === place).sort((a, b) => order(a) - order(b));
}
const videoProj = () => (D.projects || []).find((p) => sameName(p.name, VIDEO_PROJECT));

/* ================= Shared pieces ================= */
function tile(o) {
  const tag = o.nav ? 'a' : 'div';
  return `<${tag} class="tile ${o.dark ? 'dark' : ''} ${o.nav ? 'link' : ''}" ${o.nav ? `href="#${o.nav}" data-nav="${o.nav}"` : ''}>
    <div class="t-h">${o.ic && !o.icr ? `<span class="t-ic" style="--c:${o.c}">${I(o.ic, 12)}</span>` : ''}<span>${o.lab}</span>${o.icr ? `<span class="t-icr">${I(o.ic, 13)}</span>` : ''}</div>
    <div class="t-v">${o.val}</div>
    <div class="t-c">${o.cap}</div>
    ${o.spark ? `<div class="t-sp">${lineSvg(o.spark, { w:100, h:30, color:o.c || '#fff', fill:.25, sw:1.6 })}</div>` : ''}
  </${tag}>`;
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
const placeOf = (route) => String(route || '').split('/')[0];
// The head of a place: its title, the sub-tab pills and the row of employees who lead it.
function phPlace(sub, acts = '') {
  const pl = PLACES[placeOf(S.route)];
  return `${ph(pl.t, sub, acts)}${subnav()}${TEAM[placeOf(S.route)] || ROWS[placeOf(S.route)] ? teamRow(placeOf(S.route)) : ''}`;
}
function subnav() {
  const pl = PLACES[placeOf(S.route)];
  if (!pl?.subs) return '';
  return `<nav class="subs" aria-label="${esc(pl.t)}: разделы">${pl.subs.map(([r, t]) => `<button type="button" data-nav="${r}" ${r === S.route ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
}
// One line of chips: who leads the section, with a status dot. A tap opens the chat with them.
function teamChip(p) {
  const g = empG(p, projIndex(p)), [k, lab] = empStatus(p);
  return `<button class="tchip" type="button" data-proj="${esc(p.id)}" title="${esc(empName(p))}: ${esc(scrub(roleOf(p)))}" aria-label="${esc(empName(p))}, ${esc(scrub(roleOf(p)))}, ${lab}">${empAva(p, g, 28)}<span class="tch-t"><b>${esc(empName(p))}</b><small>${esc(scrub(roleOf(p)))}</small></span><i class="dot ${k}" aria-hidden="true" title="${lab}"></i></button>`;
}
function teamStrip(ps, label, all = true) {
  const sk = `<div class="tstrip">${[...Array(4)].map(() => '<div class="sk" style="height:48px;width:170px;border-radius:999px;flex:none"></div>').join('')}</div>`;
  return `<section class="team-row" aria-label="${label}"><div class="tstrip">${need(['projects'], () => (ps().length ? ps().map(teamChip).join('') : '<span class="muted">Сотрудников нет</span>'), sk)}${all ? `<button class="pill-sm tch-all" type="button" data-nav="team">Вся команда ${I('chevR', 12)}</button>` : ''}</div></section>`;
}
// Аня is a sales employee by department, but she leads Дела.
const ROWS = { crm:['Входящие', 'Ева'], tasks:['Задачи'] };
const teamRow = (place) => teamStrip(() => (ROWS[place] ? teamOf('crm').filter((p) => ROWS[place].some((n) => sameName(n, p.name))) : teamOf(place)), 'Кто ведёт этот раздел');

/* ================= Главная: карта команды ================= */
// The team as a tree (Kai, 27.11.2026: «красиво со связями»): Kai → Некит → departments → employees.
// Whoever works glows and work runs along the line from Некит to him; a question for Kai turns him amber.
const DEPTS = [['marketing', 'Маркетинг', 'megaphone', '#c9638a'], ['crm', 'Продажи', 'deals', '#3f9e86'], ['finance', 'Деньги', 'wallet', '#c98a3a'], ['other', DEPT_NAMES.other, 'chart', '#4f7bbf']];
function teamMapHtml() {
  const nk = nekit(), all = projectsSorted().filter((p) => !isNekit(p));
  const deptOf = placeOfAgent;
  const runOf = (p) => running().find((r) => r.status === 'running' && (idsOf(p).includes(r.project_id) || sameName(r.project, p.name)));
  const asks = asked();
  const members = DEPTS.map(([k]) => all.filter((p) => deptOf(p) === k)).map((l) => l.sort((a, b) => (TEAM[deptOf(a)] || []).findIndex((e) => sameName(e.name, a.name)) - (TEAM[deptOf(b)] || []).findIndex((e) => sameName(e.name, b.name))));
  const edges = [['tYou', 'tNekit']], hot = [];
  const cols = [];
  DEPTS.forEach(([k, name, ic, color], i) => {
    const list = members[i];
    if (!list.length) return;
    edges.push(['tNekit', `tD${k}`, 'down']);
    const busy = list.filter((p) => runOf(p)).length, wait = list.filter((p) => empStatus(p)[0] === 'wait').length;
    if (busy) hot.push(['tNekit', `tD${k}`]);
    let prev = `tD${k}`, html = flowNode(`tD${k}`, ic, color, name, busy ? `работают: ${busy} из ${list.length}` : wait ? `ждут тебя: ${wait}` : 'все свободны', { cnt: list.length, nav: k === 'other' ? 'team' : k, wait: !busy && wait > 0 });
    // People hang under their department one after another; a working one lights the chain down to him.
    const lit = list.findIndex((p) => runOf(p));
    list.forEach((p, j) => {
      const id = `tP${p.id}`, r = runOf(p), [st] = empStatus(p);
      edges.push([prev, id]);
      if (lit >= 0 && j <= list.map((x) => Boolean(runOf(x))).lastIndexOf(true)) hot.push([prev, id]);
      html += flowNode(id, empIcon(p), HC[empG(p, projIndex(p))] || '#6a5a4e', empName(p), scrub(roleOf(p)), { run: r, wait: st === 'wait', proj: p });
      prev = id;
    });
    cols.push(`<div class="tm-col">${html}</div>`);
  });
  const nkRun = nk && runOf(nk);
  if (nkRun) hot.push(['tYou', 'tNekit']);
  const now = running().find((r) => r.status === 'running');
  const nextT = (D.tasks || []).filter((t) => t.enabled && t.next_run).sort((a, b) => a.next_run - b.next_run)[0];
  return flowPanel({
    key:'team', title:'Команда ИИ', sub:'Кто за что отвечает и кто работает прямо сейчас. Нажми на сотрудника, чтобы дать задачу',
    edges, hot, legend:false,
    bar: flowBar(now, (r) => empName(projById(r.project_id) || { name: r.project }), asks, nextT ? `дальше: ${clean(nextT.name).slice(0, 60)}, ${when(nextT.next_run)}` : 'по расписанию ничего не ждёт'),
    body: `<div class="tm-top">${flowNode('tYou', 'users', '#7a6352', D.state?.owner || 'Кай', asks.length ? `ждут твоего решения: ${asks.length}` : 'решения за тобой', { avaHtml:`<b class="fl-ini">${esc((D.state?.owner || 'К')[0])}</b>`, wait: asks.length > 0, nav:'home?notif=1' })}${nk ? flowNode('tNekit', 'ai', '#c98a1e', empName(nk), NEKIT_JOB.replace(/^Главный помощник: /, 'главный: '), { run: nkRun, proj: nk, avaHtml:'<mf-spark size="30"></mf-spark>' }) : ''}</div>
      <div class="tm-cols" style="--cols:${cols.length}">${cols.join('')}</div>`,
  });
}

/* ================= Обзор ================= */
function renderHome() {
  const f = D.finance;
  // Главная keeps one of each (audit 4.12.2026): money, tasks and deals are one tile each with a link,
  // the team and the spending chart live in their own sections.
  const tiles = [
    tile({ lab:'Деньги за месяц', nav:'finance', ic:'wallet', c:'#86e0a8', val: kv(['finance'], () => money(sumRub(f.incomeMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => `ушло ${money(sumRub(f.month), 'RUB', { approx:true })}`) }),
    tile({ lab:'Задачи на сегодня', nav:'tasks', ic:'calendar', c:'#7eeadb', val: kv(['todos'], () => num(D.todos.counts?.today)), cap: kc(['todos'], () => (D.todos.counts?.overdue ? `<span class="down">и ${Number(D.todos.counts.overdue)} просрочено</span>` : 'просроченных нет')) }),
    tile({ lab:'Сделки в работе', nav:'crm', ic:'deals', c:'#f6b955', val: kv(['crm'], () => num(openDeals().length)), cap: kc(['crm'], () => { const late = openDeals().filter((d) => d.next_at && isoDay(d.next_at) < isoDay(Date.now())).length; return late ? `<span class="down">${late} ${plural(late, 'шаг просрочен', 'шага просрочены', 'шагов просрочено')}</span>` : 'просроченных шагов нет'; }) }),
  ].join('');
  return `<h1 class="vh">Главная</h1>
  <div class="home-a">${heroHtml()}${aiPanel()}</div>
  <section class="tiles hrow-m gap" style="--n:3" aria-label="Главные цифры">${tiles}</section>
  <div class="home-c solo">${todayStrip()}</div>`;
}
// «Сегодня»: today's meetings, todos due today or overdue, and deals whose next step is today, by time.
function todayStrip() {
  const keys = ['agenda', 'todos', 'crm'];
  const miss = keys.filter((k) => S.data[k] === undefined && !S.err[k]);
  const today = isoDay(Date.now());
  let body;
  if (miss.length) body = `<div class="today-l">${[...Array(3)].map(() => '<div class="sk" style="height:64px;border-radius:14px"></div>').join('')}</div>`;
  else {
    const its = calItems('crm', { meet:true, deal:true, todo:true }).filter((x) => isoDay(x.at) === today || (x.k === 'todo' && x.late));
    const failed = keys.filter((k) => S.err[k] && S.data[k] === undefined);
    const warn = failed.length ? `<p class="muted today-warn">${I('alert', 13)} Не загрузилось: ${failed.map((k) => ({ agenda:'встречи', todos:'задачи', crm:'сделки' }[k])).join(', ')}. <button class="linkbtn" type="button" data-retry="${failed.join(',')}">Повторить</button></p>` : '';
    body = its.length ? `<div class="today-l">${its.slice(0, 8).map(calRow).join('')}</div>${its.length > 8 ? `<button class="pill-sm gap" type="button" data-nav="tasks/calendar">Ещё ${its.length - 8} в календаре</button>` : ''}${warn}`
      : `${emptyBox('calendar', 'Свободный день', 'Встреч, дел и звонков на сегодня нет')}${warn}`;
  }
  const dateStr = new Date().toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' });
  return `<section class="panel today-p" aria-labelledby="today-h"><div class="p-h"><span class="p-ic">${I('calendar', 12)}</span><div><h2 id="today-h">Сегодня</h2><div class="sub">${dateStr[0].toUpperCase()}${dateStr.slice(1)}</div></div><div class="right"><button class="pill-sm" type="button" data-nav="tasks/calendar">Календарь ${I('chevR', 12)}</button></div></div>${body}</section>`;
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
  const p = projByName(w.project);
  return `<button class="ci" type="button" ${p ? `data-proj="${esc(p.id)}"` : 'data-nav="team"'}><span class="ava g-${hashG(w.project)}" aria-hidden="true">${I(k, 16)}</span><span><b class="t">${txt(w.title)}</b><small>${p ? esc(empName(p)) : txt(w.project) || 'ИИ'} · ${txt(w.status)} · ${when(w.at)}</small></span>${I('chevR', 15)}</button>`;
}

// A decision with a picture (a post screenshot) shows it in the hero instead of the chart.
function askPic(a) {
  loadAskPhotos(a);
  const u = S.photos[a.id]?.urls?.[0];
  return `<div class="h-r h-pic">${u ? `<button class="h-img" type="button" data-askopen="${esc(a.id)}" aria-label="Открыть картинку и подробности"><img src="${u}" alt=""></button>` : S.photos[a.id]?.err ? '<div class="h-empty">Картинка не загрузилась</div>' : '<div class="sk" style="flex:1;border-radius:16px"></div>'}</div>`;
}
// Work of the AI for 14 days: the line that used to fill the decision card, now its own panel.
function aiPanel() {
  const body = need(['worklog'], () => {
    const wv = perDay(worklog(), 14, (w) => w.at), total = wv.vals.reduce((a, b) => a + b, 0);
    const p = pts(wv.vals, 400, 150, 14, 8, 0, Math.max(1, ...wv.vals)), line = smooth(p), last = p[p.length - 1], gid = `ag${++uid}`;
    const labels = wv.keys.filter((_, i) => i % 4 === 1).map((k, i, a) => (i === a.length - 1 ? 'Сегодня' : dShort(Date.parse(`${k}T12:00`))));
    const today = wv.vals[wv.vals.length - 1];
    return `<div class="cp-num"><b class="num">${total}</b><span>за 14 дней · сегодня <b class="num">${today}</b></span></div>
      <div class="h-chart"><svg class="draw" viewBox="0 0 400 150" preserveAspectRatio="none" role="img" aria-label="Работа ИИ по дням: всего ${total} за 14 дней, сегодня ${today}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b3a6ff" stop-opacity=".35"/><stop offset="1" stop-color="#b3a6ff" stop-opacity="0"/></linearGradient></defs><path d="${line} L400,150 L0,150Z" fill="url(#${gid})"/><path d="${line}" fill="none" stroke="#c9beff" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg><span class="h-dot" style="left:${last[0] / 4}%;top:${last[1] / 1.5}%"></span><div class="h-hit">${wv.keys.map((k, i) => `<i data-tip="${esc(`${dShort(Date.parse(`${k}T12:00`))}: ${wv.vals[i]} ${plural(wv.vals[i], 'дело', 'дела', 'дел')}`)}"></i>`).join('')}</div></div>
      <div class="h-x">${labels.map((x, i) => `<span class="${i === labels.length - 1 ? 'now' : ''}">${x}</span>`).join('')}</div>`;
  }, '<div class="sk" style="height:170px;border-radius:14px"></div>');
  const last = need(['worklog'], () => { const w = worklog().slice(0, 3); return w.length ? `<div class="ai-last">${w.map(workRow).join('')}</div>` : ''; }, skRows(2, 44));
  return `<section class="panel chart-p" aria-labelledby="aip-h"><div class="p-h"><span class="p-ic">${I('ai', 12)}</span><h2 id="aip-h">Сделано ИИ</h2><div class="right"><button class="pill-sm" type="button" data-nav="team">Команда ${I('chevR', 12)}</button></div></div>${body}${last}</section>`;
}
// Spending for 14 days by day, and where the money of the month went (shares stay visible, sums hidden).
function moneyPanel() {
  const body = need(['finance'], () => {
    const f = D.finance, sp = perDayMoney(f.items, 14, 'out'), total = sp.vals.reduce((a, b) => a + b, 0);
    const { list } = catsRub(f);
    const chart = barChart({ labels: sp.keys.map((k, i) => (i % 4 === 1 || i === 13 ? (i === 13 ? 'сег.' : String(Number(k.slice(8)))) : '')), tips: sp.keys.map((k) => dShort(Date.parse(`${k}T12:00`))), vals: sp.vals, money:true, now:13, h:118, label:'Расходы по дням за 14 дней' });
    return `<div class="cp-num"><b>${money(total, 'RUB', { approx:true })}</b><span>за 14 дней</span></div>${chart}
      ${list.length ? `<div class="cp-cats">${list.slice(0, 3).map((x) => `<span><i style="background:${x.c}"></i>${esc(cap1(x.n))} <b class="num">${pct(x.p)}</b></span>`).join('')}</div>` : ''}`;
  }, '<div class="sk" style="height:170px;border-radius:14px"></div>');
  return `<section class="panel chart-p" aria-labelledby="mp-h"><div class="p-h"><span class="p-ic">${I('card', 12)}</span><h2 id="mp-h">Расходы</h2><div class="right"><button class="pill-sm" type="button" data-nav="finance">Деньги ${I('chevR', 12)}</button></div></div>${body}</section>`;
}
// Hero: the first open decision; without decisions, the top deal or the latest work.
function homeWaits() {
  const out = [];
  const bat = D.factory?.batch?.length || 0;
  if (bat) out.push({ ic:'check', t:'Пачка постов', s:'отметь лишнее и одобри', n: bat, nav:'marketing/factory', go:'Открыть пачку', big:`${bat} ${plural(bat, 'пост ждёт', 'поста ждут', 'постов ждут')} твоего «да»` });
  if (D.crm) { const L = todayList(); if (L.length) out.push({ ic:'send', t:'Кому написать сегодня', s: clean(L[0].c.name) + (L.length > 1 ? ` и ещё ${L.length - 1}` : ''), n: L.length, nav:'crm', go:'Кому написать', big:`${L.length} ${plural(L.length, 'человек ждёт', 'человека ждут', 'человек ждут')} твоего ответа` }); }
  const od = Number(D.todos?.counts?.overdue) || 0;
  if (od) out.push({ ic:'calendar', t:'Просроченные задачи', s:'сделай или перенеси', n: od, nav:'tasks', go:'Открыть задачи', big:`${od} ${plural(od, 'задача просрочена', 'задачи просрочены', 'задач просрочено')}` });
  return out;
}
function heroHtml() {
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
  // No AI questions: «Ждёт тебя» lists what only Kai can move today (audit 4.12.2026: one main block, the wait first).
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

/* ================= Сделки ================= */
// An empty column says what comes here and what to do, not just «Пусто» (audit 4.12.2026).
const COL_EMPTY = {
  new:['inbox', 'Заявок нет', 'Заявки с сайта, из рекламы и постов появятся тут сами'],
  booking:['send', 'Не с кем договариваться', 'Перетащи сюда заявку, когда написал человеку'],
  talk:['calendar', 'Созвонов нет', 'Перетащи сюда сделку, когда созвон назначен'],
  offer:['doc', 'Предложений нет', 'Сюда после созвона, когда отправил цену'],
  thinking:['clock', 'Никто не думает', 'Сюда, если человек взял время подумать'],
  invoice:['card', 'Счетов нет', 'Сюда, когда отправил счёт'],
  won:['coins', 'Оплат пока нет', 'Сюда, когда деньги пришли'],
  lost:['check', 'Пока всё в работе', 'Сюда сделки, которые не сложились, с причиной'],
};
const colEmpty = (s) => { const [ic, b, t] = COL_EMPTY[s.id] || COL_EMPTY[s.kind === 'won' ? 'won' : s.kind === 'lost' ? 'lost' : ''] || ['plus', 'Пусто', 'Перетащи сюда карточку'];
  return `<div class="empty"><span class="e-ic">${I(ic, 15)}</span><b>${b}</b><span>${t}</span></div>`; };
// Audit 4.12.2026 (sales): every open deal has a next step with a date, a refusal has a reason,
// a new lead shows how long it waits, and «не ответили» is a mark on the card, not a column.
const TAG_ST = ['noanswer'];
const DAY = 864e5;
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
function ago(ts) {
  const m = Math.max(0, Math.floor((Date.now() - ts) / 6e4));
  return m < 60 ? `${m || 1} мин назад` : m < 1440 ? `${Math.floor(m / 60)} ч назад` : `${Math.floor(m / 1440)} ${plural(Math.floor(m / 1440), 'день', 'дня', 'дней')} назад`;
}
// The plain «Отказ» keeps its reason in a note («Причина отказа: …»); the other closed stages are the reason.
const WHY_RE = /^Причина отказа:\s*(.+)/i;
function lostWhy(c) {
  if (c.stage !== 'lost') return stageOf(c.stage).name;
  const n = (c.notes || []).map((x) => WHY_RE.exec(String(x.text || ''))).find(Boolean);
  return n ? n[1].trim() : '';
}
function dealFlags(c) {
  const at = toTs(c.next_at), born = toTs(c.created_at), up = toTs(c.updated_at) || born || Date.now(), idle = Math.floor((Date.now() - up) / DAY);
  return { at, born, late: at && at < dayStart() ? Math.ceil((dayStart() - at) / DAY) : 0, today: Boolean(at) && isoDay(at) === isoDay(Date.now()),
    none: !at, stale: c.stage !== 'new' && idle >= 7 ? idle : 0, noans: TAG_ST.includes(c.stage) };
}
const tgOf = (c) => (/^@?[a-z0-9_]{4,}$/i.test(String(c.contact || '').trim()) && !/^\+?\d+$/.test(c.contact) ? String(c.contact).trim().replace(/^@/, '') : null);
const isWon = (c) => CLOSED.includes(c.stage) && !NEG.includes(c.stage);
function dealCard(c) {
  const lost = NEG.includes(c.stage), open = !CLOSED.includes(c.stage), f = open ? dealFlags(c) : {}, why = lost ? lostWhy(c) : '', sc = stageOf(c.stage).c;
  const marks = [
    f.noans && '<span class="mk red">не ответил</span>',
    c.stage === 'new' && f.born && `<span class="mk ${Date.now() - f.born > DAY ? 'red' : 'gold'}">пришла ${ago(f.born)}</span>`,
    f.stale && `<span class="mk gold">${f.stale} ${plural(f.stale, 'день', 'дня', 'дней')} без движения</span>`,
  ].filter(Boolean).join('');
  const nx = open
    ? (c.next_step || c.next_at ? `<span class="nx${f.late ? ' late' : ''}">${I('calendar', 13)}<span class="clamp1">${txt(c.next_step || 'Следующий шаг')}${c.next_at ? `, ${dayWord(c.next_at)}` : ', без даты'}${f.late ? ', просрочено' : ''}</span></span>` : `<span class="nx none">${I('calendar', 13)}Назначь следующий шаг</span>`)
    : c.next_step ? `<span class="nx">${I('calendar', 13)}<span class="clamp1">${txt(c.next_step)}</span></span>` : '';
  return `<div class="dc" role="button" tabindex="0" draggable="true" data-deal="${esc(c.id)}" aria-label="Сделка ${esc(c.name)}, этап ${esc(stageOf(c.stage).name)}">
    <span class="r1"><b>${txt(c.name)}</b>${c.source ? `<span class="src" title="Источник: ${txt(c.source)}">${I(SRC_IC(c.source), 12)}<span class="vh">Источник: ${txt(c.source)}</span></span>` : ''}</span>
    ${c.company ? `<span class="prod">${txt(c.company)}</span>` : ''}
    ${lost ? `<span class="st dc-why${why ? '' : ' ask'}" style="color:${sc};background:color-mix(in oklab,${sc} 16%,transparent)">${esc(why || 'Причина не указана')}</span>` : ''}
    ${marks ? `<span class="mks">${marks}</span>` : ''}
    <span class="sum">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : '<span class="muted" style="font-size:12px;font-weight:500">сумма не указана</span>'}</span>
    ${nx}
    <span class="ft">${c.contact ? `<span class="clamp1">${txt(c.contact)}</span>` : '<span class="muted">без контакта</span>'}<span class="p">${when(c.updated_at || c.created_at)}</span></span>
  </div>`;
}
// Whom to write today: new leads first, then overdue steps, today's steps, deals without a step, stuck ones.
function todayList() {
  return openDeals().map((c) => {
    const f = dealFlags(c);
    const w = c.stage === 'new' ? { p:0, t: f.born ? `новая заявка, пришла ${ago(f.born)}` : 'новая заявка', hot: !f.born || Date.now() - f.born > 2 * 36e5 }
      : f.late ? { p:1, t:`шаг просрочен на ${f.late} ${plural(f.late, 'день', 'дня', 'дней')}`, hot:true }
        : f.today ? { p:2, t:'шаг на сегодня' }
          : f.noans ? { p:3, t:'не ответил, напомнить о себе', hot:true }
            : f.none ? { p:4, t: c.next_step ? 'у шага нет даты' : 'шаг не назначен' }
              : f.stale ? { p:5, t:`${f.stale} ${plural(f.stale, 'день', 'дня', 'дней')} без движения` } : null;
    return w && { c, f, ...w };
  }).filter(Boolean).sort((a, b) => a.p - b.p || (a.f.at || 0) - (b.f.at || 0));
}
function todayPanel() {
  const L = todayList(), next = openDeals().filter((c) => toTs(c.next_at) > Date.now()).sort((a, b) => toTs(a.next_at) - toTs(b.next_at))[0];
  const row = (x) => { const c = x.c, tg = tgOf(c); return `<div class="tw-r${x.hot ? ' urgent' : ''}">
    <button class="tw-m" type="button" data-deal="${esc(c.id)}"><span class="tw-n"><b class="clamp1">${txt(c.name)}</b><span class="tw-why">${esc(x.t)}</span></span><small class="clamp1">${esc(stageOf(c.stage).name)}${c.next_step ? ` · ${txt(c.next_step)}` : ''}</small></button>
    ${tg ? `<a class="ibtn sm" href="https://t.me/${encodeURIComponent(tg)}" target="_blank" rel="noopener" aria-label="Написать ${esc(clean(c.name))} в Telegram">${I('send', 15)}</a>` : ''}
    <button class="pill-sm tw-b" type="button" data-step="${esc(c.id)}" aria-label="${x.f.none ? 'Назначить шаг' : 'Перенести шаг'}: ${esc(clean(c.name))}">${I('calendar', 13)}<span>${x.f.none ? 'Назначить шаг' : 'Перенести'}</span></button></div>`; };
  return `<section class="panel tw" aria-labelledby="tw-h"><div class="p-h"><span class="p-ic">${I('send', 12)}</span><div><h2 id="tw-h">Кому написать сегодня${L.length ? ` · ${L.length}` : ''}</h2><div class="sub">Новые заявки, просроченные шаги и сделки без шага</div></div></div>
    ${L.length ? `<div class="tw-l">${L.map(row).join('')}</div>` : `<div class="empty"><span class="e-ic">${I('check', 15)}</span><b>Сегодня писать никому не нужно</b><span>${next ? `Следующий шаг: ${txt(clean(next.name))}, ${dayWord(next.next_at)}` : 'У всех сделок в работе есть шаг с датой'}</span></div>`}
  </section>`;
}
// Where the paying people come from: leads, in work, paid and lost per source, and one plain conclusion.
function srcPanel() {
  const all = clients().filter((c) => c.stage !== 'dup'); if (!all.length) return '';
  const by = new Map();
  for (const c of all) { const [id, name, col] = rvSrc(c.source); if (!by.has(id)) by.set(id, { name, col, ppl: [] }); by.get(id).ppl.push(c); }
  const rows = [...by.values()].map((s) => ({ ...s, n: s.ppl.length, work: s.ppl.filter((c) => !CLOSED.includes(c.stage)).length, paid: s.ppl.filter(isWon).length, lost: s.ppl.filter((c) => NEG.includes(c.stage)) })).sort((a, b) => b.n - a.n || b.paid - a.paid);
  const top = rows[0], best = [...rows].sort((a, b) => b.paid - a.paid)[0];
  const noWhy = top.lost.filter((c) => !lostWhy(c)).length;
  const say = best?.paid ? `Платят чаще всего из источника «${best.name}»: ${best.paid} из ${best.n}.`
    : top.n >= 3 ? `${top.name}: ${top.n} ${plural(top.n, 'заявка', 'заявки', 'заявок')}, оплат пока нет${top.lost.length ? `, не сложилось ${top.lost.length}${noWhy ? ` (у ${noWhy} нет причины)` : ''}` : ''}.` : 'Оплат пока нет.';
  return `<section class="panel sp" aria-labelledby="sp-h"><div class="p-h"><span class="p-ic">${I('wallet', 12)}</span><div><h2 id="sp-h">Откуда платят</h2><div class="sub">${esc(say)}</div></div></div>
    <table class="tbl sp-t"><thead><tr><th>Откуда</th><th class="r">Заявок</th><th class="r">В работе</th><th class="r">Оплатили</th><th class="r">Не сложилось</th></tr></thead><tbody>${rows.map((s) => `<tr><td><span class="st-dot" style="--c:${s.col}"></span>${esc(s.name)}</td><td class="r num">${s.n}</td><td class="r num">${s.work || '<span class="muted">0</span>'}</td><td class="r num">${s.paid ? `<b class="ok">${s.paid}</b>` : '<span class="muted">0</span>'}</td><td class="r num">${s.lost.length || '<span class="muted">0</span>'}</td></tr>`).join('')}</tbody></table>
  </section>`;
}
function renderDeals() {
  const all = clients(), open = openDeals(), won = all.filter((c) => ['won', 'paid'].includes(c.stage)), lost = all.filter((c) => NEG.includes(c.stage));
  const none = Boolean(D.crm) && !all.length;
  const head = phPlace(D.crm ? (none ? 'Воронка продаж: сделок пока нет' : `Воронка: ${all.length} ${plural(all.length, 'сделка', 'сделки', 'сделок')}, ${open.length} в работе`) : 'Воронка продаж', none ? '' : btn('Новая сделка', 'plus', 'data-act="new-deal"', true));
  if (none) return `${head}<div class="banner big"><span class="xi">${I('deals', 18)}</span><span><b>Сделок пока нет</b><small>Добавь первую заявку, и здесь появится доска по этапам: ${stages().filter((x) => !NEG.includes(x.id)).map((x) => esc(x.name)).join(', ')}. Некит будет напоминать о следующем шаге.</small></span>${btn('Новая сделка', 'plus', 'data-act="new-deal"', true)}</div>`;
  const body = need(['crm'], () => {
    const st = stages();
    const banner = all.length ? '' : `<div class="banner"><span class="xi">${I('deals', 18)}</span><span><b>Сделок пока нет</b><small>Добавь первую заявку. Некит будет напоминать о следующем шаге.</small></span>${btn('Новая сделка', 'plus', 'data-act="new-deal"', true)}</div>`;
    if (S.ui.dview === 'list') {
      if (!all.length) return banner;
      return `<div class="panel" style="padding:6px 8px;overflow-x:auto"><table class="tbl"><thead><tr><th>Клиент</th><th>Этап</th><th class="r">Сумма</th><th class="hm">Следующий шаг</th><th class="hm">Источник</th><th class="hm">Обновлено</th></tr></thead><tbody>${
        all.map((c) => { const s = stageOf(c.stage); return `<tr data-deal="${esc(c.id)}" tabindex="0"><td><b>${txt(c.name)}</b><small>${txt(c.company)}</small></td><td><span class="st" style="color:${s.c};background:color-mix(in oklab,${s.c} 16%,transparent)">${esc(s.name)}</span></td><td class="r"><b>${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</b></td><td class="hm">${txt(c.next_step)}<small>${dayWord(c.next_at)}</small></td><td class="hm">${c.source ? `<span class="who">${I(SRC_IC(c.source), 14)}${txt(c.source)}</span>` : ''}</td><td class="hm">${when(c.updated_at || c.created_at)}</td></tr>`; }).join('')
      }</tbody></table></div>`;
    }
    // «Не ответили» has no column: its deals stay in the stage before it with a red mark.
    const open = st.filter((x) => !NEG.includes(x.id) && !TAG_ST.includes(x.id));
    const host = (id) => { for (let j = st.findIndex((x) => x.id === id) - 1; j >= 0; j--) if (open.includes(st[j])) return st[j].id; return open[0]?.id; };
    const cols = [...open, { id:'lost', name:'Не сложилось', c:'#ff8d8d', group: NEG }];
    const whyCount = (ds) => { const m = new Map(); for (const c of ds) { const w = (lostWhy(c) || 'без причины').toLowerCase(); m.set(w, (m.get(w) || 0) + 1); } return [...m].map(([w, n]) => `${esc(w)} ${n}`).join(', '); };
    return `${banner}<div class="board" role="list" aria-label="Воронка по этапам" style="grid-template-columns:repeat(${cols.length},minmax(196px,1fr))">${cols.map((s) => {
      const ds = all.filter((c) => (s.group || [s.id]).includes(c.stage) || (TAG_ST.includes(c.stage) && host(c.stage) === s.id)), sm = dealSum(ds);
      return `<section class="col" role="listitem" style="--top:${s.c}" aria-label="${esc(s.name)}" data-stage="${esc(s.id)}"><div class="col-h"><div class="r1"><h3>${esc(s.name)}</h3><span class="cnt num">${ds.length}</span><button class="ibtn xs col-ed" type="button" ${s.group ? 'data-stage-list' : `data-stage-edit="${esc(s.id)}"`} aria-label="${s.group ? 'Этапы «Не сложилось»' : `Изменить этап «${esc(s.name)}»`}">${I(s.group ? 'dots' : 'settings', 13)}</button></div><small>${s.group ? (ds.length ? whyCount(ds) : 'пусто') : ds.length ? money(sm.v, sm.cur, { approx: sm.mixed }) : 'пусто'}</small></div>
      <div class="col-list">${ds.length ? ds.map(dealCard).join('') : `${colEmpty(s)}`}</div></section>`;
    }).join('')}<button class="col col-add" type="button" data-stage-add aria-label="Новый этап">${I('plus', 18)}<b>Новый этап</b><span>Добавить колонку в воронку</span></button></div>`;
  }, `<div class="board">${[...Array(5)].map(() => '<div class="sk" style="height:300px;border-radius:20px"></div>').join('')}</div>`);
  return `${head}${need(['crm'], () => `<div class="crm-top">${todayPanel()}${srcPanel()}</div>`, '<div class="crm-top"><div class="sk" style="height:260px;border-radius:24px"></div><div class="sk" style="height:260px;border-radius:24px"></div></div>')}
  <div class="toolbar"><div class="seg" role="group" aria-label="Вид"><button type="button" data-dview="board" aria-pressed="${S.ui.dview === 'board'}">Доска</button><button type="button" data-dview="list" aria-pressed="${S.ui.dview === 'list'}">Список</button></div><button class="pill-sm" type="button" data-stage-list>${I('settings', 12)}Этапы</button><div class="right legend">${['Telegram', 'Instagram', 'Сайт', 'Реклама', 'Рекомендация'].map((s) => `<span>${I(SRC_IC(s), 13)}${s}</span>`).join('')}</div></div>${body}
  <div class="rv-after">${need(['crm'], riverHtml, '')}</div>`;
}


/* ================= Задачи ================= */
const TGROUPS = [
  { id:'today', name:'Сегодня', c:'#f6b955', empty:'На сегодня пусто' },
  { id:'overdue', name:'Просрочено', c:'#ff8d8d', empty:'Просроченных нет' },
  { id:'inbox', name:'Без срока', c:'#86aaff', empty:'Задач без срока нет' },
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
  const taskRow = (t) => `<label class="task" data-tid="${esc(t.id)}"><input class="cb" type="checkbox" data-todo="${esc(t.id)}" aria-label="Готово: ${txt(t.title)}"><span style="min-width:0"><span class="tt">${txt(t.title)}</span><span class="tm">${t.due ? `<span class="${String(t.due).slice(0, 10) < isoDay(Date.now()) ? 'down' : ''}">${I('calendar', 12)} ${dayWord(t.due)}</span>` : ''}${t.who === 'assistant' ? '<span>· делает ИИ</span>' : ''}${t.notes ? `<span class="clamp1">· ${txt(t.notes)}</span>` : ''}</span></span><button class="ibtn xs t-ed" type="button" data-todo-edit="${esc(t.id)}" aria-label="Изменить задачу">${I('settings', 12)}</button></label>`;
  const cols = need(['todos'], () => {
    const { g } = todoGroups();
    const full = TGROUPS.filter((x) => g[x.id].length), empty = TGROUPS.filter((x) => !g[x.id].length);
    if (!full.length) return emptyBox('check', S.ui.tday ? 'На этот день задач нет' : 'Задач нет', 'Добавь задачу в поле выше или попроси Некита в боте');
    return `<div class="tcols" style="--cols:${full.length}">${full.map((x) => `<section class="col" style="--top:${x.c}" aria-label="${x.name}"><div class="col-h"><div class="r1"><h3>${x.name}</h3><span class="cnt num">${g[x.id].length}</span></div></div>
      <div class="col-list">${g[x.id].map(taskRow).join('')}</div></section>`).join('')}</div>${empty.length ? `<p class="muted t-empty">Пусто: ${empty.map((x) => x.name).join(', ')}</p>` : ''}`;
  }, `<div class="tcols">${[...Array(5)].map(() => '<div class="sk" style="height:260px;border-radius:20px"></div>').join('')}</div>`);
  const dateStr = now.toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' });
  return `${phPlace(D.todos ? `${dateStr[0].toUpperCase()}${dateStr.slice(1)} · сегодня ${Number(c.today) || 0}, просрочено ${Number(c.overdue) || 0}, готово за неделю ${Number(c.done) || 0}` : dateStr)}
  <form class="addbar" data-form="todo-add"><label class="vh" for="todoNew">Новая задача</label><input class="inp" id="todoNew" name="title" data-keep="todo-new" placeholder="Новая задача, например: позвонить бухгалтеру" autocomplete="off" maxlength="300"><button class="btn pri" type="submit">${I('plus', 15)}Добавить</button></form>
  <div class="week" role="group" aria-label="Неделя: задачи со сроком">${days.map(({ k, d, n }) => `<button class="day" type="button" data-day="${k}" aria-pressed="${S.ui.tday === k}"><small>${k === isoDay(now) ? 'сегодня' : WD[d.getDay()]}</small><b class="num">${d.getDate()}</b><span class="dots">${'<i></i>'.repeat(Math.min(n, 5))}</span><span class="vh">${n} задач</span></button>`).join('')}</div>
  ${S.ui.tday ? `<p class="muted" style="margin:-4px 2px 10px">Показаны задачи со сроком ${dayWord(S.ui.tday)}. <button class="linkbtn" type="button" data-day="${S.ui.tday}">Показать все</button></p>` : ''}
  ${cols}`;
}
// What the AI does by itself and when. It sits next to who does it, in «Команда» (audit 4.12.2026).
function schedPanel() {
  const sched = need(['tasks'], () => {
    const ts = [...(D.tasks || [])].sort((a, b) => (b.enabled - a.enabled) || ((a.next_run || 9e15) - (b.next_run || 9e15)));
    if (!ts.length) return emptyBox('clock', 'Расписание пустое', 'Попроси Некита в боте делать что-то по расписанию');
    return `<div class="scrollbox">${ts.map((t) => { const p = projById(t.project_id); return `<button class="lrow ci" type="button" data-calitem="ai:${esc(t.id)}" style="border-radius:12px"><span class="p-ic" style="width:30px;height:30px">${I('clock', 14)}</span><span class="grow"><b>${txt(t.name)}</b><small>${txt(cronHuman(t.cron))}${p ? ` · ${esc(empName(p))}` : ''}</small></span>${t.enabled ? `<small style="white-space:nowrap;color:var(--ink-2)">${t.next_run ? when(t.next_run) : ''}</small>` : stChip('free', 'на паузе')}</button>`; }).join('')}</div>`;
  });
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('clock', 12)}</span><div><h2>Расписание</h2><div class="sub">Что сотрудники делают сами и когда</div></div><div class="right"><button class="pill-sm" type="button" data-sched-new>${I('plus', 12)}Задача по расписанию</button></div></div>${sched}</section>`;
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
function renderFinance() {
  const f = D.finance;
  const rd = toTs(f?.rates?.date) ? `курс ЦБ на ${dShort(toTs(f.rates.date))}` : '';
  const capOps = (rows) => { const n = countOps(rows), c = (rows || []).length; return n ? `${n} ${plural(n, 'операция', 'операции', 'операций')}${c > 1 ? `, ${c} ${plural(c, 'валюта', 'валюты', 'валют')}` : ''}` : 'операций нет'; };
  const tiles = [
    tile({ lab:'Выручка за месяц', ic:'wallet', icr:true, val: kv(['finance'], () => money(sumRub(f.incomeMonth), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.incomeMonth)) }),
    tile({ lab:'Расходы за месяц', ic:'card', icr:true, val: kv(['finance'], () => money(sumRub(f.month), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.month)) }),
    tile({ lab:'Потрачено за 7 дней', ic:'calendar', icr:true, val: kv(['finance'], () => money(sumRub(f.week), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.week)) }),
    tile({ lab:'Потрачено сегодня', ic:'clock', icr:true, val: kv(['finance'], () => money(sumRub(f.today), 'RUB', { approx:true })), cap: kc(['finance'], () => capOps(f.today)) }),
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
    const its = (f.items || []).slice(0, S.ui.ops);
    if (!its.length) return emptyBox('card', 'Операций нет', 'Они появятся из писем банков и чеков');
    let lastDay = '';
    const rows = its.map((x) => {
      const k = isoDay(x.at), head = k !== lastDay ? `<div class="dayh">${dayWord(x.at)[0].toUpperCase()}${dayWord(x.at).slice(1)}</div>` : '';
      lastDay = k;
      return `${head}<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I(x.direction === 'in' ? 'up' : 'card', 13)}</span><span class="grow"><b>${txt(merchantName(x.merchant || x.note || 'Операция'))}</b><small>${esc(cap1(x.category || 'без категории'))} · ${hm(x.at)}</small></span><span class="m ${x.direction === 'in' ? 'up' : ''}">${x.direction === 'in' ? '+' : '−'}${NB}${money(x.amount, x.currency)}</span></div>`;
    }).join('');
    return `<div class="scrollbox">${rows}</div>${(f.items || []).length > S.ui.ops ? `<button class="btn sm gap" type="button" data-act="more-ops">Показать ещё</button>` : ''}`;
  });
  return `${phPlace(`${MONTHS_FULL[new Date().getMonth()]} ${new Date().getFullYear()}${rd ? ` · ${rd}` : ''} · ${S.money ? 'суммы видны, скрыть можно кнопкой с глазом' : 'суммы скрыты, показать можно кнопкой с глазом'}`)}
  <section class="tiles" data-n="4" style="--n:4">${tiles}</section>
  <div class="fin-a">
    <section class="panel"><div class="p-h"><div><h2>Доходы и расходы</h2><div class="sub">По месяцам, в рублях по курсу</div></div><div class="right legend"><span style="--c:#9a89ff"><i></i>Доходы</span><span style="--c:rgba(255,255,255,.5)"><i></i>Расходы</span></div></div>${chart}</section>
    <section class="panel"><div class="p-h"><div><h2>Счета и кошельки</h2><div class="sub">Последние остатки</div></div></div>${accs}</section>
  </div>
  <div class="fin-b">
    <section class="panel"><div class="p-h"><div><h2>Расходы по категориям</h2></div></div>${cats}</section>
    <section class="panel"><div class="p-h"><div><h2>По валютам</h2><div class="sub">Траты сегодня, за 7 дней и за месяц</div></div></div>${perCur}</section>
  </div>
  <section class="panel gap"><div class="p-h"><div><h2>Последние операции</h2><div class="sub">По дням</div></div></div>${ops}</section>`;
}

/* ================= ИИ-сотрудники ================= */
// One row per agent or project: name, what it answers for, status, last work; a pencil to edit.
function memberRow(p) {
  const g = empG(p, projIndex(p)), [k, lab] = empStatus(p), wk = weekRuns(p);
  const last = p.last ? (firstLine(p.last.result) || runTitle(p.last.prompt)) : '';
  return `<div class="mrow">
    <button class="mrow-m" type="button" data-proj="${esc(p.id)}" aria-label="Открыть чат: ${esc(empName(p))}">${empAva(p, g, 40)}<span class="mrow-t"><b>${esc(empName(p))}</b><small>${esc(roleOf(p))}</small>${last ? `<span class="mrow-l clamp1">Последнее: ${esc(scrub(last))}</span>` : ''}</span></button>
    <span class="mrow-s">${stChip(k, lab)}<small>${lastAt(p) ? when(lastAt(p)) : 'ещё не работал'}${wk ? ` · ${wk} за неделю` : ''}</small></span>
    <span class="mrow-a"><button class="btn sm" type="button" data-proj="${esc(p.id)}">${I('send', 13)}Задача</button><button class="ibtn sm" type="button" data-member-edit="${esc(p.id)}" aria-label="Изменить: ${esc(empName(p))}">${I('settings', 15)}</button></span>
  </div>`;
}
function archiveList(kind) {
  const ps = (D.projects || []).filter((p) => isArchived(p) && (kind === 'project' ? isProject(p) : !isProject(p)));
  if (!ps.length) return '';
  return `<details class="fold gap"><summary>Архив · ${ps.length}</summary><div class="mlist">${ps.map((p) => `<div class="mrow arch"><span class="mrow-m">${empAva(p, empG(p, projIndex(p)), 34)}<span class="mrow-t"><b>${esc(empName(p))}</b><small>${esc(roleOf(p))}</small></span></span><span class="mrow-a"><button class="btn sm" type="button" data-member-restore="${esc(p.id)}">${I('refresh', 13)}Вернуть</button><button class="btn sm danger" type="button" data-member-purge="${esc(p.id)}">${I('x', 13)}Удалить навсегда</button></span></div>`).join('')}</div></details>`;
}
function renderAI() {
  const ps = projectsSorted();
  const nk = ps.find(isNekit), rest = ps.filter((p) => !isNekit(p));
  const groups = Object.entries(DEPT_NAMES).map(([k, name]) => [name, rest.filter((p) => placeOfAgent(p) === k)]).filter(([, l]) => l.length);
  const list = need(['projects'], () => `${nk ? `<div class="mlist">${memberRow(nk)}</div>` : ''}${groups.map(([name, l]) => `<h3 class="mgroup">${esc(name)} <span class="num">${l.length}</span></h3><div class="mlist">${l.map(memberRow).join('')}</div>`).join('')}${archiveList('agent')}`, skRows(6, 64));
  return `${phPlace(D.projects ? `${ps.length} ${plural(ps.length, 'сотрудник', 'сотрудника', 'сотрудников')} · ${running().length} работают · ${asked().length} ${plural(asked().length, 'вопрос ждёт', 'вопроса ждут', 'вопросов ждут')} тебя` : 'Сотрудники', btn('Новый сотрудник', 'plus', 'data-member-new="agent"', true))}
  ${list}
  ${schedPanel()}`;
}

/* ================= Проекты ================= */
// Projects are long work with its own folder and history (VERDEECT, the mainframe's code).
function renderProjects() {
  const ps = (D.projects || []).filter((p) => isProject(p) && !isArchived(p)).sort((a, b) => lastAt(b) - lastAt(a));
  return `${phPlace(D.projects ? `${ps.length} ${plural(ps.length, 'проект', 'проекта', 'проектов')} · у каждого своя папка и история` : 'Проекты', btn('Новый проект', 'plus', 'data-member-new="project"', true))}
  ${need(['projects'], () => (ps.length ? `<div class="mlist">${ps.map(memberRow).join('')}</div>` : emptyBox('briefcase', 'Проектов нет', 'Создай проект: у него будет своя папка и свой чат')) + archiveList('project'), skRows(3, 64))}`;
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
    ${tile({ lab:'Заметки', ic:'brain', icr:true, val: kv(['memory'], () => num(notes.length)), cap: kc(['memory'], () => `ещё ${(m.notes || []).length - notes.length} в архиве`) })}
    ${tile({ lab:'Правила работы', ic:'check', icr:true, val: kv(['memory'], () => num(counts.feedback || 0)), cap: kc(['memory'], () => `${notes.filter((n) => n.always).length} всегда в голове`) })}
    ${tile({ lab:'Записей в поиске', ic:'layers', icr:true, val: kv(['memory'], () => num(m.stats?.total)), cap:'сессии, чаты, письма' })}
    ${tile({ lab:'Сообщений Telegram', ic:'send', icr:true, val: kv(['memory'], () => num(m.stats?.tgMessages)), cap: kc(['memory'], () => `из ${Number(m.stats?.tgChats) || 0} чатов`) })}
  </section>
  <form class="addbar" data-form="recall" role="search"><label class="vh" for="recallQ">Поиск по памяти и истории</label><input class="inp" id="recallQ" name="q" data-keep="recall-q" placeholder="Найти в памяти и переписке, например: цена курса" autocomplete="off" maxlength="200"><button class="btn pri" type="submit">${I('search', 15)}Найти</button></form>
  ${recall}
  ${m ? `<div class="filters" role="group" aria-label="Тип заметок">${f('all', 'Все')}${Object.entries(types).map(([k, v]) => f(k, clean(v))).join('')}</div>` : ''}
  <section class="panel">${need(['memory'], () => (list.length ? `<div class="scrollbox" style="max-height:none">${list.slice(0, S.ui.notes).map((n) => `<button class="lrow ci" type="button" data-note="${esc(n.name)}" style="border-radius:0"><span class="p-ic" style="width:30px;height:30px">${I(n.type === 'feedback' ? 'check' : n.type === 'people' ? 'users' : n.type === 'project' ? 'briefcase' : n.type === 'reference' ? 'link' : 'brain', 13)}</span><span class="grow"><b>${txt(n.title || n.name)}</b><small>${txt(n.description)}</small></span>${n.always ? '<span class="chip gl hm">всегда</span>' : ''}<small class="muted" style="white-space:nowrap">${n.updated ? dayWord(n.updated) : ''}</small></button>`).join('')}</div>${list.length > S.ui.notes ? `<button class="btn sm gap" type="button" data-act="more-notes">Показать ещё ${Math.min(30, list.length - S.ui.notes)}</button>` : ''}` : emptyBox('brain', 'Заметок нет', 'Некит сам запоминает важное из разговоров')), skRows(6, 50))}</section>`;
}

/* ================= Входящие ================= */
// Everything people sent: Telegram chats and groups, mail, and later Zalo and WhatsApp. Since 11.11
// the mainframe takes them in quietly (no cards in the bot), so the feed shows all of them, newest first.
const CH = { telegram:['Telegram', 'send'], group:['Группы', 'users'], mail:['Почта', 'inbox'], zalo:['Zalo', 'chat'], whatsapp:['WhatsApp', 'chat'], instagram:['Instagram', 'camera'] };
const WAIT_ST = ['new', 'routed', 'error', 'forwarded'];
const INB_ST = { new:['wait', 'ждёт ответа'], routed:['wait', 'ждёт ответа'], error:['bad', 'ошибка'], forwarded:['wait', 'у ИИ'], done:['ok', 'ИИ сделал'], replied:['ok', 'отвечено'], ignored:['free', 'пропущено'], noted:['', ''] };
const AUTO_MAIL = /(^|[._+-])(no-?reply|do-?not-?reply|notifications?|notify|mailer|news(letter)?|digest|marketing|promo|info|support|billing|receipts?|updates?|alerts?|hello|team|offers?|deals?)([._+-]|@)|@[^@\s]*\b(news|mail|em|email|e|mkt|marketing|info|notify|notifications?)\.[a-z]/i;
const metaOf = (i) => { try { return typeof i.meta === 'string' ? JSON.parse(i.meta || '{}') : i.meta || {}; } catch { return {}; } };
const isPromo = (i) => i.source === 'mail' && AUTO_MAIL.test(String(metaOf(i).email || ''));
const inbAll = () => (Array.isArray(D.inboxAll) ? D.inboxAll : []).filter((i) => !S.gone.has(`i${i.id}`));
// New since Kai last opened Входящие (kept per device): the counter on the pill and the phone icon.
const seenAt = () => Number(LS.get('mf_inbox_seen')) || 0;
function markInboxSeen() { const top = inbAll()[0]; if (top) LS.set('mf_inbox_seen', String(top.created_at)); inboxBadge(); }
function inboxNew() { const t = seenAt(); return inbAll().filter((i) => i.created_at > t && !isPromo(i)).length; }
function inboxBadge() {
  const n = S.route === 'inbox' ? 0 : inboxNew(), lab = n ? `Входящие, новых ${n}` : 'Входящие';
  document.querySelectorAll('[data-nav="inbox"]').forEach((b) => {
    let c = b.querySelector('.cnt-b');
    if (!n) { c?.remove(); } else { if (!c) { c = document.createElement('span'); c.className = 'cnt-b num'; b.appendChild(c); } c.textContent = n > 99 ? '99+' : String(n); }
    b.setAttribute('aria-label', lab);
  });
}
function inbText(i) {
  const m = metaOf(i), subj = m.subject || '';
  return clean(subj && String(i.text || '').startsWith(subj) ? String(i.text).slice(subj.length) : i.text);
}
function inbRow(i) {
  const [k, lab] = INB_ST[i.status] || ['', ''], m = metaOf(i), [cn, ic] = CH[i.source] || [i.source, 'chat'];
  const who = i.source === 'group' || m.group ? (m.lastSender ? `${m.lastSender} в «${m.title || i.name}»` : i.name) : i.name;
  return `<button class="inb-row ${WAIT_ST.includes(i.status) ? 'wait' : ''} ${i.created_at > seenAt() ? 'fresh' : ''}" type="button" data-inb="${esc(i.id)}">
    <span class="ava g-${hashG(i.name || i.chat_id)}" style="--s:36px" aria-hidden="true">${esc(initials(i.name || i.chat_id))}</span>
    <span class="grow"><span class="r1"><b class="clamp1">${txt(who) || 'Без имени'}</b><small class="num">${hm(i.created_at)}</small></span>
      ${m.subject ? `<span class="subj clamp1">${txt(m.subject)}</span>` : ''}<span class="tx clamp2">${esc(scrub(inbText(i))) || 'Без текста'}</span>
      <span class="r2"><span class="chip gl">${I(ic, 11)}${esc(cn)}</span>${lab ? stChip(k, lab) : ''}</span></span>
  </button>`;
}
const fresh15 = (x) => Boolean(x?.at && Date.now() - x.at < 15 * 60000);
const waWeb = () => fresh15(D.web?.whatsapp);
const igOn = () => fresh15(D.web?.instagram);
const waOn = () => D.wa?.state === 'open' || (D.wa?.linked && D.wa?.state === 'connecting') || waWeb();
// Where Zalo is read from: an open Zalo Web tab or the Mac app. Nothing is opened by itself.
function zaloLine() {
  const z = D.zalo;
  if (z?.at && Date.now() - z.at < 15 * 60000) return `Zalo читаю ${z.via === 'web' ? 'из вкладки Zalo в Chrome' : 'из приложения Zalo на Mac'}.`;
  return 'Zalo: держи приложение Zalo открытым на Mac, и сообщения появятся здесь.';
}
function renderInbox() {
  const u = S.ui.inb, all = inbAll();
  const base = all.filter((i) => u.promo || !isPromo(i));
  const byCh = (c) => base.filter((i) => c === 'all' || i.source === c);
  const list = byCh(u.ch).filter((i) => u.st === 'all' || (u.st === 'wait' ? WAIT_ST.includes(i.status) : u.st === 'replied' ? i.status === 'replied' : !WAIT_ST.includes(i.status)));
  const wait = all.filter((i) => WAIT_ST.includes(i.status)).length, today = all.filter((i) => isoDay(i.created_at) === isoDay(Date.now()) && !isPromo(i)).length;
  const promo = all.filter(isPromo).length;
  const chip = (id, name, n, soon) => `<button class="fp" type="button" ${soon ? 'disabled aria-disabled="true"' : `data-inbch="${id}" aria-pressed="${u.ch === id}"`}>${id !== 'all' ? I((CH[id] || [0, 'chat'])[1], 13) : ''}${esc(name)}<span class="num">${soon ? 'скоро' : n}</span></button>`;
  const feed = need(['inboxAll'], () => {
    if (!list.length) return emptyBox('inbox', u.st === 'wait' ? 'Никто не ждёт ответа' : 'Сообщений нет', u.ch === 'all' ? 'Новые сообщения из Telegram и почты появятся здесь' : 'В этом канале пока пусто');
    let day = '';
    return `<div class="inb-list">${list.slice(0, 150).map((i) => { const d = isoDay(i.created_at), h = d !== day ? `<div class="dayh">${cap1(dayWord(i.created_at))}</div>` : ''; day = d; return h + inbRow(i); }).join('')}</div>`;
  }, skRows(8, 64));
  return `${ph('Входящие', D.inboxAll ? `${today} за сегодня · ${wait} ${plural(wait, 'ждёт', 'ждут', 'ждут')} ответа · рассылки ${u.promo ? 'показаны' : 'скрыты'}` : 'Почта и мессенджеры в одной ленте')}
  <div class="filters" role="group" aria-label="Канал">${chip('all', 'Все', base.length)}${['telegram', 'group', 'mail', 'zalo', 'instagram'].map((c) => chip(c, CH[c][0], byCh(c).length)).join('')}${waOn() ? chip('whatsapp', 'WhatsApp', byCh('whatsapp').length) : `<button class="fp fp-add" type="button" data-wa>${I('plus', 13)}Подключить WhatsApp</button>`}</div>
  <div class="toolbar"><div class="seg" role="group" aria-label="Что показать">${[['all', 'Все'], ['wait', 'Ждут ответа'], ['replied', 'Отвечено']].map(([id, n]) => `<button type="button" data-inbst="${id}" aria-pressed="${u.st === id}">${n}</button>`).join('')}</div>
    <div class="right"><button class="pill-sm" type="button" data-inbpromo aria-pressed="${u.promo}">${u.promo ? 'Скрыть рассылки' : `Показать рассылки · ${promo}`}</button></div></div>
  <p class="muted inb-note">ИИ складывает сюда всё тихо, без карточек в боте, как ты просил 11.11. ${zaloLine()} ${(() => { const l = [waWeb() && 'WhatsApp', igOn() && 'Instagram'].filter(Boolean); return l.length ? `${l.join(' и ')} читаю из Chrome на Mac, переписки не открываю.` : ''; })()} ${D.wa?.state === 'open' ? `WhatsApp на связи${D.wa?.me ? ` (${esc(D.wa.me)})` : ''}. <button class="linkbtn" type="button" data-wa>Настройки WhatsApp</button>` : ''}</p>
  ${igcLine()}
  <section class="panel inb-panel">${feed}</section>`;
}
// WhatsApp pairing: the mainframe becomes a linked device of Kai's WhatsApp, like WhatsApp Web.
let waPoll = null;
// Instagram comments through the official API (audit 4.12.2026: «напишите ИИ в комментариях» → a lead).
function igcLine() {
  const g = D.igc; if (!g) return '';
  if (!g.connected) return `<button class="banner link igc-b" type="button" data-igc><span class="xi">${I('camera', 18)}</span><span><b>Подключить комментарии Instagram</b><small>Кто напишет «${esc((g.codewords || ['ИИ'])[0])}» под постом, сам попадёт в Продажи как заявка</small></span>${I('chevR', 16)}</button>`;
  return `<p class="muted igc-l">${I(g.error ? 'alert' : 'camera', 13)} Комментарии Instagram${g.username ? ` @${esc(g.username)}` : ''}: ${g.error ? `<span class="down">${esc(g.error)}</span>` : g.last_check ? `проверено ${when(g.last_check)}` : 'первая проверка через минуту'} · кодовые слова ${(g.codewords || []).map((w) => `«${esc(w)}»`).join(', ')}. <button class="linkbtn" type="button" data-igc>Настройки</button></p>`;
}
function igcDrawer() {
  const g = D.igc || {};
  const words = `<form class="form" data-form="igc-words" autocomplete="off"><label class="fld">Кодовые слова<input class="inp" name="words" value="${esc((g.codewords || ['ИИ']).join(', '))}" maxlength="200"></label><small class="muted">Через запятую. Слова из постов вида «Напишите «X» в комментариях» добавляются сами.</small><button class="btn" type="submit">${I('check', 14)}Сохранить слова</button></form>`;
  const body = g.connected
    ? `${okLine(g.error ? 'alert' : 'check', g.error ? `Не получилось: ${esc(g.error)}` : `Подключено${g.username ? `: @${esc(g.username)}` : ''}`, g.last_check ? `Проверяю каждые 10 минут, последний раз ${when(g.last_check)}` : 'Первая проверка через минуту')}
      <p class="ps-p">Каждый новый комментарий под твоими постами падает во «Входящие». Комментарий с кодовым словом сразу становится сделкой «Новая заявка» в Продажах, а тебе приходит сообщение в бот. Людям сам ничего не пишу. Ответ из пульта уходит ответом под их комментарий.</p>
      <p class="ps-p">Рилсы с готовым видео выходят в Instagram сами, когда ты одобришь их в пачке. Посты, которые ты выложил сам, пульт находит и отмечает «Вышел» со ссылкой.</p>
      ${words}
      <div class="r2 gap" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" data-igc-check>${I('refresh', 14)}Проверить сейчас</button><button class="btn danger" type="button" data-igc-off>${I('x', 14)}Отключить</button></div>`
    : `<p class="ps-p">Комментарии читаются через официальный API Instagram, без браузера. Это бесплатно. Нужен один ключ (токен), его выдаёт Meta за пару минут.</p>
      <ol class="ps-steps">
        ${step(1, 'Проверь, что Instagram профессиональный: в приложении <b>Настройки → Тип аккаунта и инструменты</b>. Подойдёт «Бизнес» или «Автор»')}
        ${step(2, 'Открой <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener">developers.facebook.com/apps</a> и нажми «Создать приложение». Назови его как угодно, вариант использования выбери про Instagram (управление сообщениями и контентом)')}
        ${step(3, 'В приложении слева: <b>Instagram → Настройка API со входом через Instagram</b> (API setup with Instagram login)')}
        ${step(4, 'Добавь свой аккаунт и нажми <b>Сгенерировать токен</b> (Generate token) рядом с ним. Войди в Instagram и разреши доступ к комментариям')}
        ${step(5, 'Скопируй токен и вставь ниже. Он живёт 60 дней, мейнфрейм сам продлевает его раз в неделю')}
      </ol>
      <p class="muted" style="font-size:12px;margin:6px 0 12px">Проверка приложения в Meta не нужна: ты читаешь свой аккаунт. Если Meta попросит роль, добавь свой Instagram в <b>Роли приложения → Тестировщики Instagram</b> и подтверди приглашение в Instagram.</p>
      ${g.error ? `<p class="down" style="font-size:12px;margin-bottom:10px">${esc(g.error)}</p>` : ''}
      <form class="form" data-form="igc-token" autocomplete="off"><label class="fld">Токен Instagram<input class="inp" type="password" name="token" autocomplete="off" spellcheck="false" placeholder="IG…"></label><button class="btn pri" type="submit">${I('check', 14)}Подключить</button><small class="muted">Токен уйдёт на сервер и больше нигде не покажется</small></form>`;
  return `<aside class="drawer g-magenta" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('camera', 12)}Instagram</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${g.connected ? 'Комментарии Instagram' : 'Подключить комментарии Instagram'}</h2><p>Комментарии, заявки и выход рилсов</p></div>
    <div class="dr-body"><section class="dr-s">${body}</section></div>
  </aside>`;
}
// Threads through the official API (4.12.2026): Metricool is not used since 18.11, approved posts go out from the mainframe.
function thrLine() {
  const g = D.thr; if (!g) return '';
  if (!g.connected) return `<button class="banner link igc-b" type="button" data-thr><span class="xi">${I('chat', 18)}</span><span><b>Подключить Threads</b><small>${g.waiting ? `${num(g.waiting)} ${plural(g.waiting, 'пост ждёт', 'поста ждут', 'постов ждут')}. ` : ''}Одобренные посты будут выходить сами, без Metricool и браузера</small></span>${I('chevR', 16)}</button>`;
  return `<p class="muted igc-l">${I(g.error ? 'alert' : 'chat', 13)} Threads${g.username ? ` @${esc(g.username)}` : ''}: ${g.error ? `<span class="down">${esc(g.error)}</span>` : 'одобренные посты выходят сами'}. <button class="linkbtn" type="button" data-thr>Настройки</button></p>`;
}
function thrDrawer() {
  const g = D.thr || {};
  const back = g.redirect || `${location.origin}/app/`;
  const appForm = `<form class="form" data-form="thr-app" autocomplete="off"><label class="fld">ID приложения Threads<input class="inp" name="app_id" inputmode="numeric" autocomplete="off" spellcheck="false"></label><label class="fld">Секрет приложения Threads<input class="inp" type="password" name="app_secret" autocomplete="off" spellcheck="false"></label><button class="btn pri" type="submit">${I('check', 14)}Сохранить</button><small class="muted">Секрет уйдёт на сервер и больше нигде не покажется</small></form>`;
  const tokenForm = `<form class="form" data-form="thr-token" autocomplete="off"><label class="fld">Токен Threads<input class="inp" type="password" name="token" autocomplete="off" spellcheck="false"></label><button class="btn" type="submit">${I('check', 14)}Подключить токеном</button></form>`;
  const body = g.connected
    ? `${okLine(g.error ? 'alert' : 'check', g.error ? `Не получилось: ${esc(g.error)}` : `Подключено${g.username ? `: @${esc(g.username)}` : ''}`, g.last_check ? `Сверяю каждые 30 минут, последний раз ${when(g.last_check)}` : 'Первая проверка через минуту')}
      <p class="ps-p">Пост в Threads выходит сам, когда ты его одобрил: в пачке завода, кнопкой «Опубликовать» или по плану. Без твоего «да» ничего не уходит. Если выложил пост сам, пульт найдёт его в Threads и отметит «Вышел».</p>
      ${g.quota ? `<p class="muted" style="font-size:12.5px;margin:0 0 12px">За сутки вышло ${num(g.quota.used)} из ${num(g.quota.total)} возможных</p>` : ''}
      <div class="r2 gap" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" data-thr-check>${I('refresh', 14)}Проверить сейчас</button><button class="btn danger" type="button" data-thr-off>${I('x', 14)}Отключить</button></div>`
    : `<p class="ps-p">Threads подключается через официальный API Meta, бесплатно. Нужно то же приложение Meta, что и для Instagram, и минут 5.</p>
      <ol class="ps-steps">
        ${step(1, 'Открой <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener">developers.facebook.com/apps</a>, своё приложение, <b>Варианты использования → Добавить</b> и выбери доступ к API Threads (Access the Threads API). Отметь разрешения <b>threads_basic</b>, <b>threads_content_publish</b>, <b>threads_read_replies</b>, <b>threads_manage_replies</b>')}
        ${step(2, `В настройках Threads в этом же приложении вставь адрес возврата во все поля с адресами (Redirect Callback, Uninstall, Delete): <b>${esc(back)}</b>`)}
        ${step(3, '<b>Роли приложения → Роли → Добавить людей → Тестировщик Threads</b>, впиши свой ник. Потом в Threads: <b>Настройки → Аккаунт → Разрешения сайтов → Приглашения</b> и прими')}
        ${step(4, 'Скопируй <b>ID приложения Threads</b> и <b>секрет приложения Threads</b> из настроек Threads и вставь ниже')}
        ${step(5, 'Нажми «Войти через Threads» с компьютера, в браузере, где открыт пульт, и разреши доступ')}
      </ol>
      ${g.error ? `<p class="down" style="font-size:12.5px;margin-bottom:10px">${esc(g.error)}</p>` : ''}
      ${g.app ? `${okLine('check', 'Приложение сохранено', 'Осталось войти')}<button class="btn pri" type="button" data-thr-login>${I('chat', 14)}Войти через Threads</button><details class="fold gap"><summary>Поменять ID и секрет</summary>${appForm}</details>` : appForm}
      <details class="fold gap"><summary>Уже есть токен Threads</summary>${tokenForm}</details>`;
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('chat', 12)}Threads</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${g.connected ? 'Threads подключён' : 'Подключить Threads'}</h2><p>Одобренные посты выходят сами</p></div>
    <div class="dr-body"><section class="dr-s">${body}</section></div>
  </aside>`;
}
function waDrawer() {
  const w = D.wa || { state:'off' };
  const body = w.state === 'qr' && w.qr ? `<div class="wa-qr"><img src="${esc(w.qr)}" alt="QR-код для привязки WhatsApp" width="260" height="260"></div>
      <ol class="ps-steps">${step(1, 'Открой WhatsApp на телефоне')}${step(2, 'Настройки → Связанные устройства → Привязка устройства')}${step(3, 'Наведи камеру на этот код. Он обновляется сам')}</ol>`
    : w.state === 'open' ? `${okLine('check', `WhatsApp на связи${w.me ? `: ${esc(w.me)}` : ''}`, 'Новые сообщения складываются во «Входящие» тихо. Ответить можно прямо из пульта')}
      <button class="btn danger gap" type="button" data-wa-unlink>${I('x', 15)}Отвязать WhatsApp</button>`
    : w.state === 'connecting' ? `<div class="wa-wait">${skRows(1, 44)}<p class="muted">Подключаюсь к WhatsApp…</p></div>`
    : `<p class="ps-p">Пульт станет связанным устройством твоего WhatsApp, как WhatsApp Web. Он будет только складывать новые сообщения во «Входящие», а отвечать будет только то, что ты сам напишешь здесь.</p>
      <p class="ps-p">Это неофициальный способ: WhatsApp его не запрещает явно, но и не поддерживает. Отвязать можно в любой момент здесь или в телефоне.</p>
      ${w.error ? `<p class="down" style="font-size:12px;margin-bottom:10px">${esc(w.error)}</p>` : ''}
      <button class="btn pri" type="button" data-wa-link>${I('chat', 15)}Подключить и показать QR</button>`;
  return `<aside class="drawer g-emerald" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('chat', 12)}WhatsApp</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${w.state === 'open' ? 'WhatsApp подключён' : 'Подключить WhatsApp'}</h2><p>Сообщения во «Входящие», ответы из пульта</p></div>
    <div class="dr-body"><section class="dr-s">${body}</section></div>
  </aside>`;
}
// While pairing, the status is asked every 3 seconds (the QR changes about every 20).
function waWatch() {
  clearInterval(waPoll);
  waPoll = setInterval(async () => {
    if (S.drawer?.type !== 'wa') { clearInterval(waPoll); return; }
    await load(['wa']); renderDrawer();
    if (D.wa?.state === 'open') { clearInterval(waPoll); toast('WhatsApp подключён'); render({ calm:true }); }
  }, 3000);
}

// One message in full: the chat around it (Telegram), a reply in Kai's name, a draft from the AI.
function msgDrawer(id) {
  const i = inbAll().find((x) => String(x.id) === String(id)) || (Array.isArray(D.inbox) ? D.inbox : []).find((x) => String(x.id) === String(id)); if (!i) return '';
  const m = metaOf(i), [cn, ic] = CH[i.source] || [i.source, 'chat'], [k, lab] = INB_ST[i.status] || ['', ''];
  const h = S.past[`inb${i.id}`];
  const hist = i.source === 'mail' ? '' : !h ? skRows(3, 40) : h.err ? `<p class="muted" style="font-size:12px">${esc(h.err)}</p>` : h.items.length ? `<div class="chat">${h.items.map((x) => `<div class="bub ${x.out ? 'me' : 'ai'}"><div>${esc(scrub(clean(x.text, true)))}</div><small class="muted">${when(x.date)}</small></div>`).join('')}</div>` : '<p class="muted" style="font-size:12px">Других сообщений нет</p>';
  const draft = S.past[`draft${i.id}`];
  return `<aside class="drawer g-blue" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="r1l"><span class="chip">${I(ic, 12)}${esc(cn)}</span>${lab ? stChip(k, lab) : ''}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(i.source === 'group' && m.title ? m.title : i.name) || 'Без имени'}</h2>
      <p>${m.email ? `${esc(m.email)} · ` : ''}${when(i.created_at)}</p>
    </div>
    <div class="dr-body">
      ${m.subject ? `<section class="dr-s"><h3>Тема</h3><b>${txt(m.subject)}</b></section>` : ''}
      <section class="dr-s"><h3>Сообщение</h3><div class="ask-text">${linkify(inbText(i)) || 'Без текста'}</div></section>
      ${i.source === 'mail' ? '' : `<section class="dr-s"><h3>Переписка</h3>${hist}</section>`}
      ${i.source === 'zalo' ? `<section class="dr-s"><h3>Ответить</h3><p class="muted" style="font-size:12px">В Zalo отвечай в самом приложении: пульт Zalo только читает.</p></section>` : `<section class="dr-s"><h3>Ответить от твоего имени</h3>
        <form class="form" data-form="reply" data-id="${esc(i.id)}"><label class="vh" for="rpm${esc(i.id)}">Ответ</label><textarea class="inp" enterkeyhint="send" id="rpm${esc(i.id)}" name="text" data-keep="rpm-${esc(i.id)}" placeholder="${i.source === 'mail' ? 'Ответ письмом, в той же цепочке' : 'Твой ответ'}" style="min-height:84px">${draft?.text ? esc(draft.text) : ''}</textarea>
        <div class="r2" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" type="submit">${I('send', 15)}Отправить</button><button class="btn" type="button" data-suggest="${esc(i.id)}" ${draft?.busy ? 'disabled' : ''}>${I('ai', 15)}${draft?.busy ? 'Пишу черновик…' : 'Черновик от ИИ'}</button>${['ignored', 'replied'].includes(i.status) ? '' : `<button class="btn" type="button" data-ignore="${esc(i.id)}">${I('x', 15)}Пропустить</button>`}</div></form>
        <small class="muted" style="display:block;margin-top:8px">Ответ уходит сразу от твоего имени${i.source === 'whatsapp' ? ' в WhatsApp' : ''}.</small></section>`}
    </div>
  </aside>`;
}
// The list carries the first 400 characters: a long message is fetched whole when its drawer opens.
async function loadMsgFull(id) {
  const i = inbAll().find((x) => String(x.id) === String(id)); if (!i || !i.cut) return;
  try { const full = await api(`/api/inbox/${id}`); Object.assign(i, full, { cut:false }); if (S.drawer?.type === 'msg' && String(S.drawer.id) === String(id)) renderDrawer(); }
  catch { /* the short text stays */ }
}
async function loadMsgHistory(id) {
  loadMsgFull(id);
  const i = inbAll().find((x) => String(x.id) === String(id)); if (!i || i.source === 'mail' || S.past[`inb${id}`]) return;
  try { const items = await api(`/api/inbox/${id}/history`); S.past[`inb${id}`] = { items: (Array.isArray(items) ? items : []).slice(-12) }; }
  catch (e) { if (e instanceof AuthError) return; S.past[`inb${id}`] = { err: e.message }; }
  if (S.drawer?.type === 'msg') renderDrawer();
}

/* ================= Маркетинг: Обзор ================= */
const NET = { instagram:['Instagram', 'camera'], youtube:['YouTube', 'chart'], threads:['Threads', 'chat'], telegram:['Telegram', 'send'], tiktok:['TikTok', 'megaphone'], linkedin:['LinkedIn', 'briefcase'], facebook:['Facebook', 'users'] };
const netName = (n) => clean(D.content?.networks?.[n]) || (NET[n] || [n])[0] || 'Сеть';
const netIc = (n) => (NET[n] || [0, 'doc'])[1];
const POST_ST = { draft:['free', 'черновик'], scheduled:['wait', 'в плане'], sending:['wait', 'отправляется'], published:['ok', 'вышел'], failed:['bad', 'ошибка'], metricool_draft:['free', 'черновик'] };
/* ================= Маркетинг: флоу ================= */
// The marketing conveyor from an idea to a lead in the CRM (Kai, 27.11.2026). Live: whoever runs now glows
// and work runs along the lines to the next stage; the gate glows while posts wait for Kai's «да».
const DAY0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
// «0 11,13,15 * * *» → «в 11, 13, 15»; «30 7 * * *» → «каждый день в 07:30»; «0 10 * * 1» → «пн в 10:00».
function cronText(c) {
  const [m, h, dom, , dow] = String(c || '').split(/\s+/);
  if (!h || /[*/]/.test(h) || dom !== '*') return '';
  const hs = h.split(',');
  const t = hs.length > 1 ? `в ${hs.join(', ')}` : `в ${hs[0].padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
  const days = { 0:'вс', 1:'пн', 2:'вт', 3:'ср', 4:'чт', 5:'пт', 6:'сб', 7:'вс' };
  return dow && dow !== '*' ? `${dow.split(',').map((d) => days[d] || d).join(', ')} ${t}` : hs.length > 1 ? t : `каждый день ${t}`;
}
const taskBy = (re) => (D.tasks || []).find((t) => t.enabled && re.test(t.name || ''));
const sched = (re, dflt) => { const t = taskBy(re); return (t && cronText(t.cron)) || dflt; };
const isProj = (r, name) => projMatch(r.project, name);
// Who in the conveyor a running task belongs to.
const FLOW_RUN = {
  ideas:(r) => /иде[яи]|конкурент/i.test(r.prompt || ''),
  report:(r) => /сводка по соцсетям/i.test(r.prompt || ''),
  smm:(r) => isProj(r, 'Соцсети') && !FLOW_RUN.ideas(r) && !FLOW_RUN.report(r),
  video:(r) => isProj(r, 'Видео'),
  sites:(r) => isProj(r, 'Сайты') || /блог everydayagent/i.test(r.prompt || ''),
  ads:(r) => isProj(r, 'Реклама'),
};
const MKT_PROJ = ['Соцсети', 'Видео', 'Сайты', 'Реклама'];
const sinceMin = (t) => { const m = Math.max(1, Math.round((Date.now() - (toTs(t) || Date.now())) / 60000)); return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`; };
const runWhat = (r) => clean(r.progress?.text || String(r.prompt || '').replace(/^⏰\s*/, '')).slice(0, 90);

function flowState() {
  const runs = running().filter((r) => r.status === 'running');
  const runOf = (k) => runs.find(FLOW_RUN[k]);
  const today = worklog().filter((w) => (toTs(w.at) || 0) >= DAY0() && /выложен/i.test(w.status || ''));
  const outN = (re, proj) => today.filter((w) => re.test(w.title || '') && (!proj || projMatch(w.project, proj))).length;
  const screens = outN(/скрин-пост|threads/i, 'Соцсети');
  const asks = asked().filter((a) => MKT_PROJ.some((n) => projMatch(a.project, n)));
  const leads = clients().filter((c) => /^сайт/i.test(c.source || ''));
  const leadsToday = leads.filter((c) => (toTs(c.created_at) || 0) >= DAY0());
  const fresh = leads.find((c) => Date.now() - (toTs(c.created_at) || 0) < 15 * 60000);
  return {
    runs, asks, run: Object.fromEntries(Object.keys(FLOW_RUN).map((k) => [k, runOf(k)])),
    out: { threads: screens, linkedin: outN(/скрин-пост|linkedin/i, 'Соцсети'), insta: outN(/instagram|рилс/i), blog: outN(/блог|blog|стать/i) },
    leads, leadsToday, fresh, gen: D.content?.generating || D.content?.ideasBusy,
  };
}
// Which lines carry work right now: from the one who works to the next stage.
const FLOW_EDGES = [['ideas', 'smm'], ['ideas', 'video'], ['ideas', 'sites'], ['report', 'smm'], ['smm', 'gate'], ['video', 'gate'], ['sites', 'blog', 'auto'], ['gate', 'threads'], ['gate', 'linkedin'], ['gate', 'insta'], ['threads', 'form'], ['linkedin', 'form'], ['insta', 'form'], ['blog', 'form'], ['ads', 'form'], ['form', 'crm']];
function flowHot(f) {
  const hot = [];
  if (f.run.ideas || f.gen) hot.push(['ideas', 'smm']);
  if (f.run.report) hot.push(['report', 'smm']);
  if (f.run.smm || f.gen) hot.push(['smm', 'gate']);
  if (f.run.video) hot.push(['video', 'gate']);
  if (f.run.sites) hot.push(['sites', 'blog']);
  if (f.run.ads) hot.push(['ads', 'form']);
  if (f.fresh) hot.push(['form', 'crm']);
  return hot;
}
// Every flow on the page registers its lines and which of them carry work now; drawFlow draws them all.
const FLOWS = {};
const flowCol = (t, nodes) => `<div class="fl-col"><h3>${t}</h3><div class="fl-st">${nodes}</div></div>`;
// The «ждёт тебя» card: the first waiting question with its buttons, or a quiet line about the rule.
function flowGate(id, asks, idle, o = {}) {
  const a = asks[0], on = asks.length || o.wait;
  const attrs = a ? `data-askopen="${esc(a.id)}"` : o.deal ? `data-deal="${esc(o.deal)}"` : `data-nav="${o.nav || 'home'}"`;
  return `<button class="fl-n fl-gate ${on ? 'wait' : ''}" type="button" id="fl-${id}" ${attrs}><span class="fl-ava" style="--c:#b8873a">${I('help', 19)}</span><span class="fl-t"><b>${asks.length ? `Ждёт тебя: ${asks.length}` : o.title || 'Ждёт тебя'}</b><small>${a ? esc(clean(a.question || a.title).slice(0, 70)) : esc(idle)}</small></span>${a ? `<span class="fl-acts">${(a.choices || []).slice(0, 3).map((c, i) => `<span class="${i ? '' : 'pri'}">${esc(c)}</span>`).join('')}</span>` : ''}</button>`;
}
// The line above the board: who works now, else what waits for Kai, else when the next task runs.
function flowBar(now, role, asks, idle) {
  return now ? `<i class="fl-dot"></i><b>${esc(role(now))}</b><span>${esc(runWhat(now))} · ${sinceMin(now.started_at)}</span>`
    : asks.length ? `<i class="fl-dot w"></i><b>Ждёт тебя</b><span>${asks.length} ${plural(asks.length, 'вопрос', 'вопроса', 'вопросов')}: ${esc(clean(asks[0].question || asks[0].title).slice(0, 80))}</span>`
    : `<i class="fl-dot off"></i><b>Все свободны</b><span>${esc(idle)}</span>`;
}
function flowPanel({ key, title, sub, bar, cols, body, edges, hot, legend }) {
  FLOWS[key] = { edges, hot };
  return `<section class="panel fl" aria-labelledby="fl-h-${key}">
    <div class="p-h"><span class="p-ic">${I('layers', 12)}</span><div><h2 id="fl-h-${key}">${title}</h2><div class="sub">${sub}</div></div></div>
    <div class="fl-now" role="status">${bar}</div>
    <div class="fl-board ${body ? 'fl-tree' : ''}" data-flow="${key}"><svg class="fl-wires" aria-hidden="true"></svg>${body || `<div class="fl-cols" style="--cols:${cols.length}">${cols.join('')}</div>`}</div>
    <div class="fl-leg"><span><i class="g"></i>работает сейчас</span><span><i class="y"></i>ждёт твоего решения</span>${legend === false ? '' : `<span><i class="d"></i>${legend || 'пунктир: выходит сам'}</span>`}</div>
  </section>`;
}
function flowNode(id, ic, color, name, sub, o = {}) {
  const r = o.run;
  const line = r ? `<small class="fl-live">${esc(runWhat(r) || 'работает')}<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span></small>` : `<small>${o.html ? sub : esc(sub)}</small>`;
  const attrs = o.proj ? `data-proj="${esc(o.proj.id)}"` : o.deal ? `data-deal="${esc(o.deal)}"` : `data-nav="${o.nav || 'marketing/smm'}"`;
  return `<button class="fl-n ${r ? 'run' : ''} ${o.wait ? 'wait' : ''}" type="button" id="fl-${id}" ${attrs} aria-label="${esc(name)}: ${esc(r ? `работает, ${runWhat(r)}` : o.html ? sub.replace(/<[^>]+>/g, '') : sub)}">
    <span class="fl-ava ${o.avaHtml ? 'own' : ''}" style="--c:${color}">${o.avaHtml || I(ic, 17)}</span><span class="fl-t"><b>${esc(name)}</b>${line}</span>${o.cnt != null ? `<span class="fl-c num">${o.cnt}</span>` : ''}</button>`;
}
function flowHtml() {
  const f = flowState(), pj = (n) => projByName(n);
  const now = f.runs.filter((r) => Object.values(FLOW_RUN).some((fn) => fn(r)))[0];
  const nextT = (D.tasks || []).filter((t) => t.enabled && t.next_run && mktTask(t)).sort((x, y) => x.next_run - y.next_run)[0];
  const role = (r) => empName(shownProj(projById(r.project_id)) || { name: r.project });
  const lead = f.leads[0];
  return flowPanel({
    key:'mkt', title:'Как работает маркетинг', sub:'От идеи до заявки в Продажах. Горит тот, кто работает сейчас', edges: FLOW_EDGES, hot: flowHot(f),
    bar: flowBar(now, role, f.asks, nextT ? `дальше: ${clean(nextT.name).slice(0, 60)}, ${when(nextT.next_run)}` : 'по расписанию ничего не ждёт'),
    cols: [
      flowCol('Идеи', flowNode('ideas', 'bulb', '#7a63c9', nekit() ? empName(nekit()) : 'Некит', sched(/конкурент/i, 'идеи и конкуренты'), { run: f.run.ideas, proj: pj('Мейнфрейм') }) + flowNode('report', 'chart', '#4f7bbf', nickOf('Соцсети'), `сводка соцсетей ${sched(/сводка по соцсетям/i, 'каждое утро')}`, { run: f.run.report, proj: pj('Соцсети') })),
      flowCol('Создание', flowNode('smm', 'chat', '#c9638a', nickOf('Соцсети'), `СММщик, посты ${sched(/скрин-пост/i, 'по плану')}`, { run: f.run.smm, proj: pj('Соцсети') }) + flowNode('video', 'film', '#c98a3a', nickOf('Видео'), 'видеомонтажёр, ролики по заказу', { run: f.run.video, proj: pj('Видео') }) + flowNode('sites', 'globe', '#3f9e86', nickOf('Сайты'), `разработчик, статья в блог ${sched(/блог/i, 'каждый день').replace('каждый день ', '')}`, { run: f.run.sites, proj: pj('Сайты') })),
      flowCol('Твоё «да»', flowGate('gate', f.asks, 'посты и ролики выходят только после твоего «да»', { nav:'marketing/factory' })),
      flowCol('Выход к людям', flowNode('threads', 'chat', '#5b5b5b', 'Threads', 'вышло сегодня', { cnt: f.out.threads }) + flowNode('linkedin', 'briefcase', '#2f6fb3', 'LinkedIn', 'вышло сегодня', { cnt: f.out.linkedin }) + flowNode('insta', 'camera', '#c0517a', 'Instagram', 'рилсы сегодня', { cnt: f.out.insta }) + flowNode('blog', 'doc', '#3f9e86', 'Блог', 'статьи сегодня', { cnt: f.out.blog, proj: pj('Сайты') }) + flowNode('ads', 'target', '#d0683f', nickOf('Реклама'), 'таргетолог, реклама Meta', { run: f.run.ads, proj: pj('Реклама') })),
      flowCol('Заявки', flowNode('form', 'inbox', '#6a5a4e', 'Форма на сайте', 'заявок сегодня', { cnt: f.leadsToday.length, nav:'crm' }) + flowNode('crm', 'clients', '#3f9e86', 'Продажи', lead ? `последняя: ${clean(lead.name)}` : 'заявки с сайта попадут сюда', { cnt: f.leads.length, nav:'crm' })),
    ],
  });
}

/* ================= CRM: река продаж ================= */
// Kai 3.12.2026: people flow from where they came, through the stage they are at, to money.
// The source is free text in the card («Сайт: … · meta / paid», «Знакомый Кая…»), so it is sorted into a few streams.
const RV_SRC = [
  ['meta', 'Реклама Meta', '#c9638a', /meta|facebook|\bfb\b|реклам|paid/i],
  ['yt', 'YouTube', '#e0645c', /youtu/i],
  ['th', 'Threads', '#b3a6ff', /threads/i],
  ['ig', 'Instagram', '#e07bb0', /insta/i],
  ['li', 'LinkedIn', '#2f6fb3', /linkedin/i],
  ['tg', 'Telegram', '#4fa8d6', /telegram|t\.me|канал|k \+ ai/i],
  ['wa', 'WhatsApp', '#3e9d5a', /whatsapp/i],
  ['fr', 'Знакомые', '#f6b955', /знаком|рекоменд|друг/i],
  ['site', 'Сайт', '#3f9e86', /сайт|site/i],
  ['oth', 'Другое', '#a9a29c', /./],
];
const rvSrc = (s) => RV_SRC.find(([, , , re]) => re.test(s || '')) || RV_SRC[RV_SRC.length - 1];
// Sum in the deals' own currency when they share one, else in rubles through the rates.
function rvSum(list) {
  const l = list.filter((c) => Number(c.amount)), curs = [...new Set(l.map((c) => c.currency || 'RUB'))];
  if (curs.length <= 1) return { v: l.reduce((a, c) => a + Number(c.amount), 0), cur: curs[0] || 'USD' };
  return dealSum(l);
}
// Video mode (Kai 3.12.2026, for filming): extra made-up people, one per source, two of them paid,
// the paid sums hidden. The CRM itself is not touched. On: ?video=1 or a double tap on the title; off: ?video=0.
const RV_DEMO = [
  { id:'demo1', name:'Алия', source:'Instagram', stage:'won' },
  { id:'demo2', name:'Тимур', source:'LinkedIn', stage:'won' },
  { id:'demo3', name:'Марат', source:'WhatsApp', stage:'booking' },
  { id:'demo4', name:'Дана', source:'Сайт', stage:'offer' },
  { id:'demo5', name:'Ерлан', source:'YouTube', stage:'talk' },
  { id:'demo6', name:'Айгерим', source:'Threads', stage:'noanswer' },
];
try { const v = new URLSearchParams(location.search).get('video'); if (v != null) localStorage.setItem('mf_video', v === '0' ? '' : '1'); } catch {}
const rvVideo = () => { try { return Boolean(localStorage.getItem('mf_video')); } catch { return false; } };
const rvMoney = (m) => (S.money ? `${fmtNum(m.v, m.cur)}${NB}${sign(m.cur)}` : `•••${NB}${sign(m.cur)}`);
function riverData() {
  const st = stages(), all = [...clients(), ...(rvVideo() ? RV_DEMO : [])].filter((c) => c.stage !== 'dup');
  const won = ['won', 'paid'], lostIds = NEG.filter((k) => k !== 'dup');
  const srcs = RV_SRC.map(([id, name, c]) => ({ id, name, c, ppl: all.filter((p) => rvSrc(p.source)[0] === id) })).filter((s) => s.ppl.length).sort((a, b) => b.ppl.length - a.ppl.length);
  const open = st.filter((s) => !CLOSED.includes(s.id)).map((s) => ({ id: s.id, name: s.name, c: s.c, ppl: all.filter((p) => p.stage === s.id) })).filter((s) => s.ppl.length);
  const paid = all.filter((p) => won.includes(p.stage)), lost = all.filter((p) => lostIds.includes(p.stage));
  const stg = [...open, { id:'won', name:'Оплачено', c:'#86db8f', ppl: paid, won:true }, ...(lost.length ? [{ id:'lost', name:'Не сложилось', c:'#ff8d8d', ppl: lost, lost:true }] : [])];
  const inWork = open.flatMap((s) => s.ppl);
  return { all, srcs, stg, inWork, paid, lost, pipe: rvSum(inWork), got: rvSum(paid), hidePaid: rvVideo() };
}
const rvWho = (p) => `${clean(p.name)}${Number(p.amount) && S.money ? `: ${fmtNum(Number(p.amount), p.currency || 'USD')}${NB}${sign(p.currency || 'USD')}` : ''}`;
let RV = null; // the streams of the drawn river, for clicks
function riverHtml() {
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
function drawRiver() {
  const board = document.querySelector('[data-river]'); if (!board) return;
  const svg = board.querySelector('svg'), NS = 'http://www.w3.org/2000/svg', still = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
function riverPick(i) {
  const s = RV?.[i], box = document.querySelector('.rv-pick'); if (!s || !box) return;
  document.querySelectorAll('.rv-svg [data-rv]').forEach((e) => e.classList.toggle('sel', e.dataset.rv === String(i)));
  box.innerHTML = `<b>${esc(s.title)}</b>${s.ppl.length ? s.ppl.map((p) => (String(p.id).startsWith('demo') ? `<span class="chip gl">${esc(clean(p.name))}<small>${esc(stageOf(p.stage).name.toLowerCase())}</small></span>` : `<button class="chip gl" type="button" data-deal="${esc(p.id)}">${esc(rvVideo() && ['won', 'paid'].includes(p.stage) ? clean(p.name) : rvWho(p))}<small>${esc(stageOf(p.stage).name.toLowerCase())}</small></button>`)).join('') : '<span class="muted">пока никого</span>'}`;
}
document.addEventListener('dblclick', (e) => { if (!e.target.closest?.('#rv-h')) return; try { localStorage.setItem('mf_video', rvVideo() ? '' : '1'); } catch {} render({ calm:true }); });
document.addEventListener('click', (e) => { const t = e.target.closest?.('.rv-svg [data-rv]'); if (t) riverPick(Number(t.dataset.rv)); });
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.rv-svg [data-rv]')) { e.preventDefault(); riverPick(Number(e.target.dataset.rv)); } });
addEventListener('resize', () => { if (document.querySelector('[data-river]')) drawRiver(); });

// Lines between the cards, drawn after the section renders (they follow the real card positions).
function drawFlow() {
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

function renderMktOverview() {
  const rep = D.social?.report, nets = (rep?.networks || []).filter((n) => n.followers != null);
  const netTiles = need(['social'], () => (nets.length ? nets.map((n) => { const [name, ic] = NET[n.network] || [n.network, 'chart']; const ch = n.followers_change == null ? null : Number(n.followers_change) || 0; return tile({ lab:esc(name), ic, icr:true, val: num(n.followers), cap: ch == null ? 'прирост за неделю появится после 7 дней сводок' : ch > 0 ? `<span class="up">+${ch}</span> за неделю` : ch < 0 ? `<span class="down">${ch}</span> за неделю` : 'без изменений за неделю' }); }).join('') : emptyBox('chart', 'Сводки пока нет', 'Она соберётся по расписанию')), [...Array(4)].map(() => '<div class="sk" style="height:92px;border-radius:16px"></div>').join(''));
  // Итоги недели: one line with the conclusion (the report's first advice), the rest under «Подробнее» (audit 4.12.2026).
  const summary = need(['social'], () => { if (!rep) return emptyBox('doc', 'Сводки пока нет', 'Некит соберёт её утром');
    const adv = (rep.advice || []).map((a) => (typeof a === 'string' ? a : a.text || a.title)).filter(Boolean);
    const main = adv[0] || rep.summary, more = adv[0] ? [rep.summary, ...adv.slice(1)].filter(Boolean) : [];
    return `<p class="wk-main"><span class="wk-l">Вывод</span>${txt(main)}</p>${more.length ? `<details class="fold"><summary>Подробнее · ещё ${more.length}</summary><ul class="tl" style="padding-left:18px">${more.map((a) => `<li>${txt(a)}</li>`).join('')}</ul></details>` : ''}`; });
  return `${phPlace(rep?.period ? `Соцсети за неделю ${esc(rep.period)}, заявки и работа ИИ` : 'Соцсети, заявки и работа ИИ')}
  ${need(['projects', 'home'], flowHtml, '<div class="sk" style="height:420px;border-radius:24px;margin-bottom:16px"></div>')}
  <section class="tiles" style="--n:${Math.max(3, Math.min(5, nets.length || 4))}" aria-label="Подписчики по сетям">${netTiles}</section>
  <div class="fin-a">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('chart', 12)}</span><div><h2>Итоги недели</h2><div class="sub">${rep?.generated_at ? `собрано ${when(rep.generated_at)}` : 'Сводка по соцсетям'}</div></div></div>${summary}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('inbox', 12)}</span><div><h2>Заявки</h2><div class="sub">Сайт, Instagram, WhatsApp</div></div></div>${need(['crm'], () => { const L = clients().filter((c) => /^(сайт|instagram|whatsapp)/i.test(c.source || '')), wk = L.filter((c) => (toTs(c.created_at) || 0) > Date.now() - 7 * 864e5).length, work = L.filter((c) => !CLOSED.includes(c.stage)).length, won = L.filter((c) => ['won', 'paid'].includes(c.stage)).length;
      return `<div class="lead-sum"><div><b class="num">${wk}</b><small>за неделю</small></div><div><b class="num">${work}</b><small>в работе</small></div><div><b class="num">${won}</b><small>оплатили</small></div></div><button class="btn gap" type="button" data-nav="crm">${I('clients', 15)}Открыть воронку</button>`; }, skRows(2, 60))}</section>
  </div>
  ${need(['crm', 'crmPosts'], postLeadsPanel, skRows(2, 60))}`;
}

/* ================= Маркетинг: СММ ================= */
const SMM_GROUPS = [
  { id:'draft', name:'Черновики', has:(st) => !['scheduled', 'sending', 'published', 'skipped'].includes(st) },
  { id:'plan', name:'По плану', has:(st) => ['scheduled', 'sending'].includes(st) },
  { id:'pub', name:'Вышли', has:(st) => st === 'published' },
];
const postAt = (p) => (p.status === 'published' ? toTs(p.published_at) : toTs(p.scheduled_at)) || null;
// Drafts older than a week (audit 4.12.2026): the batch takes the newest ones, and while there are more than
// two batches of drafts the factory stops writing new posts from ideas.
const oldDrafts = (list) => list.filter((p) => p.status === 'draft' && (toTs(p.created_at) || Date.now()) < Date.now() - 7 * DAY);
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : null);
// Post → lead (audit 4.12.2026): a deal keeps the post it came from (post_id: the link's mark or Kai's choice).
function postLeads() {
  const m = new Map();
  for (const c of clients()) { const k = Number(c.post_id); if (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(c); } }
  return m;
}
const leadWord = (n) => `${n} ${plural(n, 'заявка', 'заявки', 'заявок')}`;
// Posts as the CRM gives them ({ id, network, title, published_at, url, marked }): the content list holds only 80.
const postLabel = (p) => `${netName(p.network)} · ${p.published_at ? dShort(toTs(p.published_at)) : 'не вышел'} · ${clean(p.title || firstLine(p.text)).slice(0, 60) || 'без текста'}`;
// A post opens in the pult when the content list has it, else on its network, else it is just text.
function postRef(p, label, cls = 'lnk') {
  if ((D.content?.posts || []).some((x) => Number(x.id) === Number(p.id))) return `<button class="${cls}" type="button" data-post="${esc(p.id)}">${label}</button>`;
  const u = safeUrl(p.url);
  return u ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener">${label}</a>` : `<span>${label}</span>`;
}
function postLeadsPanel() {
  const m = postLeads(), pub = D.crmPosts?.posts || [];
  const top = [...m].map(([id, ds]) => ({ id, p: ds.find((c) => c.post)?.post, n: ds.length, paid: ds.filter(isWon).length })).sort((a, b) => b.paid - a.paid || b.n - a.n).slice(0, 3);
  const marked30 = pub.filter((p) => p.marked && (toTs(p.published_at) || 0) > Date.now() - 30 * DAY).length;
  const last = pub.find((p) => p.marked);
  const rows = top.map((x) => `<div class="lrow pl-r"><span class="grow"><b class="clamp1">${x.p ? postRef(x.p, txt(x.p.title) || 'Без текста') : `Пост №${x.id}, удалён`}</b><small>${x.p ? esc(netName(x.p.network)) : ''}${x.p?.published_at ? ` · ${dShort(toTs(x.p.published_at))}` : ''}</small></span><span class="pl-n"><b class="num">${leadWord(x.n)}</b>${x.paid ? `<small class="ok">оплатили ${x.paid}</small>` : ''}</span></div>`).join('');
  return `<section class="panel pl" aria-labelledby="pl-h"><div class="p-h"><span class="p-ic">${I('link', 12)}</span><div><h2 id="pl-h">Посты, которые приводят заявки</h2><div class="sub">Метка ставится сама, если в посте есть ссылка. Постов со ссылкой за 30 дней: ${marked30}</div></div></div>
    ${rows ? `<div class="mlist">${rows}</div>` : emptyBox('link', 'Пока ни одна заявка не пришла с поста', last ? `Последний пост со ссылкой вышел ${dShort(toTs(last.published_at))}. Если человек пришёл с поста без ссылки, отметь пост в сделке: «Изменить» → «С какого поста»` : 'Добавь ссылку в пост, и заявки с него будут видны здесь')}
  </section>`;
}
function postCard(p) {
  const [k, lab] = POST_ST[p.status] || ['free', p.status];
  const at = postAt(p), url = safeUrl(p.url);
  const time = p.status === 'published' ? `вышел ${when(at)}` : p.scheduled_at ? `${p.status === 'failed' ? 'должен был выйти' : 'выйдет'} ${when(p.scheduled_at)}` : `создан ${when(p.created_at)}`;
  return `<article class="pcard">
    <div class="pc-top"><span class="chip gl">${I(netIc(p.network), 12)}${esc(netName(p.network))}</span>${stChip(k, lab)}</div>
    <button class="pc-body" type="button" data-post="${esc(p.id)}"><span class="pc-t clamp2">${txt(firstLine(p.text)) || 'Без текста'}</span>${p.topic ? `<span class="chip gl pc-topic clamp1">${esc(topicName(p.topic))}</span>` : ''}<span class="pc-text">${txt(String(p.text || '').split('\n').slice(1).join(' '))}</span></button>
    ${p.status === 'failed' && p.error ? `<small class="down clamp2">${txt(p.error)}</small>` : ''}
    <small class="muted">${time}</small>${(() => { const ds = postLeads().get(Number(p.id)) || [], paid = ds.filter(isWon).length; return ds.length ? `<span class="pc-lead">${I('deals', 12)}${leadWord(ds.length)}${paid ? `, оплатили ${paid}` : ''}</span>` : ''; })()}
    <div class="pc-acts">${p.status === 'published' ? (url ? `<a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">${I('link', 13)}Открыть пост</a>` : '') : p.status === 'failed' ? `<button class="btn sm" type="button" data-publish="${esc(p.id)}">${I('send', 13)}Опубликовать снова</button>` : ''}</div>
  </article>`;
}
function renderSMM() {
  const c = D.content, posts = c?.posts || [];
  const nets = [...new Set(posts.map((p) => p.network))];
  const byNet = posts.filter((p) => S.ui.smmNet === 'all' || p.network === S.ui.smmNet);
  const gCount = (g) => byNet.filter((p) => g.has(p.status)).length;
  const head = phPlace(c ? `Посты: ${gCount(SMM_GROUPS[0])} в черновиках, ${gCount(SMM_GROUPS[1])} в плане, ${gCount(SMM_GROUPS[2])} вышли` : 'Посты, идеи и конкуренты');
  const filt = c ? `<div class="filters" role="group" aria-label="Сеть">${[['all', 'Все сети', posts.length], ...nets.map((n) => [n, netName(n), posts.filter((p) => p.network === n).length])].map(([id, name, n]) => `<button class="fp" type="button" data-net="${esc(id)}" aria-pressed="${S.ui.smmNet === id}">${esc(name)}<span class="num">${n}</span></button>`).join('')}</div>
    <div class="toolbar"><div class="seg" role="group" aria-label="Статус">${[['all', 'Все'], ...SMM_GROUPS.map((g) => [g.id, g.name])].map(([id, name]) => `<button type="button" data-pst="${id}" aria-pressed="${S.ui.smmSt === id}">${name}</button>`).join('')}</div></div>` : '';
  const gen = c?.generating ? `<div class="banner"><span class="xi">${I('bulb', 18)}</span><span><b>Пишу посты</b><small>${txt(c.generating.topic)}, это около минуты</small></span></div>` : '';
  // Approving lives in one place, the factory batch (audit 4.12.2026); here posts are read and edited.
  const nBatch = D.factory?.batch?.length;
  const toBatch = `<button class="banner link" type="button" data-nav="marketing/factory"><span class="xi">${I('check', 18)}</span><span><b>${nBatch ? `В пачке ждут ${nBatch}` : 'Одобрять посты в Заводе'}</b><small>Одобряй пачкой в «Заводе»: там видно, что и когда выйдет</small></span>${I('chevR', 16)}</button>`;
  const groups = need(['content'], () => {
    const gs = SMM_GROUPS.filter((g) => S.ui.smmSt === 'all' || g.id === S.ui.smmSt);
    const html = gs.map((g) => {
      const list = byNet.filter((p) => g.has(p.status)).sort((a, b) => (g.id === 'plan' ? (postAt(a) || 0) - (postAt(b) || 0) : (postAt(b) || b.created_at || 0) - (postAt(a) || a.created_at || 0)));
      if (!list.length && S.ui.smmSt === 'all' && g.id !== 'draft') return '';
      const lim = S.ui.posts, old = g.id === 'draft' ? oldDrafts(list).length : 0;
      return `<section class="pgroup"><div class="sec-h"><h2>${g.name}</h2><span class="cnt num">${list.length}</span>${old ? `<button class="pill-sm sec-r" type="button" data-act="drafts-clean">${I('x', 12)}Убрать старше 7 дней · ${old}</button>` : ''}</div>${list.length ? `<div class="pgrid">${list.slice(0, lim).map(postCard).join('')}</div>${list.length > lim ? `<button class="btn sm gap" type="button" data-act="more-posts">Показать ещё</button>` : ''}` : emptyBox('doc', g.id === 'draft' ? 'Черновиков нет' : 'Пусто', g.id === 'draft' ? 'Возьми идею в работу в «Заводе», и ИИ напишет посты' : 'Здесь появятся посты')}</section>`;
    }).join('');
    return html || emptyBox('doc', 'Постов нет', 'Возьми идею в работу в «Заводе»');
  }, skRows(3, 140));
  return `${head}${toBatch}${filt}${gen}${groups}`;
}
// Ideas and rivals are the factory's first step, so they live in «Завод» (audit 4.12.2026).
// Ideas: the 40 best, grouped by where they came from; repeats and old ones go to the archive on the server.
const IDEA_SRC = [['all', 'Все'], ['mine', 'Твои мысли'], ['rivals', 'Конкуренты'], ['best', 'Что зашло у тебя']];
const ideaSrc = (i) => (/^мысли|сесси/i.test(i.source || '') ? 'mine' : /конкурент/i.test(i.source || '') ? 'rivals' : /лучшие/i.test(i.source || '') ? 'best' : 'other');
const tmeUrl = (u) => (/^https:\/\/t\.me\/\S+$/.test(String(u || '')) ? String(u) : null);
// A rival's post that did better than that channel usually does: views against the channel's average.
function rivalHits(items) {
  return (items || []).flatMap((c) => (c.top || []).map((p) => ({ ...p, ch: c.title || c.username, x: c.avgViews ? p.views / c.avgViews : 1 })))
    .filter((p) => p.views && !/^\[/.test(p.text || '') && !RIVAL_ADS.test(p.text || '')).sort((a, b) => b.x - a.x || b.views - a.views).slice(0, 6);
}
// Ads and launch reminders get views from the push, not from the topic: they are not ideas.
const RIVAL_ADS = /erid|#реклама|реклама\b|партн[её]рск|розыгрыш|промокод|скидк|старт\S* (курса|потока|группы)|мастер-групп|набор (открыт|закрыва)|последнее напоминание|успейте/i;
const xTimes = (x) => `×${x.toFixed(1).replace('.', ',')}`;
function ideasPanels() {
  const c = D.content;
  const ideas = need(['content'], () => {
    const all = (c.ideas || []).filter((i) => i.status === 'new' && !S.gone.has(`idea${i.id}`)).sort((a, b) => (b.score || 0) - (a.score || 0));
    if (!all.length) return emptyBox('bulb', 'Идей нет', 'Некит соберёт новые утром');
    const cnt = (k) => (k === 'all' ? all.length : all.filter((i) => ideaSrc(i) === k).length);
    const src = IDEA_SRC.some(([k]) => k === S.ui.ideaSrc) && cnt(S.ui.ideaSrc) ? S.ui.ideaSrc : 'all';
    const list = src === 'all' ? all : all.filter((i) => ideaSrc(i) === src);
    const chips = `<div class="seg idea-f" role="group" aria-label="Откуда идеи">${IDEA_SRC.filter(([k]) => cnt(k)).map(([k, t]) => `<button type="button" data-idea-src="${k}" aria-pressed="${src === k}">${t} <span class="num">${cnt(k)}</span></button>`).join('')}</div>`;
    return `${chips}<div class="scrollbox">${list.slice(0, S.ui.ideas).map((i) => { const href = tmeUrl(i.link); return `<div class="idea"><div class="r1"><b>${txt(i.title)}</b>${i.score ? `<span class="chip gl num">оценка ${Number(i.score)}/10</span>` : ''}</div>${i.angle ? `<p class="clamp2">${txt(i.angle)}</p>` : ''}<div class="r2"><small class="muted clamp1">${esc(topicName(i.source))}${href ? ` · <a href="${esc(href)}" target="_blank" rel="noopener">пост конкурента</a>` : ''}</small><button class="btn sm" type="button" data-idea-drop="${esc(i.id)}">Убрать</button><button class="btn sm pri" type="button" data-idea-use="${esc(i.id)}" ${c.generating ? 'disabled' : ''}>${I('bulb', 13)}Взять в работу</button></div></div>`; }).join('')}</div>${list.length > S.ui.ideas ? `<button class="btn sm gap" type="button" data-act="more-ideas">Показать ещё</button>` : ''}`;
  }, skRows(3, 70));
  const total = c?.ideasTotal ?? (c?.ideas || []).length;
  // Rivals: what worked for them this week first (with «В идеи»), then the channels with their numbers.
  const hits = S.data.rivals === undefined ? (S.err.rivals ? `<p class="muted">Не получилось собрать посты конкурентов: ${esc(S.err.rivals)}</p>` : skRows(2, 60))
    : (() => { const h = rivalHits(D.rivals?.items); return h.length ? `<ul class="rv-hits">${h.map((p, n) => { const href = tmeUrl(p.link); return `<li><div class="r1"><b>${esc(p.ch)}</b><span class="chip gl num" title="Просмотров против обычного у этого канала">${xTimes(p.x)}</span><small class="muted num">${compact(p.views)} просм.</small></div><p class="clamp2">${txt(p.text)}</p><div class="r2">${href ? `<a class="btn sm" href="${esc(href)}" target="_blank" rel="noopener">${I('link', 13)}Открыть</a>` : ''}<button class="btn sm" type="button" data-rival-idea="${n}">${I('bulb', 13)}В идеи</button></div></li>`; }).join('')}</ul>` : '<p class="muted">За неделю у конкурентов нет постов с просмотрами</p>'; })();
  const rivals = need(['content'], () => {
    const list = c.competitors || [];
    if (!list.length) return emptyBox('users', 'Список пуст', 'Нажми «Найти ещё», Лиза подберёт похожие каналы');
    const st = new Map((D.rivals?.items || []).map((r) => [String(r.username), r]));
    return `<div class="scrollbox">${list.map((r) => { const u = String(r.username || ''), x = st.get(u), link = /^[a-z0-9_]{4,}$/i.test(u) ? `https://t.me/${u}` : null;
      const line = !x ? (/^-?\d+$/.test(u) ? 'закрытый канал' : `@${esc(u)}`) : x.error ? '<span class="down">не читается</span>' : !x.posts7 ? '<span class="down">молчит неделю</span>' : `${x.subscribers ? `${compact(x.subscribers)} подп. · ` : ''}${x.posts7} ${plural(x.posts7, 'пост', 'поста', 'постов')} за неделю${x.avgViews ? ` · ${compact(x.avgViews)} просм. в среднем` : ''}`;
      return `<div class="lrow"><span class="ava g-${hashG(u)}" style="--s:32px" aria-hidden="true">${esc(initials(r.title || u))}</span><span class="grow"><b>${txt(r.title) || esc(u)}</b><small>${line}</small></span>${link ? `<a class="btn sm" href="${esc(link)}" target="_blank" rel="noopener" aria-label="Открыть канал ${txt(r.title || u)}">${I('link', 13)}Открыть</a>` : ''}<button class="ibtn sm" type="button" data-rival-off="${esc(u)}" aria-label="Не смотреть ${txt(r.title || u)}">${I('x', 14)}</button></div>`; }).join('')}</div>`;
  }, skRows(4, 44));
  return `<div class="fin-b gap" id="fac-ideas">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('bulb', 12)}</span><div><h2>Идеи</h2><div class="sub">${total ? `${total} в банке, лучшие сверху. Повторы и старше 3 недель уходят в архив` : 'Банк идей'}</div></div></div>${ideas}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Конкуренты</h2><div class="sub">Что у них зашло за неделю и сами каналы</div></div><button class="btn sm" type="button" data-rival-find>${I('plus', 13)}Найти ещё</button></div>
      <h3 class="rv-h">Зашло за неделю</h3>${hits}
      <h3 class="rv-h">Каналы</h3>${rivals}</section>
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
  const BR = { apple:'Почта и календарь Apple', computer:'Управление Mac', chrome:'Браузер', jev:'Подбор инструментов', cua:'Управление экраном' };
  for (const [k, b] of Object.entries(st.bridges || {})) L.push([b.up ? 'ok' : 'bad', BR[k] || txt(k), b.up ? 'на связи' : `нет связи${b.downSince ? ` с ${when(b.downSince)}` : ''}`]);
  if (st.tunnel) L.push([['static', 'running', 'up'].includes(st.tunnel.status) ? 'ok' : 'wait', 'Пульт из интернета', ['static', 'running', 'up'].includes(st.tunnel.status) ? 'открывается' : esc(st.tunnel.status || '')]);
  return L;
}
// The owner needs one answer: does everything work, and if not, what broke.
function sysSummary(L) {
  const bad = L.filter((x) => x[0] === 'bad'), warn = L.filter((x) => x[0] === 'wait');
  const names = (xs) => xs.map((x) => x[1]).join(', ');
  const why = (xs) => xs.map((x) => `${x[1]}: ${x[2]}`).join(' · ');
  const on = L.filter((x) => x[0] === 'ok').length;
  const [k, h, p] = bad.length ? ['bad', `Сломалось: ${names(bad)}`, why(bad)]
    : warn.length ? ['wait', `Работает, но: ${names(warn)}`, why(warn)]
      : ['ok', 'Всё работает', `${on} ${plural(on, 'подключение', 'подключения', 'подключений')} на связи`];
  return `<section class="panel sys-sum ${k}" role="status"><i aria-hidden="true"></i><div><h2>${esc(h)}</h2><p>${p}</p></div></section>`;
}
const LOG_K = { system:'система', run:'сессия', tool:'инструмент', cron:'расписание', telegram:'Telegram', error:'ошибка', mail:'почта' };
function renderSystem() {
  const st = D.state, u = st?.usage || {};
  const lamps = need(['state'], () => `<div class="lamps">${lampsList(st).map(([k, n, s]) => `<div class="lamp ${k}"><i aria-hidden="true"></i><span style="min-width:0"><b>${n}</b><small class="clamp1">${s}</small></span><span class="vh">${k === 'ok' ? 'в порядке' : k === 'bad' ? 'проблема' : 'внимание'}</span></div>`).join('')}</div>`, skRows(4, 48));
  const log = need(['log'], () => { const rows = (Array.isArray(D.log) ? D.log : []).filter((l) => l.kind !== 'tool' && !isCmd(l.message) && !/\bssh\b|\bscp\b|@[\w.-]+\.[a-z]{2,}/i.test(String(l.message || ''))).slice(0, 30); return rows.length ? `<div class="scrollbox">${rows.map((l) => `<div class="lrow"><small class="num" style="width:44px;flex:none">${hm(l.created_at)}</small><span class="chip gl" style="flex:none">${LOG_K[l.kind] || txt(l.kind)}</span><span class="grow"><b style="font-weight:500;white-space:normal" class="clamp2">${txt(l.message) || '…'}</b></span></div>`).join('')}</div>` : emptyBox('doc', 'Журнал пуст', 'Здесь будут события мейнфрейма'); }, skRows(8, 34));
  const action = st ? (st.paused ? btn('Включить', 'refresh', 'data-act="resume"', true) : `<button class="btn danger" type="button" data-act="stop-all">${I('stop', 15)}Остановить всё</button>`) : '';
  return `${ph('Система', st?.tunnel?.url ? `Мейнфрейм на ${esc(st.tunnel.url.replace(/^https?:\/\//, ''))}` : 'Мейнфрейм и подключения', action)}
  ${need(['state'], () => sysSummary(lampsList(st)), skRows(1, 76))}
  <details class="sys-more" ${S.ui.sysMore ? 'open' : ''}><summary>Подробнее</summary>
  <section class="tiles" data-n="3" style="--n:3">
    ${tile({ lab:'Задач ИИ сегодня', ic:'ai', icr:true, val: kv(['state'], () => num(u.runs)), cap: kc(['state'], () => `${running().length} работают сейчас`) })}
    ${tile({ lab:'Стоимость сегодня', ic:'coins', icr:true, val: kv(['state'], () => money(u.cost || 0, 'USD')), cap:'если бы платили за каждый запрос' })}
    ${tile({ lab:'Модель', ic:'settings', icr:true, val: kv(['state'], () => `<span style="font-size:16px">${txt(st.model?.name) || 'не указано'}</span>`), cap: kc(['state'], () => esc(st.model?.main || '')) })}
  </section>
  <div class="more-a">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('settings', 12)}</span><div><h2>Подключения</h2><div class="sub">Что работает прямо сейчас</div></div></div>${lamps}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('history', 12)}</span><div><h2>Журнал</h2><div class="sub">Последние 30 событий</div></div></div>${log}</section>
  </div></details>`;
}

/* ================= Приложение и уведомления ================= */
// The pult installs as an app on the PC and the phone and rings with web push. What is possible
// depends on the browser: Chrome and Edge offer an install prompt, Safari installs from its menu,
// and an iPhone shows notifications only for a pult added to the Home Screen.
const PWA = { prompt:null, st:null, err:'', busy:false };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isSafari = () => /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function deviceName() {
  const u = navigator.userAgent;
  const d = /iPhone/.test(u) ? 'iPhone' : isIOS() ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Компьютер';
  return `${d}${standalone() ? ', приложение' : ', браузер'}`;
}
let swReg = null;
async function swReady() {
  if (!('serviceWorker' in navigator) || inTG) return null;
  if (!swReg) swReg = await navigator.serviceWorker.register('/sw.js', { scope:'/' });
  return swReg;
}
const b64u = (s) => Uint8Array.from(atob(`${s}${'='.repeat((4 - s.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function pushSub() { try { const r = await swReady(); return r ? await r.pushManager.getSubscription() : null; } catch { return null; } }
async function pushStatus() {
  if (inTG || !pushOk()) return;
  try {
    const sub = await pushSub();
    PWA.st = { ...(await api(`/api/push/status?endpoint=${encodeURIComponent(sub?.endpoint || '')}`)), local: Boolean(sub) };
    PWA.err = '';
  } catch (e) { if (!(e instanceof AuthError)) PWA.err = e.message; }
  if (S.route === 'app') render({ calm:true });
}
// Called straight from the click: Safari allows the permission prompt only inside a user gesture.
async function pushOn() {
  if (PWA.busy) return;
  if (Notification.permission === 'denied') { toast('Уведомления запрещены в настройках браузера для этого сайта', true); return; }
  PWA.busy = true; render({ calm:true });
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Без разрешения уведомления не придут', true); return; }
    const key = PWA.st?.key || (await api('/api/push/status')).key;
    const reg = await swReady();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: b64u(key) });
    await api('/api/push/subscribe', { method:'POST', body:{ sub: sub.toJSON(), device: deviceName(), prefs: PWA.st?.prefs } });
    toast('Уведомления включены');
  } catch (e) { if (!(e instanceof AuthError)) toast(e.message && /[а-яё]/i.test(e.message) ? e.message : 'Не получилось включить уведомления', true); }
  finally { PWA.busy = false; await pushStatus(); }
}
async function pushOff() {
  const sub = await pushSub();
  await act(async () => { if (sub) { await api('/api/push/unsubscribe', { method:'POST', body:{ endpoint: sub.endpoint } }); await sub.unsubscribe().catch(() => {}); } }, 'Уведомления на этом устройстве выключены');
  await pushStatus();
}
async function pushPref(k) {
  const sub = await pushSub(); if (!sub || !PWA.st) return;
  const prefs = { ...PWA.st.prefs, [k]: !PWA.st.prefs[k] };
  PWA.st.prefs = prefs; render({ calm:true });
  await act(() => api('/api/push/subscribe', { method:'POST', body:{ sub: sub.toJSON(), device: deviceName(), prefs } }), prefs[k] ? 'Включено' : 'Выключено');
}
async function installApp() {
  const p = PWA.prompt; if (!p) return;
  PWA.prompt = null;
  try { p.prompt(); const r = await p.userChoice; if (r?.outcome !== 'accepted') toast('Установку можно сделать позже'); } catch { toast('Не получилось открыть установку', true); }
  render({ calm:true });
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); PWA.prompt = e; if (S.route === 'app') render({ calm:true }); });
window.addEventListener('appinstalled', () => { PWA.prompt = null; toast('Пульт установлен'); if (S.route === 'app') render({ calm:true }); });
// A tap on a notification while the pult is open moves this window to the right place.
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.nav) { window.focus(); go(e.data.nav); } });

const step = (n, html) => `<li class="ps-step"><span class="ps-n num">${n}</span><span>${html}</span></li>`;
const okLine = (ic, b, s) => `<div class="ps-ok"><span class="p-ic">${I(ic, 14)}</span><span><b>${b}</b><small>${s}</small></span></div>`;
function installBlock() {
  if (inTG) return `<p class="ps-p">Внутри Telegram пульт не ставится. Открой его в Chrome, Edge или Safari по адресу <b>pult.everydayagent.app</b>, там будет кнопка установки.</p>${btn('Скопировать адрес', 'link', 'data-act="copy-url"', true)}`;
  if (standalone()) return okLine('check', 'Пульт установлен на это устройство', 'Открывай его с иконки, как обычную программу');
  if (PWA.prompt) return `<p class="ps-p">Пульт откроется в своём окне со своей иконкой, без вкладок браузера. На компьютере он будет в Dock или в меню Пуск, на телефоне на главном экране.</p>${btn('Установить пульт', 'download', 'data-act="install"', true)}`;
  if (isIOS()) return `<ol class="ps-steps">${step(1, `Нажми «Поделиться» ${I('up', 14)} в Safari`)}${step(2, 'Выбери «На экран Домой» и нажми «Добавить»')}${step(3, 'Открой пульт с иконки и войди через Telegram. Это отдельное окно, поэтому вход нужен ещё раз')}</ol>`;
  if (isSafari()) return `<ol class="ps-steps">${step(1, 'В Safari открой меню «Файл»')}${step(2, 'Выбери «Добавить в Dock»')}${step(3, 'Открой пульт из Dock и войди через Telegram')}</ol>`;
  return `<ol class="ps-steps">${step(1, `В адресной строке справа нажми значок установки ${I('download', 14)}`)}${step(2, 'Или открой меню браузера ⋮ и выбери «Установить пульт» («Приложения» в Edge)')}${step(3, 'Пульт откроется в своём окне, вход сохранится')}</ol>`;
}
function pushBlock() {
  if (inTG) return '<p class="ps-p">В Telegram уведомления от Некита уже приходят. Пуш-уведомления пульта работают в установленном приложении.</p>';
  if (!pushOk()) {
    if (isIOS() && !standalone()) return '<p class="ps-p">На iPhone уведомления приходят только в установленный пульт. Поставь его на экран Домой по шагам слева, открой с иконки и включи уведомления там.</p>';
    return '<p class="ps-p">Этот браузер не умеет пуш-уведомления. Подойдут Chrome, Edge или Safari.</p>';
  }
  if (PWA.err) return errBox([], PWA.err).replace(/<button[\s\S]*<\/button>/, btn('Повторить', 'refresh', 'data-act="push-reload"', false, true));
  if (!PWA.st) return skRows(3, 40);
  if (Notification.permission === 'denied') return '<p class="ps-p">Уведомления для этого сайта запрещены в настройках браузера. Разреши их там (значок замка рядом с адресом), потом вернись сюда.</p>';
  const on = PWA.st.on && PWA.st.local;
  if (!on) return `<p class="ps-p">Пульт будет присылать то, что важно прямо сейчас: вопросы от ИИ, итоги задач, срочные сообщения и заявки. Нажатие на уведомление открывает нужный раздел.</p>${btn(PWA.busy ? 'Включаю…' : 'Включить уведомления', 'bell', `data-act="push-on" ${PWA.busy ? 'disabled' : ''}`, true)}${devList()}`;
  const kinds = Object.entries(PWA.st.kinds || {});
  return `<div class="ps-prefs" role="group" aria-label="Что присылать">${kinds.map(([k, t]) => `<button class="ps-pref" type="button" role="switch" aria-checked="${Boolean(PWA.st.prefs[k])}" data-pref="${esc(k)}"><span>${esc(t)}</span><i aria-hidden="true"></i></button>`).join('')}</div>
    <div class="ps-acts">${btn('Прислать проверочное', 'send', 'data-act="push-test"', true, true)}${btn('Выключить здесь', 'x', 'data-act="push-off"', false, true)}</div>
    ${devList()}
    <small class="ps-foot">Если ты пишешь Некиту в Telegram, его ответ приходит туда, а не сюда.</small>`;
}
// Every device that gets notifications, so an old phone or browser can be removed from here.
function devList() {
  const list = PWA.st?.list || [];
  if (!list.length) return '';
  return `<div class="ps-devs"><div class="ps-dh">Устройства с уведомлениями</div>${list.map((d) => `<div class="lrow"><span class="p-ic" style="width:28px;height:28px">${I(/iPhone|Android|iPad/.test(d.device) ? 'phone' : 'grid', 13)}</span><span class="grow"><b>${txt(d.device)}${d.me ? ' · это устройство' : ''}</b><small>с ${dayWord(d.at)}</small></span>${d.me ? '' : `<button class="btn sm" type="button" data-push-rm="${esc(d.id)}">Убрать</button>`}</div>`).join('')}</div>`;
}
function renderApp() {
  return `${ph('Приложение и уведомления', 'Пульт ставится на компьютер и телефон как отдельная программа и сам сообщает о важном')}
  <div class="ps-grid">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('download', 12)}</span><div><h2>Установить пульт</h2><div class="sub">${inTG ? 'Открыт внутри Telegram' : standalone() ? 'Уже стоит' : 'На это устройство'}</div></div></div>${installBlock()}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('bell', 12)}</span><div><h2>Уведомления</h2><div class="sub">${PWA.st?.on && PWA.st?.local ? 'Включены на этом устройстве' : 'Пуш на этот экран'}</div></div></div>${pushBlock()}</section>
  </div>`;
}

/* ================= Финансы: Трейдинг ================= */
// Every dollar amount goes through money(); percentages and counts stay visible.
const DIR = { up:['ok', 'рост'], down:['bad', 'падение'], flat:['free', 'на месте'] };
const pctS = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0).replace('.', ',')}%`;
function renderTrading() {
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

/* ================= Календарь (CRM) and Контент-план (Маркетинг) ================= */
const LAYERS = {
  // Each layer has its icon too: colour alone is not a signal (audit 4.12.2026, color-not-only).
  meet:{ name:'Встречи', c:'#86aaff', key:'agenda', ic:'users' },
  deal:{ name:'Сделки', c:'#f6b955', key:'crm', ic:'deals' },
  todo:{ name:'Задачи', c:'#58d6c9', key:'todos', ic:'check' },
  post:{ name:'Публикации', c:'#ff9fd6', key:'content', ic:'send' },
  ai:{ name:'Расписание ИИ', c:'#ad92ff', key:'tasks', ic:'ai' },
};
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const isPhone = () => window.matchMedia('(max-width:760px)').matches;
const calScope = () => (S.route === 'marketing/plan' ? 'plan' : 'crm');
const dayLabel = (d) => { const s = new Date(d).toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' }); return s[0].toUpperCase() + s.slice(1); };
const mktTask = (t) => { const p = projById(t.project_id); return Boolean(p && placeOfAgent(p) === 'marketing'); };
const calAnchor = (scope) => new Date(S.ui.cal[scope].at || Date.now());
const mondayOf = (d) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// Everything the calendar can show, as one list sorted by time. Each item knows which drawer opens it.
function calItems(scope, layers = S.ui.cal[scope].layers) {
  const out = [], today = isoDay(Date.now());
  if (layers.meet) for (const e of D.agenda?.events || []) { const at = toTs(e.start); if (at) out.push({ k:'meet', id:e.id, at, time: e.time ? String(e.time).replace('-', '–') : hm(at), title: clean(e.title) || 'Встреча' }); }
  if (layers.deal) for (const c of clients()) { const at = toTs(c.next_at); if (at && !CLOSED.includes(c.stage)) out.push({ k:'deal', id:c.id, at, time: hm(at), title: clean(c.name) || 'Сделка', sub: clean(c.next_step) }); }
  if (layers.todo) {
    for (const t of D.todos?.items || []) {
      if (t.status === 'done' || !t.due || S.gone.has(`t${t.id}`)) continue;
      const ds = String(t.due), dayOnly = ds.length <= 10, at = dayOnly ? Date.parse(`${ds.slice(0, 10)}T00:00`) : toTs(ds);
      if (at) out.push({ k:'todo', id:t.id, at, allDay: dayOnly, time: dayOnly ? 'весь день' : hm(at), title: clean(t.title) || 'Задача', late: isoDay(at) < today });
    }
  }
  if (layers.post) for (const p of D.content?.posts || []) { const at = postAt(p); if (at && p.status !== 'draft') out.push({ k:'post', id:p.id, at, time: hm(at), title: `${netName(p.network)}: ${firstLine(p.topic || p.text)}`, st:p.status }); }
  if (layers.ai) for (const t of D.tasks || []) if (t.enabled && t.next_run && (scope !== 'plan' || mktTask(t))) out.push({ k:'ai', id:t.id, at: Number(t.next_run), time: hm(t.next_run), title: clean(t.name) || 'Задача по расписанию' });
  return out.sort((a, b) => a.at - b.at);
}
const groupDays = (items) => items.reduce((m, x) => { (m[isoDay(x.at)] ||= []).push(x); return m; }, {});
const layerName = (k, scope) => (k === 'ai' && scope === 'plan' ? 'Расписание постов' : LAYERS[k].name);
// A full row (today strip, day drawer, phone agenda) and a short pill (month and week cells).
function calRow(x) {
  const time = x.k === 'todo' && x.late ? `просрочено, ${dayWord(x.at)}` : x.time;
  return `<button class="cal-row" type="button" data-calitem="${x.k}:${esc(x.id)}" style="--c:${LAYERS[x.k].c}"><span class="cr-ic" aria-hidden="true">${I(LAYERS[x.k].ic, 14)}</span><span class="cr-t num">${esc(time)}</span><span class="cr-b"><b class="clamp1">${esc(scrub(x.title))}</b><small class="clamp1">${layerName(x.k, calScope())}${x.sub ? ` · ${esc(scrub(x.sub))}` : ''}${x.st ? ` · ${esc((POST_ST[x.st] || [0, x.st])[1])}` : ''}</small></span></button>`;
}
const calPill = (x) => `<button class="cd-i" type="button" data-calitem="${x.k}:${esc(x.id)}" style="--c:${LAYERS[x.k].c}" title="${esc(scrub(x.title))}"><span class="cd-ic" aria-hidden="true">${I(LAYERS[x.k].ic, 10)}</span>${x.allDay ? '' : `<span class="num">${esc(String(x.time).split('–')[0])}</span>`}${esc(scrub(x.title))}</button>`;
function calendarView(scope) {
  const st = S.ui.cal[scope], phone = isPhone(), a = calAnchor(scope), today = isoDay(Date.now());
  const on = Object.keys(st.layers).filter((k) => st.layers[k]);
  const keys = [...new Set(on.map((k) => LAYERS[k].key))];
  const loading = keys.some((k) => S.data[k] === undefined && !S.err[k]);
  const failed = keys.filter((k) => S.err[k] && S.data[k] === undefined);
  const items = calItems(scope);
  const by = groupDays(items);
  const week = phone || st.view === 'week';
  const mon = mondayOf(a), sun = addDays(mon, 6);
  const label = week ? (mon.getMonth() === sun.getMonth() ? `${mon.getDate()}–${sun.getDate()} ${MONTHS_GEN[sun.getMonth()]}` : `${mon.getDate()} ${MONTHS_GEN[mon.getMonth()]} – ${sun.getDate()} ${MONTHS_GEN[sun.getMonth()]}`) : `${MONTHS_FULL[a.getMonth()]} ${a.getFullYear()}`;
  const bar = `<div class="cal-bar">
    <div class="cal-nav"><button class="ibtn sm" type="button" data-calnav="-1" aria-label="${week ? 'Прошлая неделя' : 'Прошлый месяц'}">${I('arrowL', 15)}</button><b class="cal-lab" aria-live="polite">${label}</b><button class="ibtn sm" type="button" data-calnav="1" aria-label="${week ? 'Следующая неделя' : 'Следующий месяц'}">${I('arrowR', 15)}</button><button class="btn sm" type="button" data-calnav="0">Сегодня</button></div>
    ${phone ? '' : `<div class="seg" role="group" aria-label="Вид календаря"><button type="button" data-calview="month" aria-pressed="${st.view === 'month'}">Месяц</button><button type="button" data-calview="week" aria-pressed="${st.view === 'week'}">Неделя</button></div>`}
  </div>
  <div class="filters layers" role="group" aria-label="Слои календаря">${Object.keys(st.layers).map((k) => `<button class="fp lc" type="button" data-layer="${k}" aria-pressed="${st.layers[k]}" style="--c:${LAYERS[k].c}"><span class="lc-ic" aria-hidden="true">${I(LAYERS[k].ic, 13)}</span>${layerName(k, scope)}</button>`).join('')}</div>
  ${phone ? `<div class="filters months" role="group" aria-label="Месяц">${[-2, -1, 0, 1, 2, 3, 4, 5].map((n) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() + n, 1); const k = isoDay(d).slice(0, 7); return `<button class="fp" type="button" data-calmonth="${k}" aria-pressed="${isoDay(a).slice(0, 7) === k}">${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}</button>`; }).join('')}</div>` : ''}
  ${failed.length ? `<p class="muted cal-warn">${I('alert', 13)} Не загрузилось: ${failed.map((k) => Object.values(LAYERS).filter((L) => L.key === k).map((L) => L.name.toLowerCase()).join(', ')).join(', ')}. <button class="linkbtn" type="button" data-retry="${failed.join(',')}">Повторить</button></p>` : ''}`;
  if (loading) return `${bar}<div class="sk" style="height:${phone ? 420 : 520}px;border-radius:20px"></div>`;
  const wdh = `<div class="cal-wd" aria-hidden="true">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((x) => `<span>${x}</span>`).join('')}</div>`;
  const nItems = (n) => `${n} ${plural(n, 'событие', 'события', 'событий')}`;
  if (phone) {
    const days = [...Array(7)].map((_, i) => addDays(mon, i));
    return `${bar}<div class="cal-ag">${days.map((d) => { const k = isoDay(d), its = by[k] || [];
      return `<section class="ag-d ${k === today ? 'today' : ''}"><div class="ag-h"><b>${dayLabel(d)}</b>${k === today ? '<span class="chip gl">сегодня</span>' : ''}<button class="ibtn sm" type="button" data-calday="${k}" aria-label="Открыть ${dayLabel(d)}${scope === 'crm' ? ' и добавить' : ''}">${I(scope === 'crm' ? 'plus' : 'chevR', 16)}</button></div>${its.length ? its.map(calRow).join('') : '<p class="muted ag-e">Пусто</p>'}</section>`; }).join('')}</div>`;
  }
  if (week) {
    const days = [...Array(7)].map((_, i) => addDays(mon, i));
    return `${bar}<div class="cal-w">${days.map((d) => { const k = isoDay(d), its = by[k] || [];
      return `<section class="cw-d ${k === today ? 'today' : ''}" data-calday="${k}"><button class="cw-h" type="button" data-calday="${k}" aria-label="${dayLabel(d)}, ${nItems(its.length)}"><small>${WD[d.getDay()]}</small><b class="num">${d.getDate()}</b></button><div class="cw-l">${its.map(calPill).join('') || '<span class="muted cw-e">пусто</span>'}</div></section>`; }).join('')}</div>`;
  }
  const y = a.getFullYear(), m = a.getMonth(), lead = (new Date(y, m, 1).getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
  const cells = [...Array(Math.ceil((lead + dim) / 7) * 7)].map((_, i) => { const d = new Date(y, m, 1 - lead + i), k = isoDay(d), its = by[k] || [];
    return `<div class="cd ${d.getMonth() !== m ? 'out' : ''} ${k === today ? 'today' : ''}" data-calday="${k}"><button class="cd-n num" type="button" data-calday="${k}" aria-label="${dayLabel(d)}${its.length ? `, ${nItems(its.length)}` : ''}">${d.getDate()}</button>${its.slice(0, 3).map(calPill).join('')}${its.length > 3 ? `<button class="cd-more" type="button" data-calday="${k}">ещё ${its.length - 3}</button>` : ''}</div>`; }).join('');
  return `${bar}<div class="cal-m">${wdh}<div class="cal-g">${cells}</div></div>`;
}
function renderCalendar() {
  return `${phPlace('Встречи, сделки и задачи по дням. Публикации включаются слоем')}${calendarView('crm')}`;
}
function renderPlan() {
  return `${phPlace('Что выйдет и что уже вышло, по дням')}${calendarView('plan')}`;
}
// Day drawer: the day's items in time order, and quick add (CRM only).
function dayDrawer(d) {
  const k = d.id, date = new Date(`${k}T12:00`), its = calItems(d.scope).filter((x) => isoDay(x.at) === k);
  const add = d.scope !== 'crm' ? '' : `<section class="dr-s"><h3>Добавить на этот день</h3>
    <div class="seg" role="group" aria-label="Что добавить" style="display:inline-flex;margin-bottom:12px"><button type="button" data-qadd="todo" aria-pressed="${S.ui.qadd === 'todo'}">Задача</button><button type="button" data-qadd="meet" aria-pressed="${S.ui.qadd === 'meet'}">Встреча</button></div>
    ${S.ui.qadd === 'todo' ? `<form class="form" data-form="qtodo" data-id="${k}"><label class="fld">Что сделать<input class="inp" name="title" required maxlength="300" data-keep="qt-${k}" autocomplete="off" placeholder="Например: позвонить бухгалтеру"></label><div><button class="btn pri sm" type="submit">${I('plus', 14)}Добавить задачу</button></div></form>`
    : `<form class="form" data-form="qmeet" data-id="${k}"><label class="fld">Название<input class="inp" name="title" required maxlength="200" data-keep="qm-t-${k}" autocomplete="off" placeholder="Созвон с клиентом"></label><div class="two"><label class="fld">С<input class="inp" type="time" name="from" required value="10:00" data-keep="qm-f-${k}"></label><label class="fld">До<input class="inp" type="time" name="to" required value="11:00" data-keep="qm-e-${k}"></label></div><label class="fld">Место или ссылка<input class="inp" name="location" maxlength="200" data-keep="qm-l-${k}" placeholder="Zoom, адрес"></label><div><button class="btn pri sm" type="submit">${I('plus', 14)}Создать встречу</button></div></form>`}</section>`;
  return `<aside class="drawer g-blue" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('calendar', 12)}${d.scope === 'plan' ? 'Контент-план' : 'Календарь'}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${dayLabel(date)}</h2><p>${its.length ? `${its.length} ${plural(its.length, 'событие', 'события', 'событий')}` : 'Ничего не запланировано'}${k === isoDay(Date.now()) ? ', сегодня' : ''}</p></div>
    <div class="dr-body"><section class="dr-s">${its.length ? `<div class="day-l">${its.map(calRow).join('')}</div>` : '<p class="muted" style="font-size:12px">На этот день пусто.</p>'}</section>${add}</div>
  </aside>`;
}
// The back arrow in a drawer that was opened from a day.
const backBtn = () => (S.drawer?.back ? `<button class="ibtn sm" type="button" data-back aria-label="${S.drawer.back.type === 'deal' ? 'Назад к сделке' : 'Назад к дню'}">${I('arrowL', 16)}</button>` : '');
const drClose = `<button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button>`;
const localInput = (ts) => { const d = new Date(ts); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
function postDrawer(id) {
  const p = (D.content?.posts || []).find((x) => String(x.id) === String(id)); if (!p) return '';
  const [k, lab] = POST_ST[p.status] || ['free', p.status], url = safeUrl(p.url), at = postAt(p);
  const canPlan = !['published', 'sending'].includes(p.status);
  return `<aside class="drawer g-magenta" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I(netIc(p.network), 12)}${esc(netName(p.network))}</span></span>${drClose}</div>
      <h2 id="dr-t">${txt(p.topic) || 'Пост'}</h2><p>${esc(lab)}${at ? ` · ${p.status === 'published' ? 'вышел' : 'выйдет'} ${when(at)}` : ` · создан ${when(p.created_at)}`}</p>
      <div class="acts">${p.status !== 'published' ? `<button class="btn pri" type="button" data-publish="${esc(p.id)}">${I('send', 15)}Опубликовать</button>` : ''}${!['published', 'sending'].includes(p.status) ? `<button class="btn" type="button" data-post-edit="${esc(p.id)}">${I('settings', 15)}Изменить</button>` : ''}${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${I('link', 15)}Открыть пост</a>` : ''}${p.status === 'scheduled' ? `<button class="btn" type="button" data-unplan="${esc(p.id)}">${I('x', 15)}Снять с плана</button>` : ''}</div></div>
    <div class="dr-body">
      ${p.status === 'failed' && p.error ? `<div class="err" style="margin-top:14px"><span class="e-ic">${I('alert', 15)}</span><b>Не вышел</b><span>${txt(p.error)}</span></div>` : ''}
      <section class="dr-s"><h3>Текст</h3><div class="prose" style="padding:0">${(S.money || S.ui.postRaw === p.id ? esc(clean(p.text, true)) : txtLines(p.text)) || '<span class="muted">Текста нет</span>'}</div>${!S.money && S.ui.postRaw !== p.id && String(p.text || '').search(MONEY_RE) >= 0 ? `<button class="linkbtn" type="button" data-post-raw="${esc(p.id)}">${I('eye', 13)} Суммы в тексте скрыты, показать текст полностью</button>` : ''}</section>
      ${p.notes ? `<section class="dr-s"><details class="fold"><summary>Сценарий и заметки</summary><div class="prose">${txtLines(p.notes)}</div></details></section>` : ''}
      ${canPlan ? `<section class="dr-s"><h3>Когда выйдет</h3><form class="form" data-form="sched" data-id="${esc(p.id)}"><label class="fld">Когда выйдет<input class="inp" id="schedAt" type="datetime-local" name="at" required data-keep="ps-${esc(p.id)}" value="${localInput(p.scheduled_at && p.scheduled_at > Date.now() ? p.scheduled_at : Date.now() + 3600e3)}"></label><div><button class="btn pri sm" type="submit">${I('calendar', 14)}Поставить в план</button></div></form></section>` : ''}
    </div>
  </aside>`;
}
function todoDrawer(id) {
  const t = (D.todos?.items || []).find((x) => String(x.id) === String(id)); if (!t || S.gone.has(`t${t.id}`)) return '';
  const grp = TGROUPS.find((g) => g.id === t.status)?.name || 'Без срока';
  const late = t.due && String(t.due).slice(0, 10) < isoDay(Date.now());
  return `<aside class="drawer g-teal" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('tasks', 12)}Задача</span></span>${drClose}</div>
      <h2 id="dr-t">${txt(t.title)}</h2><p>${t.due ? `${late ? 'просрочено, ' : 'срок '}${dayWord(t.due)}` : 'без срока'} · ${esc(grp)}</p>
      <div class="acts"><button class="btn pri" type="button" data-todo-done="${esc(t.id)}">${I('check', 15)}Готово</button><button class="btn" type="button" data-todo-edit="${esc(t.id)}">${I('settings', 15)}Изменить</button><button class="btn" type="button" data-nav="tasks">${I('tasks', 15)}Все задачи</button></div></div>
    <div class="dr-body"><section class="dr-s"><div class="kv">
      <span class="k">${I('calendar', 14)}Срок</span><span>${t.due ? dayWord(t.due) : 'не указан'}</span>
      <span class="k">${I('layers', 14)}Список</span><span>${esc(grp)}</span>
      <span class="k">${I('users', 14)}Кто делает</span><span>${t.who === 'assistant' ? 'ИИ' : 'ты'}</span>
      ${t.notes ? `<span class="k">${I('doc', 14)}Заметки</span><span>${txt(t.notes)}</span>` : ''}
    </div></section></div>
  </aside>`;
}
// A meeting from the Mac calendar or a scheduled AI task.
function itemDrawer(d) {
  if (d.kind === 'meet') {
    const e = (D.agenda?.events || []).find((x) => String(x.id) === String(d.id)); if (!e) return '';
    const at = toTs(e.start);
    return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
      <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('calendar', 12)}Встреча</span></span>${drClose}</div>
        <h2 id="dr-t">${txt(e.title) || 'Встреча'}</h2><p>${at ? `${dayLabel(at)}, ${esc(e.time ? String(e.time).replace('-', '–') : hm(at))}` : ''}</p></div>
      <div class="dr-body"><section class="dr-s"><div class="kv"><span class="k">${I('clock', 14)}Когда</span><span>${at ? when(at) : 'не указано'}</span><span class="k">${I('calendar', 14)}Откуда</span><span>Календарь на Mac</span></div></section></div>
    </aside>`;
  }
  const t = (D.tasks || []).find((x) => String(x.id) === String(d.id)); if (!t) return '';
  const p = projById(t.project_id);
  return `<aside class="drawer g-purple" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('clock', 12)}По расписанию</span></span>${drClose}</div>
      <h2 id="dr-t">${txt(t.name)}</h2><p>${txt(cronHuman(t.cron))}${t.enabled ? '' : ' · выключена'}</p>
      <div class="acts"><button class="btn" type="button" data-sched-edit="${esc(t.id)}">${I('settings', 15)}Изменить</button><button class="btn" type="button" data-sched-run="${esc(t.id)}">${I('send', 15)}Запустить сейчас</button>${p ? `<button class="btn" type="button" data-proj="${esc(p.id)}">${I('ai', 15)}${esc(empName(p))}</button>` : ''}</div></div>
    <div class="dr-body"><section class="dr-s"><div class="kv">
      <span class="k">${I('clock', 14)}Следующий раз</span><span>${t.next_run ? when(t.next_run) : 'не запланирован'}</span>
      <span class="k">${I('history', 14)}Как часто</span><span>${txt(cronHuman(t.cron))}</span>
      <span class="k">${I('ai', 14)}Кто делает</span><span>${p ? esc(empName(p)) : 'не указано'}</span>
    </div></section></div>
  </aside>`;
}

/* ================= Маркетинг: Видео ================= */
const VF = {
  nets:[['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'YouTube Shorts'], ['telegram', 'Telegram'], ['threads', 'Threads'], ['linkedin', 'LinkedIn']],
};
// The task the Видеомонтажёр gets: every field in plain Russian, the tool to use and what to send back.
function videoPrompt(v, topic, link) {
  const fmt = { reels:'Рилс, вертикальный 9:16', youtube:'Ролик для YouTube, горизонтальный 16:9', cut:'Нарезка коротких роликов из длинного видео' }[v.fmt];
  const style = { head:'Говорящая голова', faceless:'Без лица: озвучка и субтитры', broll:'Монтаж из кадров: стоки, скриншоты, графика' }[v.style];
  const nets = v.nets.map((n) => VF.nets.find((x) => x[0] === n)?.[1]).filter(Boolean);
  const tool = v.fmt === 'cut'
    ? 'OpenShorts: нарежь короткие ролики из длинного видео (по ссылке или из файла).'
    : 'OpenMontage: собери ролик с нуля.';
  return [
    'Задача из пульта: сделай ролик.',
    '',
    `Тема или текст: ${topic || 'возьми самые сильные моменты из исходника'}`,
    `Формат: ${fmt}`,
    ...(v.fmt === 'cut' ? [`Исходник: ${link}`] : []),
    `Стиль: ${style}`,
    `Длительность: ${v.dur} секунд${v.fmt === 'cut' ? ' каждый ролик' : ''}`,
    `Сети: ${nets.join(', ') || 'на твой выбор'}`,
    '',
    `Чем делать: ${tool} OpenMontage и OpenShorts установлены в ~/Studio, как ими пользоваться, написано в CLAUDE.md проекта.`,
    ...(v.style === 'head' ? ['Говорящей головы с лицом Кая пока нет (MuseTalk подключим позже). Если без съёмки Кая не получится, так и напиши, чужое лицо не подставляй.'] : []),
    '',
    'Что вернуть:',
    '1. Путь к готовому файлу на Mac (если роликов несколько, пути ко всем).',
    `2. Черновик поста к ролику для ${nets.length ? nets.join(', ') : 'выбранных сетей'}: подпись в стиле Кая, простыми словами, без длинных тире.`,
  ].join('\n');
}
// Answer text with clickable http(s) links. The text is escaped first, so a link can never break out of href.
function linkify(text) {
  const t = esc(scrub(clean(String(text || '').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 $2'), true)));
  return t.replace(/https?:\/\/[^\s<"']+/g, (u) => { const m = /(?:[.,;:!?)»]|&quot;|&#39;)+$/.exec(u); const url = m ? u.slice(0, m.index) : u; return `<a href="${url}" target="_blank" rel="noopener">${url}</a>${m ? m[0] : ''}`; });
}
function videoRun(r) {
  const live = ['running', 'queued'].includes(r.status);
  const texts = (r.events || []).filter((e) => e.kind === 'text');
  const answer = live ? '' : r.result || texts[texts.length - 1]?.content || '';
  const [k, lab] = RUN_ST[r.status] || ['free', r.status];
  const topic = /^Тема или текст:\s*(.+)$/m.exec(r.prompt || '')?.[1];
  const title = topic ? clean(topic) : runTitle(r.prompt);
  const files = [...new Set((String(answer).match(/(?:~|\/Users\/[^\s/]+)(?:\/[^\s/,;:)»"'`]+)+\.(?:mp4|mov|m4v|webm|mkv)/gi) || []).map((f) => f.split('/').pop()))];
  const long = answer.length > 600;
  return `<article class="vrun"><div class="r1">${stChip(k, lab)}<small class="muted">${when(r.started_at)}</small></div><b class="clamp2">${esc(scrub(title)) || 'Задача'}</b>
    ${answer ? `<div class="vr-a ${long ? 'cut' : ''}" id="vr${esc(r.id)}">${linkify(answer)}</div>${long ? `<button class="linkbtn" type="button" data-expand="vr${esc(r.id)}">Показать полностью</button>` : ''}` : live ? '<p class="muted">Работает над этим…</p>' : ''}
    ${files.length ? `<div class="vr-files">${files.map((f) => `<span class="chip gl">${I('film', 12)}${esc(f)}</span>`).join('')}</div>` : ''}</article>`;
}
// Video generation by API (Kai 4.12.2026): three models on OpenRouter, a monthly limit, the key pasted here and never shown back.
const VG_ST = { pending:['wait', 'в очереди'], in_progress:['wait', 'делается'], completed:['ok', 'готово'], failed:['bad', 'не вышло'] };
const vgUsd = (v) => `$${(Math.round((Number(v) || 0) * 100) / 100).toFixed(2)}`;
function vgenPanel() {
  return need(['vgen'], () => {
    const g = D.vgen, pct = Math.min(100, Math.round(((g.spent + g.reserved) / g.limit) * 100));
    const keyRow = (k, name) => `<span class="vg-key ${g.keys[k] ? 'on' : ''}">${I(g.keys[k] ? 'check' : 'x', 12)}${name}</span>`;
    const missing = ['openrouter'].filter((k) => !g.keys[k]);
    const ready = g.models.filter((m) => g.keys[m.provider]);
    const why = (j) => (j.status === 'failed' && j.error ? (/402|balance/i.test(j.error) ? 'на счёте провайдера нет денег, пополни его' : j.error) : j.prompt);
    const jobs = (g.jobs || []).slice(0, 6).map((j) => { const [k, lab] = VG_ST[j.status] || ['', j.status]; return `<li><span class="r1"><b>${esc(j.name || g.models.find((m) => m.id === j.model)?.name || j.model)}</b>${stChip(k, lab)}<span class="muted num">${j.duration} с · ${vgUsd(j.status === 'completed' ? j.cost : j.status === 'failed' ? j.cost : j.est)}</span></span><small class="clamp1">${esc(why(j))}</small></li>`; }).join('');
    return `<section class="panel vg" aria-labelledby="vg-h">
      <div class="p-h"><span class="p-ic">${I('film', 12)}</span><div><h2 id="vg-h">Генерация видео</h2>${hint('Платная генерация по API. Запускается из «Завода», готовое приходит в бот')}</div></div>
      <div class="vg-bar" role="img" aria-label="Потрачено ${vgUsd(g.spent)} из ${vgUsd(g.limit)}"><i style="width:${pct}%"></i></div>
      <div class="vg-sum"><span><b class="num">${vgUsd(g.spent)}</b> из ${vgUsd(g.limit)} за месяц${g.reserved ? `, в работе ${vgUsd(g.reserved)}` : ''}</span><span class="vg-keys">${keyRow('openrouter', 'OpenRouter')}</span></div>
      <ul class="vg-models">${g.models.map((m) => `<li class="${g.keys[m.provider] ? '' : 'off'}"><b>${esc(m.name)}</b><span>${esc(m.note)}</span><span class="num">${vgUsd(m.sample10)} за 10 с</span></li>`).join('')}</ul>
      ${missing.length ? `<form class="form vg-keyf" data-form="vkey" autocomplete="off"><label class="fld">Ключ OpenRouter<input class="inp" type="password" name="key" autocomplete="off" spellcheck="false" placeholder="sk-or-…"></label><input type="hidden" name="which" value="${missing[0]}"><button class="btn" type="submit">${I('check', 14)}Сохранить ключ</button><small class="muted">Ключ уйдёт на сервер и больше нигде не покажется</small></form>` : ''}
      ${jobs ? `<ul class="vg-jobs">${jobs}</ul>` : ''}
    </section>`;
  }, skRows(3, 60));
}
/* ================= Завод ================= */
// The content factory (Kai 4.12.2026): one screen from ideas to the numbers. Two inputs: with Kai's
// recording and without it (ideas → posts, clips by montage or by the video models). Kai approves
// one batch a day; the approved pieces go to the slots by themselves. Kai also shows this screen
// to other people, so the setup is written as a recipe in plain words.
const FAC_TXT = ['instagram', 'tiktok', 'youtube'];
const facUI = () => (S.ui.fac ||= { no: new Set(), clip: null });
const facNets = (c, video) => c.nets.filter((n) => FAC_TXT.includes(n) === video);
const facHours = (c) => c.hours.map((h) => `${h}:00`).join(', ');
function facStation(o) {
  const tag = o.nav || o.jump ? 'button' : 'div';
  return `<${tag} ${o.nav ? `type="button" data-nav="${o.nav}"` : o.jump ? `type="button" data-jump="${o.jump}"` : ''} class="fac-st ${o.kai ? 'kai' : ''}" style="--c:${o.c}">
    <span class="fac-dot">${I(o.ic, 18)}</span>
    <span class="fac-t"><small>${o.step}</small><b>${o.t}</b><span>${o.who}</span></span>
    <span class="fac-n ${o.tone || ''}">${o.n}</span>
  </${tag}>`;
}
function facBelt(f) {
  const c = f.config, k = f.counts, v = D.vgen;
  const busy = (v?.jobs || []).filter((j) => ['pending', 'in_progress'].includes(j.status)).length + (f.generating ? 1 : 0);
  const inputs = [c.record && 'с записью', c.gen && 'без записи'].filter(Boolean).join(' и ');
  const st = [
    { step:'1', t:'Идеи', who:'Некит, каждое утро', ic:'bulb', c:'#ad92ff', n:`${num(k.ideas)} новых`, jump:'fac-ideas' },
    { step:'2', t:'Вход', who:inputs, ic:'film', c:'#ffd27a', n: c.record ? 'запись раз в неделю' : 'из идей', kai: c.record },
    { step:'3', t:'Сборка', who:'Марк и Лиза', ic:'layers', c:'#ffa0d8', n: busy ? `${num(busy)} в работе` : 'ждут сырьё', tone: busy ? 'wait' : '' },
    { step:'4', t:'Твоё «да»', who:`пачка в ${c.batchHour}:00`, ic:'check', c:'#ffd27a', n:`${num(k.drafts)} ждут`, tone: k.drafts > c.batchSize * 2 ? 'bad' : '', kai:true },
    { step:'5', t:'В плане', who:`до ${c.perDay} в день в сеть`, ic:'calendar', c:'#86aaff', n:`${num(k.planned)} в плане`, nav:'marketing/plan' },
    { step:'6', t:'Вышло', who:'за 30 дней', ic:'send', c:'#82ecdf', n:`${num(k.published30)}${k.failed30 ? `, упало ${num(k.failed30)}` : ''}`, tone: k.failed30 ? 'bad' : 'ok', nav:'marketing/smm' },
    { step:'7', t:'Цифры', who:'заявки и деньги', ic:'chart', c:'#9ff0c8', n:'в Продажах', tone:'ok', nav:'crm' },
  ];
  return `<section class="panel fac-p"><div class="p-h"><span class="p-ic">${I('layers', 12)}</span><div><h2>Как идёт завод</h2>${hint('Жёлтый пунктир: тут нужен ты. Остальное делают сотрудники')}</div></div>
    <div class="fac-belt">${st.map(facStation).join('')}</div>
    <div class="fac-loop" aria-hidden="true"><i></i><span>цифры обратно в выбор тем</span></div>
  </section>`;
}
function facBatch(f) {
  const u = facUI(), c = f.config, list = f.batch || [];
  if (!list.length) return `<section class="panel"><div class="p-h"><span class="p-ic">${I('check', 12)}</span><div><h2>Пачка на сегодня</h2><div class="sub">Черновиков нет</div></div></div>${emptyBox('doc', 'Проверять нечего', 'Запусти завод справа, и части появятся здесь')}</section>`;
  const yes = list.filter((p) => !u.no.has(p.id)).length, inC = new Set((D.content?.posts || []).map((p) => String(p.id)));
  const tiles = list.map((p) => {
    const no = u.no.has(p.id), vid = FAC_TXT.includes(p.network);
    return `<div class="fac-tile ${no ? 'no' : ''} ${vid ? 'vid' : ''}" role="checkbox" tabindex="0" aria-checked="${!no}" data-fac-tile="${esc(p.id)}" aria-label="${esc(netName(p.network))}: ${txt(firstLine(p.text))}">
      <span class="fac-th">${I((NET[p.network] || [])[1] || 'doc', 13)}${esc(netName(p.network))}${vid ? (/https:\/\/\S+\.mp4/i.test(p.notes || '') ? '<small class="ok-t">видео готово</small>' : '<small>сценарий</small>') : p.direct === false ? '<small>сам не выйдет</small>' : ''}</span>
      <b class="clamp2">${txt(firstLine(p.text)) || 'Без текста'}</b>
      <small class="clamp2">${txt(String(p.text || '').split('\n').slice(1).join(' '))}</small>
      <span class="fac-mk" aria-hidden="true">${I(no ? 'x' : 'check', 12)}</span>
      ${inC.has(String(p.id)) ? `<button class="fac-open" type="button" data-post="${esc(p.id)}" aria-label="Открыть и поправить">${I('eye', 13)}</button>` : ''}
    </div>`;
  }).join('');
  const rest = Math.max(0, f.counts.drafts - list.length);
  return `<section class="panel fac-bat"><div class="p-h"><span class="p-ic">${I('check', 12)}</span><div><h2>Пачка на сегодня: <span class="num">${yes}</span> из ${list.length}</h2>${hint('Всё отмечено «да». Нажми на часть, чтобы убрать, глаз открывает текст для правки')}</div></div>
    ${thrLine()}
    <div class="fac-grid">${tiles}</div>
    <div class="fac-acts"><button class="btn pri" type="button" data-fac-go ${yes || u.no.size ? '' : 'disabled'}>${I('send', 15)}${yes ? `Одобрить ${yes}` : 'Убрать отмеченное'}${u.no.size ? `, убрать ${u.no.size}` : ''}</button>${u.no.size ? `<button class="btn" type="button" data-fac-all>Вернуть всё в «да»</button>` : ''}</div>
    <p class="muted fac-note">Одобренное само встанет в план: до ${c.perDay} в день в каждую сеть, в ${facHours(c)}. Убранное не удаляется.${list.some((p) => p.network === 'threads' && p.direct === false) ? ' Посты Threads останутся черновиками, пока Threads не подключён.' : ''}${rest ? ` Ещё ${num(rest)} в очереди, следующая пачка завтра.` : ''}</p>
  </section>`;
}
function facInputs(f) {
  const c = f.config, u = facUI(), clip = u.clip || c.clip, v = D.vgen;
  const tn = facNets(c, false), vn = facNets(c, true);
  const rec = c.record ? `<form class="panel form fac-in" data-form="fac-rec" autocomplete="off">
      <div class="p-h"><span class="p-ic">${I('camera', 12)}</span><div><h2>С записью</h2>${hint('Ты записываешь, Марк режет рилсы, Лиза пишет посты из расшифровки')}</div></div>
      <label class="fld">Ссылка на запись или путь к файлу на Mac<input class="inp" name="link" data-keep="fac-link" maxlength="1000" placeholder="https://youtube.com/watch?v=… или ~/Movies/запись.mov"></label>
      <label class="fld">О чём запись, если хочешь подсказать<input class="inp" name="about" data-keep="fac-about" maxlength="500" placeholder="5 тем недели, главное про агентов в продажах"></label>
      <button class="btn pri" type="submit">${I('send', 15)}Отдать в сборку</button>
      <small class="muted">Ролики: ${vn.map(netName).join(', ') || 'сети не выбраны'}. Посты: ${tn.map(netName).join(', ') || 'сети не выбраны'}. Всё придёт в пачку</small>
    </form>` : '';
  const ready = (v?.models || []).filter((m) => v.keys[m.provider]);
  const gen = c.gen ? `<form class="panel form fac-in" data-form="fac-gen" autocomplete="off">
      <div class="p-h"><span class="p-ic">${I('bulb', 12)}</span><div><h2>Без записи</h2>${hint('Из темы или лучшей идеи: посты пишет Лиза, ролик собирает Марк или генерация')}</div></div>
      <label class="fld">Тема<textarea class="inp" name="topic" data-keep="fac-topic" maxlength="2000" placeholder="Пусто: возьму лучшую идею Некита"></textarea></label>
      <fieldset class="opts"><legend>Ролик</legend><div class="opt-l">${[['none', 'Без ролика'], ['montage', 'Монтаж, бесплатно'], ['scenes', 'Генерация, платно']].map(([k, l]) => `<label class="opt"><input type="radio" name="clip" value="${k}" ${clip === k ? 'checked' : ''} data-fac-clip><span>${l}</span></label>`).join('')}</div></fieldset>
      ${clip === 'scenes' ? (ready.length ? `<label class="fld">Что в кадре<textarea class="inp" name="scene" data-keep="fac-scene" maxlength="2000" placeholder="Пусто: опишу кадр по теме сам"></textarea></label>
        <div class="two"><label class="fld">Модель<select class="inp" name="model">${ready.map((m) => `<option value="${m.id}">${esc(m.name)}, ${vgUsd(m.sample10 / 2)} за 5 с</option>`).join('')}</select></label><label class="fld">Длительность<select class="inp" name="duration">${[5, 8, 10].map((d) => `<option value="${d}">${d} с</option>`).join('')}</select></label></div>
        <small class="muted">Из лимита ${vgUsd(v.limit)} в месяц, осталось ${vgUsd(v.limit - v.spent - v.reserved)}</small>` : `<small class="muted">Для генерации нужен ключ и деньги на счёте провайдера: Маркетинг → Видео</small>`) : ''}
      <button class="btn pri" type="submit">${I('bulb', 15)}Запустить</button>
      <small class="muted">Посты: ${tn.map(netName).join(', ') || 'сети не выбраны'}. Сам завод берёт ${c.autoPosts ? `${c.autoPosts} идею в день, пока в очереди мало` : 'идеи только по кнопке'}</small>
    </form>` : '';
  const off = [!c.record && ['record', 'С записью'], !c.gen && ['gen', 'Без записи']].filter(Boolean);
  return `<div class="fac-ins">${rec}${gen}${off.map(([k, l]) => `<section class="panel fac-off"><b>${l}</b><span class="muted">выключено</span><button class="btn sm" type="button" data-fac-set="${k}" data-v="1">Включить</button></section>`).join('')}</div>`;
}
function facSetup(f) {
  const c = f.config;
  const chk = (key, val, on, lab) => `<label class="opt"><input type="checkbox" ${on ? 'checked' : ''} data-fac-cfg="${key}" value="${val}"><span>${lab}</span></label>`;
  const rad = (key, vals, cur, fmt) => `<div class="opt-l">${vals.map((x) => `<label class="opt"><input type="radio" name="fac-${key}" ${String(cur) === String(x) ? 'checked' : ''} data-fac-cfg="${key}" value="${x}"><span>${fmt(x)}</span></label>`).join('')}</div>`;
  const nets = Object.keys(f.networks || {});
  const steps = [
    'Некит каждое утро собирает идеи: вопросы из заявок, конкуренты, что зашло раньше.',
    c.record && 'Раз в неделю ты записываешь одно видео до часа и кидаешь ссылку сюда. Марк режет рилсы с субтитрами, Лиза пишет посты из расшифровки.',
    c.gen && `Без записи: ${c.autoPosts ? `каждый день ${c.autoPosts === 1 ? 'одна лучшая идея' : `${c.autoPosts} лучшие идеи`} сами становятся постами` : 'по кнопке тема становится постами'}${c.clip === 'montage' ? ', ролик Марк собирает монтажом' : c.clip === 'scenes' ? ', ролик делает генерация видео в пределах лимита' : ''}.`,
    `В ${c.batchHour}:00 приходит пачка до ${c.batchSize} частей${c.notify ? ' в бот и сюда' : ' сюда'}. Убираешь лишнее, жмёшь одну кнопку.`,
    `Одобренное встаёт в план: до ${c.perDay} в день в каждую сеть, в ${facHours(c)}.`,
    'Какие посты приносят заявки, видно в «Цифрах». Темы, которые привели людей, идут в следующую неделю.',
  ].filter(Boolean);
  return `<div class="fac-set">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('settings', 12)}</span><div><h2>Как настроен завод</h2><div class="sub">Меняется сразу, сохранять не нужно</div></div></div>
      <div class="fac-form">
        <fieldset class="opts"><legend>Откуда берётся контент</legend><div class="opt-l">${chk('record', 1, c.record, 'С записью')}${chk('gen', 1, c.gen, 'Без записи')}</div></fieldset>
        <fieldset class="opts"><legend>Соцсети</legend><div class="opt-l">${nets.map((n) => chk('nets', n, c.nets.includes(n), netName(n))).join('')}</div></fieldset>
        <fieldset class="opts"><legend>Ролики без записи</legend>${rad('clip', ['none', 'montage', 'scenes'], c.clip, (x) => ({ none:'не делать', montage:'монтаж, бесплатно', scenes:'генерация, платно' }[x]))}</fieldset>
        <fieldset class="opts"><legend>Постов по идеям в день</legend>${rad('autoPosts', [0, 1, 2, 3], c.autoPosts, (x) => (x ? `${x}` : 'только по кнопке'))}</fieldset>
        <fieldset class="opts"><legend>В день в каждую сеть</legend>${rad('perDay', [1, 2, 3], c.perDay, (x) => `${x}`)}</fieldset>
        <fieldset class="opts"><legend>Пачка приходит</legend>${rad('batchHour', [9, 10, 12, 18], c.batchHour, (x) => `в ${x}:00`)}</fieldset>
        <fieldset class="opts"><legend>Размер пачки</legend>${rad('batchSize', [8, 12, 20], c.batchSize, (x) => `${x}`)}</fieldset>
        <fieldset class="opts"><legend>Пачка в бот</legend><div class="opt-l">${chk('notify', 1, c.notify, 'присылать')}</div></fieldset>
      </div>
    </section>
    <section class="panel fac-rec"><div class="p-h"><span class="p-ic">${I('doc', 12)}</span><div><h2>Рецепт завода</h2><div class="sub">Так это работает. Можно показать кому угодно</div></div></div>
      <ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      <p class="muted">Твоё время: ${c.record ? 'запись до часа в неделю и ' : ''}5 минут в день на пачку.</p>
    </section>
  </div>`;
}
// Reels from parts (Kai 4.12.2026): hooks × middles × endings, two modes with a switch per kit.
const FK_PART = { hooks:['Хуки', 'хук', 'h'], mids:['Середины', 'середина', 'm'], ends:['Концовки', 'концовка', 'e'] };
const FK_ST = { queued:['free', 'в очереди'], work:['wait', 'собирается'], done:['ok', 'готов'], failed:['bad', 'не вышло'] };
const fkSec = (s) => `${(Math.round((Number(s) || 0) * 10) / 10).toString().replace('.', ',')}${NB}с`;
function facKits(f) {
  const u = facUI(), list = f.kits || [];
  const k = u.kit === 'new' ? null : list.find((x) => x.id === u.kit) || list[0];
  const chips = `<div class="filters" role="group" aria-label="Комплекты">${list.map((x) => `<button class="fp" type="button" data-fk-kit="${esc(x.id)}" aria-pressed="${k?.id === x.id}">${esc(x.topic.slice(0, 40))}<span class="num">${x.hooks.length * x.mids.length * x.ends.length}</span></button>`).join('')}<button class="fp" type="button" data-fk-kit="new" aria-pressed="${!k}">${I('plus', 13)}Новый комплект</button></div>`;
  return `<section class="panel fk" aria-labelledby="fk-h"><div class="p-h"><span class="p-ic">${I('film', 12)}</span><div><h2 id="fk-h">Сборка рилсов: хуки × середины × концовки</h2>${hint('Из 10 хуков, 5 середин и 3 концовок выходит 150 роликов. Сборка бесплатная, на сервере')}</div></div>
    ${chips}${k ? fkKit(k) : fkNew()}</section>`;
}
function fkNew() {
  const u = facUI(), mode = u.newMode || 'text', nm = u.newMids || 5;
  return `<form class="form fk-new" data-form="fk-new" autocomplete="off">
    <label class="fld">Тема комплекта<textarea class="inp" name="topic" data-keep="fk-topic" maxlength="300" placeholder="Как я отдал продажи ИИ-агенту"></textarea></label>
    <fieldset class="opts"><legend>Как снимаем</legend><div class="opt-l">${[['face', 'Я в кадре'], ['text', 'Текст на фоне']].map(([v, l]) => `<label class="opt"><input type="radio" name="mode" value="${v}" ${mode === v ? 'checked' : ''} data-fk-newmode><span>${l}</span></label>`).join('')}</div></fieldset>
    <fieldset class="opts"><legend>Середин</legend><div class="opt-l">${[5, 6, 7].map((n) => `<label class="opt"><input type="radio" name="nm" value="${n}" ${nm === n ? 'checked' : ''} data-fk-newmids><span>${n}</span></label>`).join('')}</div></fieldset>
    <p class="muted fk-math">10 хуков × ${nm} середин × 3 концовки = <b class="num">${10 * nm * 3}</b> роликов. ${mode === 'face' ? 'Ты запишешь 10 + ' + nm + ' + 3 = ' + (13 + nm) + ' коротких дублей.' : 'Нужно от 5 до 10 обычных кадров с телефона, снимать себя не надо.'}</p>
    <button class="btn pri" type="submit">${I('bulb', 15)}Написать комплект</button>
  </form>`;
}
function fkCol(k, part) {
  const u = facUI(), [title, one, key] = FK_PART[part], items = k[part], face = k.mode === 'face';
  if (u.edit === `${k.id}:${part}`) return `<form class="fk-col" data-form="fk-part" data-id="${esc(part)}"><div class="fk-ch"><b>${title}</b><span class="muted">по одному в строке</span></div>
    <textarea class="inp fk-ta" name="lines" rows="${Math.max(5, items.length + 1)}">${esc(items.map((x) => x.t).join('\n'))}</textarea>
    <div class="fk-ea"><button class="btn sm pri" type="submit">${I('check', 13)}Сохранить</button><button class="btn sm" type="button" data-fk-edit="">Отмена</button></div></form>`;
  const rows = items.map((x, i) => {
    const best = k.best[key] === i;
    return `<li class="${best ? 'best' : ''}"><span class="fk-i num">${i + 1}</span><span class="fk-tx">${txt(x.t) || '<span class="muted">пишется…</span>'}${face ? `<span class="fk-clip">${x.clip ? stChip('ok', `дубль ${fkSec(x.dur)}`) : stChip('free', 'нет дубля')}<label class="btn sm fk-up">${I('download', 12)}${x.clip ? 'Заменить' : 'Загрузить'}<input type="file" accept="video/*" data-fk-file="${part}:${i}" hidden></label></span>` : ''}</span>
      <button class="ibtn sm fk-star" type="button" data-fk-best="${key}:${i}" aria-pressed="${best}" aria-label="${best ? `Лучший ${one}` : `Сделать лучшим: ${one} ${i + 1}`}" title="${best ? 'лучший, идёт в сборку' : 'сделать лучшим'}">${best ? '★' : '☆'}</button></li>`;
  }).join('');
  return `<div class="fk-col"><div class="fk-ch"><b>${title}</b><span class="num muted">${items.length}</span><button class="btn sm" type="button" data-fk-edit="${k.id}:${part}" ${k.writing ? 'disabled' : ''}>Править</button></div>
    <ol class="fk-list">${rows}</ol>
    ${face ? `<label class="btn sm fk-upall">${I('download', 13)}Загрузить все по порядку<input type="file" accept="video/*" multiple data-fk-files="${part}" hidden></label>` : ''}</div>`;
}
function fkKit(k) {
  const u = facUI(), n = k.hooks.length * k.mids.length * k.ends.length, face = k.mode === 'face';
  const done = k.renders.filter((r) => r.status === 'done').length, open = k.renders.filter((r) => ['queued', 'work'].includes(r.status)).length;
  const need = face ? ['hooks', 'mids', 'ends'].reduce((a, p) => a + k[p].filter((x) => !x.clip).length, 0) : 0;
  const bg = !face ? `<div class="fk-bg"><div class="fk-ch"><b>Фоновые кадры</b><span class="num muted">${k.bg.length}</span></div>
      ${k.bg.length ? `<div class="fk-bgl">${k.bg.map((b, i) => `<span class="chip gl">кадр ${i + 1} · ${fkSec(b.dur)}<button class="fk-x" type="button" data-fk-bgdrop="${esc(b.f)}" aria-label="Убрать кадр ${i + 1}">${I('x', 11)}</button></span>`).join('')}</div>` : '<p class="muted">Сними от 5 до 10 обычных кадров, каждый от 5 до 15 секунд: идёшь по улице, кофе, ноутбук, рабочий стол.</p>'}
      <label class="btn sm fk-upall">${I('download', 13)}Добавить кадры<input type="file" accept="video/*" multiple data-fk-files="bg" hidden></label></div>`
    : `<p class="muted fk-hint">Каждую часть отдельным вертикальным дублем. «Загрузить все по порядку» раскладывает файлы по именам: назови их 01, 02, 03… ${need ? `Не хватает дублей: ${need}.` : 'Все дубли на месте.'}</p>`;
  // Music: one library for every kit, a switch per kit. Under Kai's voice it plays quietly.
  const lib = D.factory?.music || [], mOn = k.music !== false;
  const mus = `<div class="fk-bg fk-mus"><div class="fk-ch"><b>Музыка</b><span class="num muted">${lib.length}</span>
      <div class="seg" role="group" aria-label="Музыка в этом комплекте">${[[1, 'С музыкой'], [0, 'Без музыки']].map(([v, l]) => `<button type="button" data-fk-music="${v}" aria-pressed="${mOn === Boolean(v)}">${l}</button>`).join('')}</div></div>
      ${lib.length ? `<div class="fk-bgl">${lib.map((m) => `<span class="chip gl" title="${esc(m.name)}"><span class="fk-mn">${esc(m.name)}</span> · ${fkSec(m.dur)}<button class="fk-x" type="button" data-fk-musdrop="${esc(m.f)}" aria-label="Убрать трек ${esc(m.name)}">${I('x', 11)}</button></span>`).join('')}</div>` : '<p class="muted">Треков пока нет. Без них ролики собираются без музыки.</p>'}
      <p class="muted">${face ? 'Под твоим голосом музыка звучит тихо, в паузах её слышно.' : 'В роликах с текстом музыка главный звук.'} Треки общие для всех комплектов, в каждом ролике по очереди. Только треки, на которые есть права: Instagram глушит чужую музыку.</p>
      <label class="btn sm fk-upall">${I('download', 13)}Добавить треки<input type="file" accept="audio/*,video/*" multiple data-fk-files="music" hidden></label></div>`;
  const steps = [
    ['hooks', `1. Хуки`, `${k.hooks.length} роликов: каждый хук с ★ серединой и ★ концовкой`],
    ['mids', `2. Середины`, `${k.mids.length}: ★ хук с каждой серединой`],
    ['ends', `3. Концовки`, `${k.ends.length}: ★ хук и ★ середина с каждой концовкой`],
  ];
  const vids = [...k.renders].reverse().slice(0, u.fkMore ? 400 : 24).map((r) => {
    const [sk, sl] = FK_ST[r.status] || ['free', r.status];
    return `<div class="fk-r ${r.status}"><button class="fk-play" type="button" ${r.status === 'done' ? `data-fk-play="${esc(r.id)}"` : 'disabled'} aria-label="Смотреть: хук ${r.h + 1}, середина ${r.m + 1}, концовка ${r.e + 1}">${r.status === 'done' ? I('film', 18) : r.status === 'work' ? '<span class="spin" aria-hidden="true"></span>' : I(r.status === 'failed' ? 'alert' : 'clock', 16)}</button>
      <span class="fk-rl"><b>Х${r.h + 1} · С${r.m + 1} · К${r.e + 1}</b>${stChip(sk, sl)}<small class="muted">${r.mode === 'face' ? 'в кадре' : 'текст'}${r.music ? ' · с музыкой' : ''}${r.size ? ` · ${(r.size / 1e6).toFixed(1).replace('.', ',')}${NB}МБ` : ''}${r.err ? ` · ${esc(r.err.slice(0, 80))}` : ''}</small></span></div>`;
  }).join('');
  return `<div class="fk-head">
      <div class="fk-t"><b>${txt(k.topic)}</b><span class="muted">${k.hooks.length} × ${k.mids.length} × ${k.ends.length} = <b class="num">${n}</b> роликов</span></div>
      <div class="seg" role="group" aria-label="Как снимаем">${[['face', 'Я в кадре'], ['text', 'Текст на фоне']].map(([v, l]) => `<button type="button" data-fk-mode="${v}" aria-pressed="${k.mode === v}">${l}</button>`).join('')}</div>
      <button class="btn sm" type="button" data-fk-rewrite ${k.writing ? 'disabled' : ''}>${I('refresh', 13)}Переписать тексты</button>
      <button class="btn sm" type="button" data-fk-del>${I('x', 13)}Удалить</button>
    </div>
    ${k.writing ? `<div class="banner"><span class="xi">${I('bulb', 18)}</span><span><b>Лиза пишет комплект</b><small>Это около минуты</small></span></div>` : ''}
    ${k.error ? `<p class="fk-err">${esc(k.error)}</p>` : ''}
    <div class="fk-cols">${fkCol(k, 'hooks')}${fkCol(k, 'mids')}${fkCol(k, 'ends')}</div>
    ${bg}${mus}
    <div class="fk-steps">${steps.map(([s, t, d]) => `<button class="fk-step" type="button" data-fk-run="${s}" ${k.ready ? 'disabled' : ''}><b>${t}</b><small>${d}</small></button>`).join('')}
      <button class="fk-step all" type="button" data-fk-run="all" ${k.ready ? 'disabled' : ''}><b>Собрать все ${n}</b><small>примерно ${Math.max(1, Math.round(n * 12 / 60))} мин, по одному</small></button></div>
    ${k.ready ? `<p class="muted fk-hint">Пока нельзя собрать: ${esc(k.ready)}.</p>` : ''}
    ${k.renders.length ? `<div class="fk-rh"><b>Ролики</b><span class="muted">готово ${done}${open ? `, в работе ${open}` : ''}</span>${done ? `<button class="btn sm" type="button" data-fk-send>${I('send', 13)}Последние ${Math.min(10, done)} в бот</button><button class="btn sm" type="button" data-fk-clear>Убрать готовые</button>` : ''}</div>
      <div class="fk-rs">${vids}</div>${k.renders.length > 24 && !u.fkMore ? `<button class="btn sm gap" type="button" data-fk-more>Показать все ${k.renders.length}</button>` : ''}` : ''}`;
}
// Uploads go in pieces: the server takes 30 MB per request.
const fkB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
async function fkUpload(kit, part, files, start = 0) {
  const CH = 6_000_000, list = [...files];
  if (!list.length) return;
  try {
    for (const [i, file] of list.entries()) {
      const total = Math.max(1, Math.ceil(file.size / CH)), up = Math.random().toString(36).slice(2, 12);
      for (let s = 0; s < total; s++) {
        toast(`Загружаю ${list.length > 1 ? `${i + 1} из ${list.length}, ` : ''}${Math.round((s / total) * 100)}%`);
        await api('/api/upload/factory', { method:'POST', body:{ kit, part, index: start + i, name: file.name, up, seq: s, total, data: await fkB64(file.slice(s * CH, (s + 1) * CH)) } });
      }
    }
    toast(list.length > 1 ? `Загружено: ${list.length}` : 'Загружено');
  } catch (e) { if (!(e instanceof AuthError)) toast(e.message || 'Не загрузилось', true); }
  await load(['factory']); render({ calm:true });
}
// The player sits outside the page, so live updates do not restart the clip.
async function fkPlay(kit, id) {
  document.querySelector('.fk-player')?.remove();
  const host = document.createElement('div');
  host.className = 'fk-player';
  host.innerHTML = `<div class="fk-pv" role="dialog" aria-modal="true" aria-label="Ролик"><button class="ibtn sm" type="button" data-fk-close aria-label="Закрыть">${I('x', 16)}</button><div class="fk-pw">${skRows(1, 400)}</div></div>`;
  document.body.appendChild(host);
  const close = () => { const v = host.querySelector('video'); if (v?.src) URL.revokeObjectURL(v.src); host.remove(); document.removeEventListener('keydown', esc1, true); };
  const esc1 = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  document.addEventListener('keydown', esc1, true);
  host.addEventListener('click', (e) => { if (e.target === host || e.target.closest('[data-fk-close]')) close(); });
  try {
    const res = await fetch(`/api/factory/kits/${encodeURIComponent(kit)}/reel/${encodeURIComponent(id)}`, { headers: headers(false), credentials:'same-origin' });
    if (!res.ok) throw new Error('Ролик не открылся');
    const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type:'video/mp4' }));
    if (!host.isConnected) return URL.revokeObjectURL(url);
    host.querySelector('.fk-pw').innerHTML = `<video src="${url}" controls autoplay playsinline></video>`;
  } catch (e) { host.querySelector('.fk-pw').innerHTML = `<p class="fk-err">${esc(e.message)}</p>`; }
}
document.addEventListener('click', async (e) => {
  const t = e.target; if (!t.closest?.('.fk')) return;
  const u = facUI(), k = (D.factory?.kits || []).find((x) => x.id === u.kit) || (u.kit === 'new' ? null : D.factory?.kits?.[0]);
  const kc = t.closest('[data-fk-kit]'); if (kc) { u.kit = kc.dataset.fkKit; u.edit = null; u.fkMore = false; return render({ calm:true }); }
  if (!k) return;
  const ed = t.closest('[data-fk-edit]'); if (ed) { u.edit = ed.dataset.fkEdit || null; return render({ calm:true }); }
  const md = t.closest('[data-fk-mode]'); if (md) { if (md.dataset.fkMode !== k.mode) await act(() => api(`/api/factory/kits/${k.id}`, { method:'PATCH', body:{ mode: md.dataset.fkMode } }), md.dataset.fkMode === 'face' ? 'Теперь ты в кадре' : 'Теперь текст на фоне', ['factory']); return; }
  const bs = t.closest('[data-fk-best]'); if (bs) { const [key, i] = bs.dataset.fkBest.split(':'); return act(() => api(`/api/factory/kits/${k.id}`, { method:'PATCH', body:{ best:{ [key]: Number(i) } } }), null, ['factory']); }
  if (t.closest('[data-fk-rewrite]')) return once('[data-fk-rewrite]', () => act(() => api(`/api/factory/kits/${k.id}/rewrite`, { method:'POST' }), 'Лиза переписывает комплект', ['factory']));
  if (t.closest('[data-fk-del]')) { if (!(await ask(`Удалить комплект «${k.topic.slice(0, 60)}» вместе с дублями и роликами? Вернуть не получится.`))) return; return act(() => api(`/api/factory/kits/${k.id}`, { method:'DELETE' }), 'Комплект удалён', ['factory'], () => { u.kit = null; }); }
  const mu = t.closest('[data-fk-music]'); if (mu) { const on = mu.dataset.fkMusic === '1'; if (on !== (k.music !== false)) await act(() => api(`/api/factory/kits/${k.id}`, { method:'PATCH', body:{ music: on } }), on ? 'Ролики будут с музыкой' : 'Ролики будут без музыки', ['factory']); return; }
  const md2 = t.closest('[data-fk-musdrop]'); if (md2) { if (!(await ask('Убрать этот трек из библиотеки? Он пропадёт из всех комплектов, собранные ролики останутся.'))) return; return act(() => api('/api/factory/music/drop', { method:'POST', body:{ f: md2.dataset.fkMusdrop } }), 'Трек убран', ['factory']); }
  const bd = t.closest('[data-fk-bgdrop]'); if (bd) return act(() => api(`/api/factory/kits/${k.id}/bg-drop`, { method:'POST', body:{ f: bd.dataset.fkBgdrop } }), 'Кадр убран', ['factory']);
  const run = t.closest('[data-fk-run]');
  if (run) {
    const st = run.dataset.fkRun, n = k.hooks.length * k.mids.length * k.ends.length;
    if (st === 'all' && !(await ask(`Собрать все ${n} роликов? Это около ${Math.max(1, Math.round(n * 12 / 60))} минут работы сервера и ${Math.round(n * (k.mode === 'face' ? 3 : 0.5))} МБ места. Выпускать все сразу не стоит.`))) return;
    return once(`[data-fk-run="${st}"]`, () => act(() => api(`/api/factory/kits/${k.id}/render`, { method:'POST', body:{ stage: st } }), null, ['factory'], (r) => toast(r?.added ? `В очереди ${r.added}, готовые появятся ниже` : 'Эти ролики уже собраны')));
  }
  const pl = t.closest('[data-fk-play]'); if (pl) return fkPlay(k.id, pl.dataset.fkPlay);
  if (t.closest('[data-fk-send]')) { const ids = [...k.renders].reverse().filter((r) => r.status === 'done').slice(0, 10).map((r) => r.id); return once('[data-fk-send]', () => act(() => api(`/api/factory/kits/${k.id}/send`, { method:'POST', body:{ ids } }), `Отправил в бот: ${ids.length}`, [])); }
  if (t.closest('[data-fk-clear]')) { if (!(await ask('Убрать все готовые ролики этого комплекта? Файлы удалятся, тексты и дубли останутся.'))) return; return act(() => api(`/api/factory/kits/${k.id}/drop`, { method:'POST', body:{ ids: k.renders.filter((r) => ['done', 'failed'].includes(r.status)).map((r) => r.id) } }), 'Убрал', ['factory']); }
  if (t.closest('[data-fk-more]')) { u.fkMore = true; return render({ calm:true }); }
});
document.addEventListener('change', (e) => {
  const t = e.target; if (!t.closest?.('.fk')) return;
  const u = facUI();
  if (t.matches('[data-fk-newmode]')) { u.newMode = t.value; return render({ calm:true }); }
  if (t.matches('[data-fk-newmids]')) { u.newMids = Number(t.value); return render({ calm:true }); }
  const k = (D.factory?.kits || []).find((x) => x.id === u.kit) || D.factory?.kits?.[0]; if (!k) return;
  if (t.matches('[data-fk-file]')) { const [part, i] = t.dataset.fkFile.split(':'); return fkUpload(k.id, part, t.files, Number(i)); }
  if (t.matches('[data-fk-files]')) { const files = [...t.files].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric:true })); return fkUpload(k.id, t.dataset.fkFiles, files, 0); }
});
function renderFactory() {
  const head = phPlace('Идеи → части → твоё «да» → соцсети → цифры');
  return head + need(['factory'], () => { const f = D.factory; return `<div class="fac-a">${facBatch(f)}${facInputs(f)}</div>${facKits(f)}${facBelt(f)}${ideasPanels()}${facSetup(f)}`; }, skRows(4, 120));
}
// Clicks and changes of the factory screen.
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!t.closest || !t.closest('.fac-bat, .fac-ins')) return;
  if (t.closest('[data-post]')) return;
  const tile = t.closest('[data-fac-tile]');
  if (tile) { const u = facUI(), id = Number(tile.dataset.facTile); u.no.has(id) ? u.no.delete(id) : u.no.add(id); return render({ calm:true }); }
  if (t.closest('[data-fac-all]')) { facUI().no.clear(); return render({ calm:true }); }
  const on = t.closest('[data-fac-set]');
  if (on) return act(() => api('/api/factory/config', { method:'POST', body:{ [on.dataset.facSet]: true } }), 'Включил', ['factory']);
  if (t.closest('[data-fac-go]')) {
    const u = facUI(), list = D.factory?.batch || [];
    const approve = list.filter((p) => !u.no.has(p.id)).map((p) => p.id), drop = list.filter((p) => u.no.has(p.id)).map((p) => p.id);
    return once('[data-fac-go]', () => act(() => api('/api/factory/batch', { method:'POST', body:{ approve, drop } }), null, ['factory', 'content', 'thr'], (r) => {
      u.no.clear();
      const n = r?.planned?.length || 0, w = r?.waiting || [];
      toast(!approve.length ? 'Убрал' : !w.length ? `Одобрено ${n}, встают в план` : n ? `${n} встают в план, ${w.length} ждут: ${w[0].why}` : `Сами не выйдут: ${w[0].why}`, Boolean(approve.length && !n && w.length));
    }));
  }
});
document.addEventListener('click', (e) => {
  const j = e.target.closest?.('[data-jump]');
  if (j) document.getElementById(j.dataset.jump)?.scrollIntoView({ behavior:'smooth', block:'start' });
});
document.addEventListener('keydown', (e) => {
  const tile = e.target.closest?.('[data-fac-tile]');
  if (tile && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); tile.click(); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches?.('[data-fac-clip]')) { facUI().clip = t.value; return render({ calm:true }); }
  if (!t.matches?.('[data-fac-cfg]')) return;
  const k = t.dataset.facCfg, c = D.factory?.config; if (!c) return;
  let v;
  if (k === 'nets') v = [...document.querySelectorAll('[data-fac-cfg="nets"]:checked')].map((x) => x.value);
  else if (t.type === 'checkbox') v = t.checked;
  else v = ['clip'].includes(k) ? t.value : Number(t.value);
  if (k === 'clip') facUI().clip = null;
  act(() => api('/api/factory/config', { method:'POST', body:{ [k]: v } }), 'Сохранил', ['factory'], null).then((ok) => { if (!ok) render({ calm:true }); });
});
// The Video agent's task for Kai's recording: cut, transcribe, write posts, everything as drafts for the batch.
function facRecPrompt(c, link, about) {
  const vn = facNets(c, true), tn = facNets(c, false);
  return [
    'Задача из пульта, Маркетинг → Завод: запись владельца в сборку.',
    '',
    `Исходник: ${link}`,
    about ? `О чём запись: ${about}` : '',
    '',
    `1. OpenShorts: нарежь от 8 до 12 коротких роликов 9:16 по самым сильным моментам, с субтитрами и обложкой. Сети: ${(vn.length ? vn : ['instagram']).map(netName).join(', ')}.`,
    '2. Сделай расшифровку записи.',
    tn.length ? `3. Из расшифровки напиши посты для ${tn.map(netName).join(', ')}: по одной сильной мысли на пост, до 10 постов, словами владельца, простыми словами, без длинных тире и без выдуманных цифр.` : '',
    '4. Сохрани всё черновиками через mainframe content_save_drafts: посты в их сети; каждый ролик отдельным черновиком в сеть instagram, подпись к рилсу в text, путь к файлу и таймкоды в notes.',
    '5. Ничего не публикуй: всё уходит владельцу в пачку на проверку. Если content_save_drafts недоступен, пришли расшифровку и пути к роликам ответом.',
  ].filter((x) => x !== '').join('\n');
}
/* ================= Маркетинг: Студия ================= */
// The pult's own studio (Kai, 5.12.2026: «стилизуй под нашу, не их окно в нашем, а всё в нашем»): every video and
// image model OpenRouter lists, the price before the button, the same monthly limit as the factory's clips
// (personal/video). Finished files live on the server and open at /studio/media/ behind the pult sign-in.
const stUI = () => (S.ui.studio ||= { kind:'video', vm:null, im:null, ar:'9:16', dur:null, res:null, audio:true, ref:null, show:'all' });
// Clips made before the studio carry the factory's short model names.
const ST_OLD = { wan:'Wan 3.0', heygen:'HeyGen Video 1', seedance:'Seedance 2.5' };
const ST_SHORT = { '360p':360, '480p':480, '720p':720, '768p':768, '1080p':1080, '2K':1440, '4K':2160 };
function stDims(res, ar) { const [a, b] = String(ar || '9:16').split(':').map(Number), sh = ST_SHORT[res] || 720, lg = Math.round((sh * Math.max(a, b)) / Math.min(a, b)); return a >= b ? [lg, sh] : [sh, lg]; }
// The same reading of OpenRouter's price SKUs as the server (personal/video videoPrice).
function stPrice(skus, { duration, resolution, aspect_ratio, audio }) {
  const s0 = skus || {}, r = String(resolution || '').toLowerCase();
  const pick = (bases) => { for (const b of bases) for (const k of [`${b}_${r}`, b]) if (s0[k] != null && Number.isFinite(Number(s0[k]))) return Number(s0[k]); return null; };
  const ps = pick(audio ? ['duration_seconds_with_audio', 'duration_seconds'] : ['duration_seconds_without_audio', 'duration_seconds', 'duration_seconds_with_audio']);
  if (ps != null) return ps * duration;
  const c = pick(['cents_per_video_output_second', 'cents_per_second_output']);
  if (c != null) return (c / 100) * duration;
  const t = pick(audio ? ['video_tokens'] : ['video_tokens_without_audio', 'video_tokens']);
  if (t != null) { const [w, h] = stDims(resolution, aspect_ratio); return ((w * h * duration * 24) / 1024) * t; }
  return null;
}
function stModel(g, u) { const list = u.kind === 'video' ? g.video : g.image, id = u.kind === 'video' ? u.vm : u.im; return list.find((m) => m.id === id) || list[0]; }
// The choices, fitted to what the model can do.
function stOpts(m, u) {
  const ar = m.ars.includes(u.ar) ? u.ar : m.ars.includes('9:16') ? '9:16' : m.ars[0];
  const res = m.res?.length ? (m.res.includes(u.res) ? u.res : m.res.includes('720p') ? '720p' : m.res.includes('1K') ? '1K' : m.res[0]) : '';
  const dur = u.kind === 'video' ? (m.durs.includes(u.dur) ? u.dur : m.durs.includes(5) ? 5 : m.durs[0]) : null;
  return { ar, res, dur, audio: u.kind === 'video' && m.audio && u.audio !== false };
}
const stSel = (key, label, vals, cur, fmt = (v) => v) => `<label class="fld">${label}<select class="inp" data-st="${key}">${vals.map((v) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(fmt(v))}</option>`).join('')}</select></label>`;
function stModelSel(list, cur) {
  const top = list.slice(0, 12), rest = list.slice(12);
  const opt = (m) => `<option value="${esc(m.id)}" ${m.id === cur ? 'selected' : ''}>${esc(m.name)}</option>`;
  return `<label class="fld st-mfld">Модель<select class="inp" data-st="model"><optgroup label="Главные">${top.map(opt).join('')}</optgroup>${rest.length ? `<optgroup label="Все остальные">${rest.map(opt).join('')}</optgroup>` : ''}</select></label>`;
}
function stCard(j) {
  const [k, lab] = VG_ST[j.status] || ['', j.status];
  const [w, h] = String(j.aspect_ratio || '9:16').split(':').map(Number);
  const src = j.media ? `/studio/media/${encodeURIComponent(j.media)}` : '';
  const media = j.status === 'completed' && src
    ? (j.kind === 'image' ? `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${esc(String(j.prompt).slice(0, 80))}" loading="lazy"></a>` : `<video src="${src}" controls playsinline preload="metadata"></video>`)
    : j.status === 'failed' ? `<div class="st-state fail">${I('alert', 18)}<span>${esc(/402|balance|credit/i.test(j.error || '') ? 'на счёте OpenRouter нет денег' : String(j.error || 'не вышло').slice(0, 140))}</span></div>`
      : `<div class="st-state"><span class="st-spin" aria-hidden="true"></span><span>${j.kind === 'image' ? 'рисуется' : 'снимается'}, начато ${when(j.created)}</span></div>`;
  const price = j.status === 'completed' || j.status === 'failed' ? j.cost : j.est;
  return `<article class="st-card">
    <div class="st-media" style="aspect-ratio:${w || 9}/${h || 16}">${media}</div>
    <div class="st-meta">
      <span class="r1"><b class="clamp1">${esc(j.name || ST_OLD[j.model] || j.model)}</b>${stChip(k, lab)}</span>
      <small class="clamp2">${esc(j.prompt)}</small>
      <span class="st-row"><span class="muted num">${j.kind === 'image' ? 'картинка' : `${j.duration} с`} · ${vgUsd(price)}</span><span class="st-acts">
        ${src && j.status === 'completed' ? `<a class="ibtn sm" href="${src}" download aria-label="Скачать" title="Скачать">${I('download', 14)}</a>` : ''}
        <button class="ibtn sm" type="button" data-st-again="${esc(j.id)}" aria-label="Ещё раз с этим описанием" title="Ещё раз">${I('refresh', 14)}</button>
        ${['completed', 'failed'].includes(j.status) ? `<button class="ibtn sm" type="button" data-st-del="${esc(j.id)}" aria-label="Удалить" title="Удалить">${I('x', 14)}</button>` : ''}
      </span></span>
    </div>
  </article>`;
}
function renderStudio() {
  const head = ph('Маркетинг', 'Студия: видео и картинки на любых моделях OpenRouter. Каждый запуск платный и идёт из лимита на месяц') + subnav();
  return head + need(['studio'], () => {
    const g = D.studio, u = stUI();
    if (!g.key) return emptyBox('film', 'Нет ключа OpenRouter', 'Вставь ключ в «Маркетинг → Видео», и студия заработает');
    if (!g.video.length) return emptyBox('alert', 'Каталог моделей не загрузился', esc(g.error || 'OpenRouter не ответил, обнови страницу через минуту'));
    const m = stModel(g, u), o = stOpts(m, u), vid = u.kind === 'video';
    const est = vid ? stPrice(m.skus, { duration: o.dur, resolution: o.res, aspect_ratio: o.ar, audio: o.audio }) : null;
    const over = vid && est != null && (est > g.left || est > 5);
    const pct = Math.min(100, Math.round(((g.spent + g.reserved) / g.limit) * 100));
    const list = g.jobs.filter((j) => u.show === 'all' || (u.show === 'image' ? j.kind === 'image' : j.kind !== 'image'));
    const showSeg = [['all', 'Все'], ['video', 'Видео'], ['image', 'Картинки']].map(([k, t]) => `<button type="button" data-st-show="${k}" aria-pressed="${u.show === k}">${t}</button>`).join('');
    return `<div class="studio">
      <section class="panel st-comp" aria-label="Новый запуск">
        <div class="st-top">
          <div class="seg" role="group" aria-label="Что делаем"><button type="button" data-st-kind="video" aria-pressed="${vid}">${I('film', 13)} Видео</button><button type="button" data-st-kind="image" aria-pressed="${!vid}">${I('camera', 13)} Картинка</button></div>
          <div class="st-money"><span>Осталось <b class="num">${vgUsd(g.left)}</b> из ${vgUsd(g.limit)} за месяц</span><span class="vg-bar" role="img" aria-label="Потрачено ${vgUsd(g.spent)} из ${vgUsd(g.limit)}"><i style="width:${pct}%"></i></span></div>
        </div>
        <form class="st-form" data-form="studio" autocomplete="off">
          <textarea class="inp st-prompt" name="prompt" data-keep="st-prompt" rows="3" placeholder="${vid ? 'Опиши кадр: кто в кадре, что происходит, как движется камера, свет, звук. На английском модели понимают точнее' : 'Опиши картинку: что на ней, стиль, свет, цвета, надписи'}"></textarea>
          <div class="st-opts">
            ${stModelSel(vid ? g.video : g.image, m.id)}
            ${stSel('ar', 'Формат', m.ars, o.ar)}
            ${vid ? stSel('dur', 'Длительность', m.durs, o.dur, (v) => `${v} с`) : ''}
            ${o.res ? stSel('res', 'Качество', m.res, o.res) : ''}
            ${vid && m.audio ? `<label class="st-check"><input type="checkbox" data-st="audio" ${o.audio ? 'checked' : ''}> Со звуком</label>` : ''}
          </div>
          <div class="st-go">
            ${(vid ? m.frame : m.refs) ? (u.ref ? `<span class="pill-sm st-ref on">${I('camera', 13)}<span class="clamp1">${esc(u.ref.name)}</span><button type="button" data-st-unref aria-label="Убрать картинку">${I('x', 12)}</button></span>`
              : `<label class="pill-sm st-ref">${I('plus', 13)}${vid ? 'Первый кадр' : 'Картинка-образец'}<input type="file" accept="image/*" data-st-ref hidden></label>`) : ''}
            <span class="st-price ${over ? 'down' : ''}">${vid ? (est == null ? 'цена неизвестна' : `≈ <b class="num">${vgUsd(est)}</b>${est > 5 ? ', дороже $5 за ролик: сократи или возьми качество ниже' : est > g.left ? ', не хватает лимита' : ''}`) : 'картинка стоит центы, точная цена после'}</span>
            <button class="btn pri" type="submit" ${over ? 'disabled' : ''}>${I('send', 14)}${vid ? 'Снять видео' : 'Нарисовать'}</button>
          </div>
        </form>
      </section>
      <section class="st-gal" aria-labelledby="st-gh">
        <div class="st-gh"><h2 id="st-gh">Готовое</h2><div class="seg" role="group" aria-label="Показать">${showSeg}</div></div>
        ${list.length ? `<div class="st-grid">${list.map(stCard).join('')}</div>` : emptyBox(vid ? 'film' : 'camera', 'Пока пусто', 'Опиши, что нужно, и нажми кнопку: готовое появится здесь')}
      </section>
    </div>`;
  }, skRows(3, 140));
}
// While something is being made, the list is looked at every 10 s; the page redraws only when a status changed.
let stTimer = null;
const stSig = () => (D.studio?.jobs || []).map((j) => `${j.id}:${j.status}`).join(',');
function stPoll() {
  clearTimeout(stTimer);
  if (S.route !== 'marketing/studio' || !(D.studio?.jobs || []).some((j) => ['pending', 'in_progress'].includes(j.status))) return;
  stTimer = setTimeout(async () => {
    const before = stSig();
    try { await load(['studio']); } catch { /* the next look tries again */ }
    if (S.route !== 'marketing/studio') return;
    if (stSig() !== before) render({ calm:true });
    stPoll();
  }, 10000);
}
document.addEventListener('click', async (e) => {
  const t = e.target; if (!t.closest?.('.studio')) return;
  const u = stUI();
  const kd = t.closest('[data-st-kind]'); if (kd) { u.kind = kd.dataset.stKind; return render({ calm:true }); }
  const sh = t.closest('[data-st-show]'); if (sh) { u.show = sh.dataset.stShow; return render({ calm:true }); }
  if (t.closest('[data-st-unref]')) { u.ref = null; return render({ calm:true }); }
  const ag = t.closest('[data-st-again]');
  if (ag) {
    const j = (D.studio?.jobs || []).find((x) => x.id === ag.dataset.stAgain); if (!j) return;
    Object.assign(u, { kind: j.kind === 'image' ? 'image' : 'video', ar: j.aspect_ratio, res: j.resolution || null, dur: j.duration || null });
    if (j.kind === 'image') u.im = j.model; else u.vm = j.model;
    render({ calm:true });
    const ta = document.querySelector('.studio [data-keep="st-prompt"]'); if (ta) { ta.value = j.prompt; ta.focus(); ta.scrollIntoView({ block:'center', behavior:'smooth' }); }
    return;
  }
  const dl = t.closest('[data-st-del]');
  if (dl) { if (!(await ask('Удалить из студии? Файл пропадёт с сервера, потраченные деньги останутся в лимите.'))) return; return act(() => api(`/api/video/studio/${encodeURIComponent(dl.dataset.stDel)}`, { method:'DELETE' }), 'Удалено', ['studio']); }
});
document.addEventListener('change', async (e) => {
  const t = e.target; if (!t.closest?.('.studio')) return;
  const u = stUI();
  if (t.matches('[data-st-ref]')) {
    const f = t.files?.[0]; if (!f) return;
    if (f.size > 20e6) { toast('Картинка больше 20 МБ, возьми поменьше', true); return; }
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f); });
    const out = await act(() => api('/api/upload', { method:'POST', body:{ name: f.name, data } }), null);
    if (out?.path) { u.ref = { path: out.path, name: f.name }; render({ calm:true }); }
    return;
  }
  const k = t.dataset.st; if (!k) return;
  if (k === 'model') { if (u.kind === 'video') u.vm = t.value; else u.im = t.value; }
  else if (k === 'audio') u.audio = t.checked;
  else if (k === 'dur') u.dur = Number(t.value);
  else u[k] = t.value;
  render({ calm:true });
});
function renderVideo() {
  const vp = videoProj();
  // Ordering a reel lives in «Завод» (audit 4.12.2026); this tab keeps the history, the limit and the keys.
  const toFac = `<button class="banner link" type="button" data-nav="marketing/factory"><span class="xi">${I('film', 18)}</span><span><b>Заказать ролик</b><small>В «Заводе»: с твоей записью или без неё, ролики придут в пачку</small></span>${I('chevR', 16)}</button>`;
  const tl = vp ? S.tl[vp.id] : null;
  const runs = !D.projects ? need(['projects'], () => '', skRows(3, 80))
    : !vp ? emptyBox('film', 'Марка нет', 'Нужен проект «Видео» в мейнфрейме')
      : tl ? ((() => { const jobs = [...tl].reverse().filter((r) => !isCmd(r.prompt) && !isCmd(runTitle(r.prompt))); return jobs.length ? jobs.slice(0, 12).map(videoRun).join('') : emptyBox('film', 'Роликов пока нет', 'Закажи ролик в «Заводе», и задача появится здесь'); })())
        : S.tlErr[vp.id] ? errBox(['tl'], S.tlErr[vp.id]).replace('data-retry="tl"', `data-tl="${esc(vp.id)}"`) : skRows(3, 80);
  const tools = `<section class="panel"><div class="p-h"><span class="p-ic">${I('settings', 12)}</span><h2>Чем делаем</h2></div>
    <div class="tools">
      <div class="tool"><b>OpenMontage</b><span>ролики с нуля: сценарий, озвучка, субтитры, монтаж</span>${stChip('ok', 'готов')}</div>
      <div class="tool"><b>OpenShorts</b><span>нарезка длинных видео на короткие ролики</span>${stChip('ok', 'готов')}</div>
      <div class="tool"><b>MuseTalk</b><span>говорящая голова твоим лицом</span>${stChip('free', 'позже')}</div>
    </div></section>`;
  return `${phPlace('Мастерская: готовые ролики, лимит и ключи')}${toFac}
  <div class="vid-a">
    <div class="vid-l">${vgenPanel()}${tools}</div>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('history', 12)}</span><div><h2>В работе и готовые</h2><div class="sub">Последние задачи Марка</div></div>${vp ? `<div class="right"><button class="pill-sm" type="button" data-proj="${esc(vp.id)}">Чат ${I('chevR', 12)}</button></div>` : ''}</div><div class="vruns">${runs}</div></section>
  </div>`;
}

// Telegram's own confirm inside the Mini App (some clients ignore window.confirm there).
function ask(text) {
  if (inTG && tg.showConfirm) return new Promise((r) => tg.showConfirm(text, (ok) => r(Boolean(ok))));
  // The pult's own dialog (Enter = yes, Esc = no); the button says what happens.
  const verb = /удал/i.test(text) ? 'Удалить' : /отвяз/i.test(text) ? 'Отвязать' : /останов/i.test(text) ? 'Остановить' : /выключ/i.test(text) ? 'Выключить' : 'Да';
  const danger = verb !== 'Да';
  return new Promise((res) => {
    const prev = document.activeElement;
    const host = document.createElement('div');
    host.className = 'cfm';
    host.innerHTML = `<div class="cfm-s"></div><div class="cfm-box" role="alertdialog" aria-modal="true" aria-labelledby="cfm-t"><p id="cfm-t">${esc(text)}</p><div class="cfm-a"><button class="btn" type="button" data-cfm="0">Отмена</button><button class="btn pri ${danger ? 'danger' : ''}" type="button" data-cfm="1">${verb}</button></div></div>`;
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
      else if (e.key === 'Tab') { const b = [...host.querySelectorAll('button')]; const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); }
    };
    function done(v) { document.removeEventListener('keydown', key, true); host.remove(); prev?.focus?.({ preventScroll:true }); res(v); }
    host.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-cfm]'); if (b) done(b.dataset.cfm === '1'); else if (e.target.classList.contains('cfm-s')) done(false); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(host);
    host.querySelector(danger ? '[data-cfm="0"]' : '[data-cfm="1"]').focus();
  });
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
      <div class="acts"><button class="btn" type="button" data-note-del="${esc(n.name)}">${I('x', 15)}Удалить заметку</button>${n.always ? '<span class="chip">всегда в голове</span>' : ''}${n.updated ? `<span class="chip">обновлена ${dayWord(n.updated)}</span>` : ''}</div></div>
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
  document.body.classList.add('drawer-open');
  if (inTG) try { tg.BackButton?.show(); } catch { /* old client */ }
}
function closeDrawer() {
  if (!S.drawer) return;
  S.drawer = null; $('#drawerHost').innerHTML = '';
  document.body.classList.remove('drawer-open');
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
  const R = { deal:() => dealDrawer(d.id), mess:() => messDrawer(), edit:() => editDrawer(), stages:() => stagesDrawer(), notif:() => notifDrawer(d), wa:() => waDrawer(), igc:() => igcDrawer(), thr:() => thrDrawer(), msg:() => msgDrawer(d.id), ask:() => askDrawer(d.id), proj:() => projDrawer(d.id), note:() => noteDrawer(d.id), doc:() => docDrawer(d), post:() => postDrawer(d.id), todo:() => todoDrawer(d.id), day:() => dayDrawer(d), item:() => itemDrawer(d), new:() => newDealDrawer(d.pre), why:() => whyDrawer(d.id) };
  try { html = (R[d.type] || R.new)(); }
  catch { html = ''; }
  if (!html) { closeDrawer(); return; }
  host.innerHTML = `<div class="scrim" data-close></div>${html}`;
  if (!first) { host.querySelector('.drawer').style.animation = 'none'; host.querySelector('.scrim').style.animation = 'none'; }
  restoreInputs(host, kept);
  markBusy(host);
  const chat = host.querySelector('#chatBody'); if (chat && (first || S.drawer.stick)) chat.scrollTop = chat.scrollHeight;
  if (first) (host.querySelector(d.focus || '[data-autofocus]') || host.querySelector('.drawer [data-close]'))?.focus();
}
// A drawer opened from a day goes back to that day; any other closes.
function backOrClose() { if (S.drawer?.back) openDrawer(S.drawer.back); else closeDrawer(); }
function dealDrawer(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return '';
  const s = stageOf(c.stage), g = G[clients().indexOf(c) % G.length];
  const tgUser = tgOf(c), why = NEG.includes(c.stage) ? lostWhy(c) : null;
  const notes = [...(c.notes || [])].sort((a, b) => (toTs(b.at) || 0) - (toTs(a.at) || 0));
  return `<aside class="drawer g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I(SRC_IC(c.source), 12)}${esc(s.name)}</span></span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(c.name)}</h2>
      <p>${[c.company, c.contact].filter(Boolean).map(txt).join(' · ') || 'Контакт не указан'}</p>
      <div class="acts"><button class="btn" type="button" data-deal-edit="${esc(c.id)}">${I('settings', 15)}Изменить</button>${tgUser ? `<a class="btn" href="https://t.me/${encodeURIComponent(tgUser)}" target="_blank" rel="noopener">${I('send', 15)}Написать</a>` : ''}<span class="btn" style="cursor:default">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'без суммы'}</span></div>
    </div>
    <div class="dr-body">
      <section class="dr-s"><h3>Этап</h3><div class="stgs" role="group" aria-label="Перенести на этап">${stages().map((x) => `<button type="button" data-stage-set="${esc(x.id)}" data-id="${esc(c.id)}" aria-pressed="${x.id === c.stage}">${esc(x.name)}</button>`).join('')}</div></section>
      ${why !== null ? `<section class="dr-s"><h3>Почему не сложилось</h3><div class="why-cur"><b>${esc(why || 'Причина не указана')}</b><button class="pill-sm" type="button" data-why-open="${esc(c.id)}">${why ? 'Изменить' : 'Указать причину'}</button></div></section>` : ''}
      <section class="dr-s"><h3>Детали</h3><div class="kv">
        <span class="k">${I('users', 14)}Контакт</span><span>${txt(c.contact) || 'не указано'}</span>
        <span class="k">${I('briefcase', 14)}Компания</span><span>${txt(c.company) || 'не указано'}</span>
        <span class="k">${I('wallet', 14)}Сумма</span><span>${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</span>
        <span class="k">${I(SRC_IC(c.source), 14)}Источник</span><span>${txt(c.source) || 'не указано'}</span>
        <span class="k">${I('calendar', 14)}Следующий шаг</span><span>${txt(c.next_step) || 'не указано'}${c.next_at ? `, ${dayWord(c.next_at)}` : ''}${CLOSED.includes(c.stage) ? '' : ` <button class="lnk" type="button" data-step="${esc(c.id)}">${c.next_at ? 'перенести' : 'назначить'}</button>`}</span>
        ${c.post_id ? `<span class="k">${I('link', 14)}С поста</span><span>${c.post ? postRef(c.post, esc(postLabel(c.post))) : `пост №${esc(c.post_id)}, удалён`}</span>` : ''}
        <span class="k">${I('clock', 14)}Создана</span><span>${when(c.created_at) || 'не указано'}</span>
      </div></section>
      <section class="dr-s"><h3>Заметки · ${notes.length}</h3>
        <form class="form" data-form="note" data-id="${esc(c.id)}" style="margin-bottom:14px"><label class="vh" for="noteNew">Новая заметка</label><textarea class="inp" id="noteNew" name="text" data-keep="note-${esc(c.id)}" placeholder="Что было на созвоне, о чём договорились" required maxlength="2000"></textarea><div><button class="btn pri sm" type="submit">${I('plus', 14)}Сохранить заметку</button></div></form>
        ${notes.length ? `<ul class="tl">${notes.map((n) => `<li><small>${when(n.at)}</small>${txtLines(n.text)}</li>`).join('')}</ul>` : '<p class="muted" style="font-size:12px">Заметок пока нет.</p>'}
      </section>
    </div>
  </aside>`;
}
/* ================= Edit: one form drawer for every thing Kai changes ================= */
// spec: { title, sub, chip, ic, g, fields:[{ k, label, type, value, options:[[v, label]], req, hint, ph }], save(vals),
//         ok, reload:[keys], del:{ label, ask, ok, run } }. Save and delete go through act(): toast, refetch.
let EDIT = null;
function openEdit(spec) { EDIT = spec; openDrawer({ type:'edit', focus:'[data-autofocus]' }); }
function editDrawer() {
  const e = EDIT; if (!e) return '';
  const field = (x, i) => {
    const id = `ed-${x.k}`, v = x.value ?? '', af = i === 0 ? 'data-autofocus' : '';
    const ctl = x.type === 'textarea' ? `<textarea class="inp" id="${id}" name="${x.k}" rows="${x.rows || 4}" ${x.req ? 'required' : ''} placeholder="${esc(x.ph || '')}" ${af}>${esc(v)}</textarea>`
      : x.type === 'select' ? `<select class="inp" id="${id}" name="${x.k}" ${af}>${x.options.map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`
      : `<input class="inp" id="${id}" name="${x.k}" type="${x.type || 'text'}" value="${esc(v)}" ${x.req ? 'required' : ''} ${x.type === 'number' ? 'step="any" inputmode="decimal"' : ''} placeholder="${esc(x.ph || '')}" autocomplete="off" ${af}>`;
    return `<label class="fld" for="${id}">${esc(x.label)}${x.req ? ' *' : ''}${ctl}${x.hint ? `<small class="muted fld-h">${esc(x.hint)}</small>` : ''}</label>`;
  };
  return `<aside class="drawer g-${e.g || 'indigo'}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I(e.ic || 'settings', 12)}${esc(e.chip || 'Изменить')}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${esc(e.title)}</h2>${e.sub ? `<p>${esc(e.sub)}</p>` : ''}</div>
    <div class="dr-body"><form class="form" data-form="edit" novalidate style="padding-top:14px">${e.fields.map(field).join('')}
      <p class="ed-err" id="edErr" role="alert"></p>
      <div class="dr-foot"><button class="btn pri" type="submit">${I('check', 15)}${esc(e.saveLabel || 'Сохранить')}</button><button class="btn" type="button" data-close>Отмена</button>${e.del ? `<button class="btn danger ed-del" type="button" data-edit-del>${I('x', 15)}${esc(e.del.label || 'Удалить')}</button>` : ''}</div>
    </form></div>
  </aside>`;
}
const DEPT_OPTS = Object.entries(DEPT_NAMES);
const KIND_OPTS = [['agent', 'Агент: работает в команде'], ['project', 'Проект: своя папка и история']];
// Everyone who can do a scheduled task, the hidden «Мейнфрейм» (Некит's background tasks) included: a task of
// a project missing here would silently move to the first option on save.
const projOpts = () => (D.projects || []).filter((p) => !isArchived(p)).map((p) => [String(p.id), isHidden(p) ? `${empName(p)} · фоновые задачи` : `${empName(p)}${isProject(p) ? ' · проект' : ''}`]);
// Agents and projects: name, role, what it answers for, department, kind; the description is what the AI reads.
function openMemberEdit(p, kind = 'agent') {
  const isNew = !p, e = p ? teamEntry(p) || {} : {}, proj = p && isProject(p), k = p ? kindOf(p) : kind;
  const pr = proj ? projectOf(p) : null;
  const fields = k === 'project'
    ? [{ k:'nick', label:'Название', value: pr?.title || '', req:true }, { k:'job', label:'О чём проект', value: pr?.about || '', ph:'Одна строка: что это за работа' },
      { k:'cwd', label:'Папка проекта', value: p?.cwd || '', req:true, ph:'/Users/kulmashev/…', hint:'Полный путь. На Mac или на сервере, там ИИ и работает' }]
    : isNekit(p || {})
      ? [{ k:'nick', label:'Имя', value: empName(p), req:true }, { k:'role', label:'Должность', value: teamMeta(p).role || 'Главный помощник' }, { k:'job', label:'За что отвечает', value: teamMeta(p).job || NEKIT_JOB.split(': ')[1] }]
      : [{ k:'nick', label:'Имя', value: e.nick || p?.name || '', req:true, ph:'Например: Лиза' },
        { k:'role', label:'Должность', value: e.role || '', ph:'Например: СММщик' }, { k:'job', label:'За что отвечает', value: e.job || '', ph:'Например: посты в Threads и LinkedIn' },
        { k:'place', label:'Отдел', type:'select', value: e.place || 'other', options: DEPT_OPTS }];
  fields.push({ k:'description', label: k === 'project' ? 'Что ИИ знает о проекте' : 'Что ИИ знает о своей работе', type:'textarea', value: p?.description || '', hint:'По этому тексту мейнфрейм решает, кому отдать задачу' });
  if (!isNew && !isNekit(p)) fields.push({ k:'kind', label:'Это', type:'select', value: k, options: KIND_OPTS });
  if (isNew && k === 'agent') fields.push({ k:'cwd', label:'Папка', value:'/Users/kulmashev/Assistant', hint:'Где сотрудник работает. Обычно общая папка' });
  openEdit({
    title: isNew ? (k === 'project' ? 'Новый проект' : 'Новый сотрудник') : `Изменить: ${empName(p)}`, chip: k === 'project' ? 'Проект' : 'Агент', ic: k === 'project' ? 'briefcase' : 'ai', g: k === 'project' ? 'teal' : 'indigo',
    fields, reload:['projects', 'team'], ok: isNew ? (k === 'project' ? 'Проект создан' : 'Агент добавлен') : 'Сохранено',
    async save(v) {
      let id = p?.id;
      if (isNew) id = (await api('/api/projects', { method:'POST', body:{ name: v.nick, cwd: v.cwd, description: v.description } })).id;
      else {
        const patch = {};
        if (v.description !== (p.description || '')) patch.description = v.description;
        if (v.cwd !== undefined && v.cwd !== p.cwd) patch.cwd = v.cwd;
        if (Object.keys(patch).length) await api(`/api/projects/${id}`, { method:'PATCH', body: patch });
      }
      const body = { nick: v.nick, role: v.role ?? '', job: v.job ?? '' };
      if (!isNekit(p || {})) Object.assign(body, { place: v.place || (k === 'project' ? '' : 'other'), kind: v.kind || k });
      await api(`/api/team/${id}`, { method:'POST', body });
    },
    del: isNew || isNekit(p) ? null : { label:'В архив', ask:`Убрать «${empName(p)}» в архив? История и чат сохранятся, вернуть можно из архива внизу списка.`, ok:'Убрано в архив', run: () => api(`/api/team/${p.id}`, { method:'POST', body:{ archived:true } }) },
  });
}
// CRM stages: name, kind, place on the board; the stages the automation writes can only be renamed.
const STAGE_KINDS = [['open', 'В работе'], ['won', 'Оплачено'], ['lost', 'Не сложилось']];
function openStageEdit(id) {
  const st = stages(), s = id ? st.find((x) => x.id === id) : null;
  if (id && !s) return;
  const i = s ? st.indexOf(s) : st.filter((x) => x.kind === 'open').length;
  const prev = s ? st[i - 1] : st.filter((x) => x.kind === 'open').pop();
  const deals = s ? clients().filter((c) => c.stage === s.id).length : 0;
  const fields = [{ k:'name', label:'Название', value: s?.name || '', req:true, ph:'Например: Встреча проведена' }];
  if (!s?.system) fields.push({ k:'kind', label:'Тип', type:'select', value: s?.kind || 'open', options: STAGE_KINDS, hint:'«Не сложилось» собирается в одну колонку справа' });
  fields.push({ k:'after', label:'Место', type:'select', value: prev?.id || '', options: [['', 'В самом начале'], ...st.filter((x) => x.id !== s?.id).map((x) => [x.id, `После «${x.name}»`])] });
  openEdit({
    title: s ? `Этап «${s.name}»` : 'Новый этап', sub: s ? `${deals} ${plural(deals, 'сделка', 'сделки', 'сделок')}${s.system ? ' · этим этапом пользуется автоматика: переименовать можно, удалить нельзя' : ''}` : 'Колонка на доске воронки',
    chip:'Этап', ic:'layers', g:'indigo', fields, reload:['crm'], ok: s ? 'Этап сохранён' : 'Этап добавлен',
    async save(v) {
      if (!s) return api('/api/crm/stages', { method:'POST', body:{ name: v.name, kind: v.kind || 'open', after: v.after || '' } });
      const body = { name: v.name };
      if (v.kind && v.kind !== s.kind) body.kind = v.kind;
      if ((v.after || '') !== (prev?.id || '')) body.after = v.after || '';
      return api(`/api/crm/stages/${encodeURIComponent(s.id)}`, { method:'PATCH', body });
    },
    del: s && !s.system ? { label:'Удалить этап', ask: deals ? `Удалить этап «${s.name}»? ${deals} ${plural(deals, 'сделка перейдёт', 'сделки перейдут', 'сделок перейдут')} в «${stageOf('new').name}».` : `Удалить этап «${s.name}»?`, ok:'Этап удалён', run: () => api(`/api/crm/stages/${encodeURIComponent(s.id)}?to=new`, { method:'DELETE' }) } : null,
  });
}
// Every stage in one list: the closed ones are not columns of their own on the board.
function stagesDrawer() {
  const st = stages(), kindName = Object.fromEntries(STAGE_KINDS);
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('layers', 12)}Воронка</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">Этапы воронки</h2><p>Нажми на этап, чтобы переименовать, сдвинуть или удалить</p>
      <div class="acts"><button class="btn pri" type="button" data-stage-add>${I('plus', 15)}Новый этап</button></div></div>
    <div class="dr-body"><section class="dr-s">${STAGE_KINDS.map(([k, name]) => { const l = st.filter((x) => x.kind === k); return l.length ? `<h3>${name}</h3><div class="mlist">${l.map((x) => { const n = clients().filter((c) => c.stage === x.id).length; return `<button class="lrow ci" type="button" data-stage-edit="${esc(x.id)}" style="border-radius:12px"><span class="st-dot" style="--c:${x.c}"></span><span class="grow"><b>${esc(x.name)}</b><small>${n} ${plural(n, 'сделка', 'сделки', 'сделок')}${x.system ? ' · нужен автоматике' : ''}</small></span>${I('chevR', 15)}</button>`; }).join('')}</div>` : ''; }).join('')}</section></div>
  </aside>`;
}
// Published posts, newest first (and the deal's own post, whatever its state), for «С какого поста».
function postOpts(cur) {
  const list = (D.crmPosts?.posts || []).slice(0, 80), own = clients().find((c) => Number(c.post_id) === Number(cur))?.post;
  if (own && !list.some((p) => p.id === own.id)) list.push(own);
  return [['', 'Не с поста или не знаю'], ...list.map((p) => [String(p.id), postLabel(p)]), ...(cur && !own && !list.some((p) => Number(p.id) === Number(cur)) ? [[String(cur), `Пост №${cur}`]] : [])];
}
function openDealEdit(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return;
  const d = c.next_at ? isoDay(toTs(c.next_at)) : '';
  openEdit({
    title: `Сделка: ${clean(c.name)}`, chip:'Сделка', ic:'deals', g:'indigo', reload:['crm'], ok:'Сделка сохранена',
    fields: [{ k:'name', label:'Имя или название', value: c.name, req:true }, { k:'company', label:'Компания', value: c.company || '' }, { k:'contact', label:'Контакт', value: c.contact || '', ph:'@telegram или телефон' },
      { k:'amount', label:'Сумма', type:'number', value: c.amount ?? '' }, { k:'currency', label:'Валюта', type:'select', value: c.currency || 'RUB', options: ['RUB', 'USD', 'EUR', 'KZT', 'VND', 'USDT'].map((x) => [x, x]) },
      { k:'source', label:'Источник', value: c.source || '' }, { k:'next_step', label:'Следующий шаг', value: c.next_step || '' }, { k:'next_at', label:'Когда', type:'date', value: d },
      { k:'post_id', label:'С какого поста', type:'select', value: c.post_id ? String(c.post_id) : '', options: postOpts(c.post_id), hint:'Ставится сам, если человек пришёл по ссылке из поста' }],
    save: (v) => api(`/api/crm/${c.id}`, { method:'POST', body:{ ...v, amount: v.amount === '' ? null : v.amount, next_at: v.next_at || null, post_id: v.post_id || null } }),
    del: { label:'Удалить сделку', ask:`Удалить сделку «${clean(c.name)}» вместе с заметками? Это не отменить.`, ok:'Сделка удалена', run: () => api(`/api/crm/${c.id}`, { method:'DELETE' }) },
  });
}
// Reasons Kai picks from (audit 4.12.2026); a reason with its own closed stage moves the deal there.
function whyOpts() {
  const ids = stages().map((s) => s.id), base = [['expensive', 'Дорого'], ['lost', 'Не сейчас'], ['lost', 'Пропал, не отвечает'], ['unfit', 'Не наш клиент'], ['wrongnum', 'Неправильный номер'], ['dup', 'Дубль']];
  const known = new Set(base.map(([k]) => k));
  return [...base.filter(([k]) => k === 'lost' || ids.includes(k)), ...base.filter(([k]) => k === 'unfit' && !ids.includes(k)).map(([, t]) => ['lost', t]), ...stages().filter((s) => NEG.includes(s.id) && !known.has(s.id)).map((s) => [s.id, s.name])];
}
function whyDrawer(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return '';
  const cur = NEG.includes(c.stage) ? lostWhy(c) : '';
  return `<aside class="drawer g-crimson" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('x', 12)}Не сложилось</span></span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">Почему не сложилось: ${txt(clean(c.name))}?</h2><p>Причина попадёт в «Откуда платят». Так видно, что менять: цену, рекламу или скорость ответа</p></div>
    <div class="dr-body"><section class="dr-s"><div class="why-g" role="group" aria-label="Причина">${whyOpts().map(([st, t]) => `<button class="why" type="button" data-why="${esc(st)}" data-why-t="${esc(t)}" data-id="${esc(c.id)}" aria-pressed="${cur.toLowerCase() === t.toLowerCase()}">${esc(t)}</button>`).join('')}</div></section>
      <section class="dr-s"><h3>Своя причина</h3><form class="form" data-form="why" data-id="${esc(c.id)}"><label class="vh" for="whyTxt">Своя причина</label><input class="inp" id="whyTxt" name="text" maxlength="200" placeholder="Например: выбрал другого" required><div><button class="btn pri sm" type="submit">${I('check', 14)}Сохранить</button></div></form></section></div>
  </aside>`;
}
async function setWhy(id, stage, t) {
  const sel = `[data-why][data-id="${CSS.escape(String(id))}"]`;
  return once(sel, async () => {
    const ok = await act(() => api(`/api/crm/${id}`, { method:'POST', body:{ stage, ...(stage === 'lost' ? { note:`Причина отказа: ${t}` } : {}) } }), `Не сложилось: ${t.toLowerCase()}`, ['crm']);
    if (ok && S.drawer?.type === 'why') backOrClose();
  });
}
// Only the next step and its day: the quick form from «Кому написать сегодня» and the deal card.
function openStepEdit(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return;
  const at = toTs(c.next_at), d = at && at >= dayStart() ? isoDay(at) : isoDay(Date.now() + DAY);
  openEdit({
    title: `Следующий шаг: ${clean(c.name)}`, sub: c.next_at ? `Сейчас: ${clean(c.next_step) || 'шаг'}, ${dayWord(c.next_at)}` : 'Что сделать и когда. В этот день сделка появится в «Кому написать сегодня»',
    chip:'Сделка', ic:'calendar', g:'indigo', reload:['crm'], ok:'Шаг сохранён',
    fields: [{ k:'next_step', label:'Что сделать', value: c.next_step || '', req:true, ph:'Например: написать в Telegram, отправить ссылку на оплату' }, { k:'next_at', label:'Когда', type:'date', value: d, req:true }],
    save: (v) => api(`/api/crm/${c.id}`, { method:'POST', body:{ next_step: v.next_step, next_at: v.next_at || null } }),
  });
}
function openTodoEdit(id) {
  const t = (D.todos?.items || []).find((x) => String(x.id) === String(id)); if (!t) return;
  openEdit({
    title:'Задача', chip:'Задача', ic:'tasks', g:'teal', reload:['todos', 'home'], ok:'Задача сохранена',
    fields: [{ k:'title', label:'Что сделать', value: t.title, req:true }, { k:'due', label:'Срок', type:'date', value: t.due ? String(t.due).slice(0, 10) : '' },
      { k:'status', label:'Список', type:'select', value: t.status, options: TGROUPS.filter((g) => g.id !== 'overdue').map((g) => [g.id, g.name]) },
      { k:'who', label:'Кто делает', type:'select', value: t.who || 'owner', options: [['owner', 'Ты'], ['assistant', 'Помощник']] }, { k:'notes', label:'Заметки', type:'textarea', value: t.notes || '' }],
    save: (v) => api(`/api/todos/${t.id}`, { method:'POST', body:{ ...v, due: v.due || null } }),
    del: { label:'Удалить задачу', ask:`Удалить задачу «${clean(t.title)}»?`, ok:'Задача удалена', run: () => api(`/api/todos/${t.id}`, { method:'DELETE' }) },
  });
}
function openSchedEdit(id) {
  const t = id ? (D.tasks || []).find((x) => String(x.id) === String(id)) : null;
  if (id && !t) return;
  openEdit({
    title: t ? 'Задача по расписанию' : 'Новая задача по расписанию', sub: t ? clean(t.name) : 'ИИ будет делать её сам в указанное время', chip:'Расписание', ic:'clock', g:'purple', reload:['tasks'], ok: t ? 'Расписание сохранено' : 'Задача поставлена',
    fields: [{ k:'name', label:'Название', value: t?.name || '', req:true }, { k:'project_id', label:'Кто делает', type:'select', value: String(t?.project_id || nekit()?.id || ''), options: projOpts() },
      { k:'cron', label:'Когда', value: t?.cron || '0 9 * * *', req:true, hint:'«0 9 * * *» каждый день в 9:00 · «0 10 * * 1» по понедельникам в 10:00 · «30 18 * * 1-5» в будни в 18:30' },
      { k:'prompt', label:'Что сделать', type:'textarea', rows:6, value: t?.prompt || '', req:true, ph:'Задание целиком, как ты написал бы его в чат' },
      { k:'enabled', label:'Состояние', type:'select', value: t ? (t.enabled ? '1' : '0') : '1', options: [['1', 'Включена'], ['0', 'Выключена']] }],
    async save(v) {
      await api('/api/tasks/validate', { method:'POST', body:{ cron: v.cron } });
      const body = { name: v.name, cron: v.cron, prompt: v.prompt, project_id: Number(v.project_id) || null, enabled: v.enabled === '1' ? 1 : 0 };
      return t ? api(`/api/tasks/${t.id}`, { method:'PATCH', body }) : api('/api/tasks', { method:'POST', body });
    },
    del: t ? { label:'Удалить задачу', ask:`Удалить задачу по расписанию «${clean(t.name)}»?`, ok:'Задача удалена', run: () => api(`/api/tasks/${t.id}`, { method:'DELETE' }) } : null,
  });
}
function openPostEdit(id) {
  const p = (D.content?.posts || []).find((x) => String(x.id) === String(id)); if (!p) return;
  openEdit({
    title:'Текст поста', sub: `${netName(p.network)}${p.topic ? ` · ${clean(p.topic)}` : ''}`, chip:'Пост', ic: netIc(p.network), g:'magenta', reload:['content'], ok:'Пост сохранён',
    fields: [{ k:'text', label:'Текст', type:'textarea', rows:12, value: p.text || '', req:true }],
    save: (v) => api(`/api/content/posts/${p.id}`, { method:'PATCH', body:{ text: v.text } }),
    del: { label:'Удалить пост', ask:'Удалить этот пост? Он ещё не вышел.', ok:'Пост удалён', run: () => api(`/api/content/posts/${p.id}`, { method:'DELETE' }) },
  });
}

function newDealDrawer(pre = {}) {
  const st = stages();
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('deals', 12)}Сделки</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div><h2 id="dr-t">Новая сделка</h2><p>Обязательно только имя. Остальное можно дописать потом.</p></div>
    <div class="dr-body"><form class="form" data-form="deal" style="padding-top:14px">
      <label class="fld">Имя или название*<input class="inp" name="name" required maxlength="200" data-keep="nd-name" data-autofocus autocomplete="off" value="${esc(pre.name || '')}"></label>
      <div class="two"><label class="fld">Компания<input class="inp" name="company" maxlength="200" data-keep="nd-company"></label><label class="fld">Контакт<input class="inp" name="contact" maxlength="200" placeholder="@telegram или телефон" data-keep="nd-contact" value="${esc(pre.contact || '')}"></label></div>
      <div class="two"><label class="fld">Этап<select class="inp" name="stage">${st.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><label class="fld">Источник<input class="inp" name="source" list="srcs" maxlength="100" data-keep="nd-source" value="${esc(pre.source || '')}"><datalist id="srcs"><option>Telegram</option><option>Instagram</option><option>Сайт</option><option>Реклама</option><option>Рекомендация</option></datalist></label></div>
      <div class="two"><label class="fld">Сумма<input class="inp" name="amount" type="number" min="0" step="any" inputmode="decimal" data-keep="nd-amount"></label><label class="fld">Валюта<select class="inp" name="currency">${['RUB', 'USD', 'EUR', 'VND', 'USDT'].map((c) => `<option>${c}</option>`).join('')}</select></label></div>
      <label class="fld">Следующий шаг<input class="inp" name="next_step" maxlength="300" placeholder="Например: созвон, отправить КП" data-keep="nd-next"></label>
      <label class="fld">Когда<input class="inp" name="next_at" type="date" data-keep="nd-at"></label>
      <div class="dr-foot"><button class="btn pri" type="submit">${I('plus', 15)}Добавить сделку</button><button class="btn" type="button" data-close>Отмена</button></div>
    </form></div>
  </aside>`;
}
// Pictures of an answer come through the API (with its headers), shown as local blob URLs.
async function loadAskPhotos(a) {
  if (!a?.photos || S.photos[a.id]) return;
  S.photos[a.id] = { busy:true };
  try {
    const urls = [];
    for (let i = 0; i < a.photos; i++) {
      const r = await fetch(`/api/runs/${a.id}/photo/${i}`, { headers: headers(), credentials:'same-origin' });
      if (!r.ok) throw new Error(String(r.status));
      urls.push(URL.createObjectURL(await r.blob()));
    }
    S.photos[a.id] = { urls };
  } catch { S.photos[a.id] = { err:true }; }
  if (S.drawer?.type === 'ask') renderDrawer();
  if (S.route === 'home') render({ calm:true });
}
// «Ждёт твоего решения» in full: what the employee did, its pictures, the answers and a free reply.
function askDrawer(id) {
  const a = asked().find((x) => String(x.id) === String(id)); if (!a) return '';
  const p = projById(a.project_id), g = p ? empG(p, projIndex(p)) : 'amber', ph = S.photos[a.id];
  const pics = !a.photos ? '' : ph?.urls ? ph.urls.map((u, i) => `<a class="ask-img" href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Картинка ${i + 1} к вопросу"></a>`).join('')
    : ph?.err ? '<p class="muted" style="font-size:12px">Картинка не загрузилась</p>' : '<div class="sk" style="height:240px;border-radius:14px"></div>';
  return `<aside class="drawer g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="chip">${I('help', 12)}Ждёт твоего решения</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(a.title) || 'Вопрос'}</h2>
      <p>${p ? esc(empName(p)) : txt(a.project)} · ${when(a.at)}</p>
    </div>
    <div class="dr-body">
      ${pics ? `<section class="dr-s"><div class="ask-imgs">${pics}</div></section>` : ''}
      <section class="dr-s"><h3>Подробно</h3><div class="ask-text">${linkify(a.text || a.question || a.title)}</div></section>
      <section class="dr-s"><h3>Твой ответ</h3><div class="h-acts wrap">${(a.choices || []).map((c, i) => `<button class="btn ${i === 0 ? 'pri' : ''}" type="button" data-choice="${i}" data-ask="${esc(a.id)}">${txt(c)}</button>`).join('')}</div>
        ${p ? `<button class="linkbtn" type="button" data-proj="${esc(p.id)}" style="margin-top:12px">${I('history', 13)} Вся переписка: ${esc(empName(p))}</button>` : ''}</section>
    </div>
    <form class="dr-send" data-form="ask" data-id="${esc(a.id)}"><label class="vh" for="askmsg">Свой ответ</label><textarea class="inp" enterkeyhint="send" id="askmsg" name="prompt" data-keep="ask-${esc(a.id)}" required maxlength="8000" rows="2" placeholder="Или напиши своими словами, что поправить"></textarea><button class="btn pri" type="submit" aria-label="Отправить ответ">${I('send', 16)}</button></form>
  </aside>`;
}
function projDrawer(id) {
  const p = (D.projects || []).find((x) => x.id === Number(id)); if (!p) return '';
  const g = empG(p, projIndex(p)), [k, lab] = empStatus(p);
  const run = running().find((r) => idsOf(p).includes(r.project_id) && r.status === 'running');
  const tl = S.tl[p.id], past = S.past[p.id];
  const pastHtml = !past ? `<button class="btn sm ms-past" type="button" data-past="${esc(p.id)}">${I('history', 14)}Показать раньше</button>`
    : past.busy ? skRows(2, 50) : past.err ? `<p class="muted" style="font-size:12px">Раньше: ${esc(past.err)}</p>`
      : (past.items || []).length ? `<div class="sep-l">Раньше в этой сессии</div>${past.items.map((m) => bubble(m.role === 'user' ? 'me' : 'ai', m.text)).join('')}<div class="sep-l">Дальше из мейнфрейма</div>` : '<p class="muted" style="font-size:12px;margin-bottom:8px">Раньше ничего нет</p>';
  const hist = tl ? (tl.length ? pastHtml + tl.map(runHtml).join('') : emptyBox('history', 'Переписка пустая', 'Напиши задачу ниже, и здесь появится работа'))
    : S.tlErr[p.id] ? errBox(['tl'], S.tlErr[p.id]).replace('data-retry="tl"', `data-tl="${esc(p.id)}"`) : skRows(4, 60);
  const sub = run ? `<span class="ms-live">${esc(runWhat(run) || 'работает')}<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span></span>` : k === 'wait' ? '<span class="ms-wait">ждёт твоего ответа</span>' : esc(roleOf(p));
  return `<aside class="drawer ms ms-chat g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="ms-top">
      ${S.drawer?.back ? `<button class="ibtn sm" type="button" data-back aria-label="Назад к чатам">${I('arrowL', 17)}</button>` : ''}
      ${empAva(p, g, 38)}
      <div class="ms-who"><h2 id="dr-t">${esc(empName(p))}</h2><small>${sub}</small></div>
      ${run ? `<button class="ibtn sm" type="button" data-stop="${esc(run.id)}" aria-label="Остановить работу" title="Остановить">${I('stop', 15)}</button>` : ''}
      <button class="ibtn sm" type="button" data-member-edit="${esc(p.id)}" aria-label="Изменить: ${esc(empName(p))}">${I('settings', 15)}</button>
      <button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button>
    </div>
    <div class="dr-body chat" id="chatBody">${hist}</div>
    <form class="dr-send" data-form="msg" data-id="${esc(p.id)}"><label class="vh" for="pmsg">Сообщение для ${esc(empName(p))}</label><textarea class="inp" enterkeyhint="send" id="pmsg" name="prompt" data-keep="pm-${esc(p.id)}" required maxlength="8000" rows="1" placeholder="Сообщение"></textarea><button class="btn pri" type="submit" aria-label="Отправить">${I('send', 18)}</button></form>
  </aside>`;
}
// The chats: everyone Kai can write to, like a messenger. Некит on top, then who works or waits, then the rest
// by their last work; projects below. A search box filters by name, role or the last message.
const shortTime = (ts) => { const t = toTs(ts); if (!t) return ''; return isoDay(t) === isoDay(Date.now()) ? hm(t) : dShort(t); };
function messDrawer() {
  const q = String(S.ui.messQ || '').trim().toLowerCase();
  const all = (D.projects || []).filter((p) => !isHidden(p) && !isArchived(p));
  const rank = (p) => (isNekit(p) ? 0 : empStatus(p)[0] === 'ok' ? 1 : empStatus(p)[0] === 'wait' ? 2 : 3);
  const sorted = all.sort((a, b) => rank(a) - rank(b) || lastAt(b) - lastAt(a));
  const last = (p) => (p.last ? firstLine(p.last.result) || runTitle(p.last.prompt) : '');
  const match = (p) => !q || [empName(p), roleOf(p), last(p)].some((x) => String(x || '').toLowerCase().includes(q));
  const row = (p) => {
    const g = empG(p, projIndex(p)), [k] = empStatus(p), run = running().find((r) => idsOf(p).includes(r.project_id) && r.status === 'running');
    const line = run ? `<span class="ms-live">${esc(runWhat(run) || 'работает')}</span>` : k === 'wait' ? '<span class="ms-wait">ждёт твоего ответа</span>' : esc(scrub(last(p)) || roleOf(p));
    return `<button class="ms-row ${k === 'wait' ? 'unread' : ''}" type="button" data-proj="${esc(p.id)}">${empAva(p, g, 46)}<span class="ms-rt"><span class="ms-r1"><b>${esc(empName(p))}</b><small>${shortTime(lastAt(p))}</small></span><span class="ms-r2"><span class="clamp1">${line}</span>${k === 'wait' ? '<i class="ms-dot" aria-label="ждёт ответа"></i>' : ''}</span></span></button>`;
  };
  const agents = sorted.filter((p) => !isProject(p) && match(p)), projs = sorted.filter((p) => isProject(p) && match(p));
  const list = !D.projects ? skRows(6, 60) : agents.length + projs.length
    ? `${agents.map(row).join('')}${projs.length ? `<div class="ms-sec">Проекты</div>${projs.map(row).join('')}` : ''}`
    : `<p class="muted" style="padding:16px 4px">Никого не нашёл по «${esc(q)}»</p>`;
  return `<aside class="drawer ms ms-list" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="ms-top"><div class="ms-who"><h2 id="dr-t">Чаты</h2><small>${all.length} ${plural(all.length, 'чат', 'чата', 'чатов')} с командой</small></div><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
    <div class="ms-search"><label class="vh" for="msQ">Поиск по чатам</label><input class="inp" id="msQ" type="search" data-mess-q data-keep="mess-q" placeholder="Поиск" value="${esc(S.ui.messQ || '')}" autocomplete="off"></div>
    <div class="dr-body ms-body">${list}</div>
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
  if (S.route === 'marketing/video' && videoProj()?.id === id) render({ calm:true });
}
function openProject(id, focus) { id = Number(id); S.ui.messQ = ''; openDrawer({ type:'proj', id, focus, back:{ type:'mess' } }); loadTimeline(id); }
function openChats() { S.ui.messQ = ''; openDrawer({ type:'mess', focus:'.ms-row' }); if (!D.projects) load(['projects', 'home', 'team', 'state']).then(() => { if (S.drawer?.type === 'mess') renderDrawer(); }); }

/* ================= Render ================= */
// The four places, in order, plus the pages from the avatar menu («Ещё» on the phone).
const PLACES = {
  home:{ t:'Главная', ic:'home' },
  inbox:{ t:'Входящие', ic:'inbox' },
  // A place's tab opens its «go» page: Маркетинг opens on Завод, where the work is (audit 4.12.2026).
  marketing:{ t:'Маркетинг', ic:'megaphone', go:'marketing/factory', subs:[['marketing/factory', 'Завод'], ['marketing/smm', 'Посты'], ['marketing/video', 'Видео'], ['marketing/studio', 'Студия'], ['marketing/plan', 'План'], ['marketing', 'Цифры']] },
  crm:{ t:'Продажи', ic:'deals' },
  // Личные дела are not sales: Задачи and Календарь got their own place out of CRM.
  tasks:{ t:'Дела', ic:'tasks', subs:[['tasks', 'Задачи'], ['tasks/calendar', 'Календарь']] },
  finance:{ t:'Деньги', ic:'finance', subs:[['finance', 'Доходы и расходы'], ['finance/trading', 'Трейдинг']] },
  team:{ t:'Команда', ic:'ai', subs:[['team', 'Сотрудники'], ['team/projects', 'Проекты']] },
  memory:{ t:'Память', ic:'brain' },
  system:{ t:'Система', ic:'settings' },
  app:{ t:'Приложение и уведомления', ic:'download' },
};
// Kai's order (4.12.2026): Главная, Входящие, Дела, Маркетинг, Продажи, Команда, Деньги.
const MAIN = ['home', 'inbox', 'tasks', 'marketing', 'crm', 'team', 'finance'];
// The phone bar keeps five buttons (four places and «Ещё»); the rest of the places open from «Ещё».
const MAIN_PHONE = ['home', 'inbox', 'marketing', 'crm'];
const MENU = [['memory', 'Память', 'brain'], ['system', 'Система', 'settings'], ['app', 'Приложение и уведомления', 'download']];
const MORE_PHONE = [['tasks', 'Дела', 'tasks'], ['team', 'Команда', 'ai'], ['finance', 'Деньги', 'finance'], ...MENU];
const goOf = (k) => PLACES[k]?.go || k;
// One renderer per place and sub-tab, with exactly the data it shows.
const ROUTES = {
  inbox:{ t:'Входящие', r:renderInbox, needs:['inboxAll', 'wa', 'zalo', 'web', 'igc'], after:() => markInboxSeen() },
  home:{ t:'Главная', r:renderHome, needs:['home', 'state', 'crm', 'todos', 'finance', 'worklog', 'projects', 'agenda', 'factory'] },
  marketing:{ t:'Цифры', r:renderMktOverview, needs:['social', 'growth', 'worklog', 'tasks', 'crm', 'crmPosts', 'content', ...TEAMK], after:() => drawFlow() },
  // Rivals' week is slow to collect (two Telegram reads per channel, cached 6 h): it loads after the page.
  'marketing/factory':{ t:'Завод', r:renderFactory, needs:['factory', 'content', 'vgen', 'thr', ...TEAMK], after:() => { if (S.data.rivals === undefined && !S.busy.rivals) load(['rivals']).then(() => { if (S.route === 'marketing/factory') render({ calm:true }); }); } },
  'marketing/smm':{ t:'Посты', r:renderSMM, needs:['content', 'factory', 'crm', ...TEAMK] },
  'marketing/video':{ t:'Видео', r:renderVideo, needs:['vgen', ...TEAMK], after:() => { const v = videoProj(); if (v) loadTimeline(v.id); } },
  'marketing/studio':{ t:'Студия', r:renderStudio, needs:['studio'], after:() => stPoll() },
  'marketing/plan':{ t:'План', r:renderPlan, needs:['content', 'tasks', ...TEAMK] },
  crm:{ t:'Воронка', r:renderDeals, needs:['crm', 'tasks', ...TEAMK] },
  tasks:{ t:'Задачи', r:renderTasks, needs:['todos', ...TEAMK] },
  'tasks/calendar':{ t:'Календарь', r:renderCalendar, needs:['agenda', 'crm', 'todos', 'content', ...TEAMK] },
  finance:{ t:'Доходы и расходы', r:renderFinance, needs:['finance', ...TEAMK] },
  'finance/trading':{ t:'Трейдинг', r:renderTrading, needs:['trading', ...TEAMK] },
  memory:{ t:'Память', r:renderMemory, needs:['memory'] },
  system:{ t:'Система', r:renderSystem, needs:['state', 'log'] },
  team:{ t:'Сотрудники', r:renderAI, needs:['projects', 'home', 'worklog', 'state', 'tasks'] },
  'team/projects':{ t:'Проекты', r:renderProjects, needs:['projects', 'home', 'worklog', 'state'] },
  app:{ t:'Приложение', r:renderApp, needs:[], after:() => pushStatus() },
};
// Old addresses from the first version keep working.
const REDIRECT = { deals:'crm', clients:'crm', 'crm/clients':'crm', 'crm/messages':'inbox', 'crm/tasks':'tasks', 'crm/calendar':'tasks/calendar', projects:'team/projects', todos:'tasks', calendar:'tasks/calendar', ai:'team', reports:'marketing', people:'inbox', messages:'inbox', growth:'marketing', more:'home' };
// A focused control, found again after a re-render by its data attributes.
const FOCUS_ATTR = /^(id|data-(deal|proj|nav|act|ask|choice|hero|stage-set|id|day|cf|dview|mtype|note|recall|retry|todo|ignore|publish|stop|past|tl|close|expand|form|task-for|post|plan|unplan|net|pst|idea-use|idea-drop|calitem|calday|calnav|calview|calmonth|layer|qadd|back|todo-done|menu|pref|push-rm|askopen|lead|lead-deal|post-raw|inb|inbch|inbst|inbpromo|suggest|wa|wa-link|wa-unlink))$/;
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
// Long how-it-works lines (audit 4.12.2026): shown on a page's first visit on this device, then hidden;
// the «?» where they were brings them back.
const hintSeen = new Set((LS.get('mf_hints') || '').split(',').filter(Boolean));
let hintFirst = null;
const hintsOn = () => S.ui.hintsBy?.[S.route] ?? hintFirst === S.route;
const hint = (t) => `<div class="sub hint"><button class="hint-q" type="button" data-hint aria-expanded="${hintsOn()}" aria-label="${hintsOn() ? 'Спрятать пояснение' : 'Как это работает'}">?</button><span class="hint-t">${t}</span></div>`;
function render({ calm = false } = {}) {
  if (!hintSeen.has(S.route)) { hintSeen.add(S.route); LS.set('mf_hints', [...hintSeen].join(',')); hintFirst = S.route; }
  const page = $('#page'), sc = $('#scroll'), top = sc.scrollTop;
  // A calm re-render keeps what the old DOM had; a section switch starts clean.
  const kept = calm ? keepInputs(page) : { inputs:{}, scroll:[], folds:[], focus:null };
  page.classList.toggle('calm', calm);
  page.classList.toggle('hints-off', !hintsOn());
  // A surprise in the data must not leave a blank page: the section shows its error state instead.
  try { page.innerHTML = ROUTES[S.route].r(); }
  catch { page.innerHTML = `${ph(PLACES[placeOf(S.route)].t, '')}${errBox(ROUTES[S.route].needs, 'Не получилось показать раздел')}`; }
  restoreInputs(page, kept);
  markBusy(page);
  if (calm) sc.scrollTop = top;
  topbar();
  if (document.querySelector('.fl-board')) requestAnimationFrame(drawFlow);
  if (document.querySelector('[data-river]')) requestAnimationFrame(drawRiver);
}
function topbar() {
  $('#nkFab')?.classList.toggle('has', asked().length > 0);
  const n = asked().length, f = notifNew(), bell = $('#bell');
  bell.classList.toggle('has', n + f > 0);
  const why = [n ? `${n} ${plural(n, 'вопрос ждёт', 'вопроса ждут', 'вопросов ждут')} тебя` : '', f ? `новых ${f}` : ''].filter(Boolean).join(', ');
  bell.setAttribute('aria-label', why ? `Уведомления: ${why}` : 'Уведомления');
  bell.title = bell.getAttribute('aria-label');
  if (D.state?.owner) $('#ownerName').textContent = D.state.owner;
  // The installed app's icon shows how many decisions wait.
  inboxBadge();
  if (D.home && navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
function routeOf(h) {
  h = String(h || '').replace(/^#/, '');
  try { h = decodeURIComponent(h); } catch { /* odd hash */ }
  return REDIRECT[h] || (ROUTES[h] ? h : 'home');
}
// Which nav buttons light up: the place pill and rail icon, the phone tab (or «Ещё»), the menu item.
function markNav() {
  const s = S.route, pl = placeOf(s);
  document.querySelectorAll('#tabs [data-nav], #tabbar [data-nav], #menu [data-nav], #inbBtn').forEach((b) => {
    if (placeOf(b.dataset.nav) === pl) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  // «⋯» lights up when the open page lives in its list.
  const cur = (b, on) => (b ? (on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')) : null);
  cur($('#tabbar [data-menu]'), !MAIN_PHONE.includes(pl));
  cur($('#tabs [data-menu]'), MENU.some(([k]) => k === pl));
}
function setRoute(h, focus) {
  const [base, qs] = String(h || '').split('?');
  const want = new URLSearchParams(qs || '');
  const s = routeOf(base);
  // An old or unknown address is rewritten in place, so Back does not bounce through it.
  if (location.hash.slice(1) !== s && (h || location.hash)) history.replaceState(null, '', `#${s}`);
  const changed = s !== S.route;
  S.route = s;
  closeDrawer(); closeMenu();
  render();
  const page = $('#page');
  if (changed) { page.classList.remove('in'); void page.offsetWidth; page.classList.add('in'); }
  markNav();
  $('#scroll').scrollTop = 0;
  const pl = PLACES[placeOf(s)];
  document.title = `${PLACES[placeOf(s)].subs && ROUTES[s].t !== pl.t ? `${ROUTES[s].t} · ` : ''}${pl.t} · Пульт Кая`;
  if (focus) page.focus({ preventScroll:true });
  load(ROUTES[s].needs).then(() => { if (S.route === s) { render({ calm:true }); ROUTES[s].after?.(); } });
  if ([...want.keys()].length) deepOpen(want).catch(() => {});
}
// What a notification is about opens on top of its section; if it is gone, the section stays and says so.
async function deepOpen(q) {
  const id = (k) => q.get(k);
  if (q.has('notif')) return openNotif();
  if (q.has('msg')) {
    await load(['inboxAll']);
    if (inbAll().some((x) => String(x.id) === id('msg'))) { openDrawer({ type:'msg', id:id('msg') }); return loadMsgHistory(id('msg')); }
    return toast('Этого сообщения уже нет во «Входящих»');
  }
  if (q.has('ask')) {
    await load(['home', 'projects']);
    const a = asked().find((x) => String(x.id) === id('ask'));
    if (a) { openDrawer({ type:'ask', id:a.id }); return loadAskPhotos(a); }
    if (!q.has('proj')) return toast('На этот вопрос уже ответили');
  }
  if (q.has('proj')) {
    await load(['projects', 'state']);
    if ((D.projects || []).some((x) => x.id === Number(id('proj')))) return openProject(id('proj'));
    return toast('Этого сотрудника больше нет');
  }
  if (q.has('deal')) {
    await load(['crm']);
    if (clients().some((x) => String(x.id) === id('deal'))) return openDrawer({ type:'deal', id:id('deal') });
    return toast('Этой сделки уже нет в CRM');
  }
}

/* ================= Notifications (the bell) ================= */
// Everything the pult rang about in the last 7 days, plus every decision still waiting.
const notifs = () => D.notif?.items || [];
const notifSeen = () => Number(LS.get('mf_notif_seen')) || 0;
const notifNew = () => notifs().filter((n) => n.at > notifSeen() && n.kind !== 'ask').length;
const NF_IC = { ask:'help', done:'check', urgent:'bell', inbox:'inbox', lead:'flame', post:'megaphone' };
async function openNotif() {
  openDrawer({ type:'notif', seen: notifSeen() });
  await load(['notif', 'home']);
  if (S.drawer?.type === 'notif') renderDrawer();
  const top = notifs()[0]; if (top) LS.set('mf_notif_seen', String(top.at));
  topbar();
}
function nfAsk(a) {
  const t = clean(a.title), q0 = clean(a.question), q = (q0 && q0 !== t ? `${t ? `${t}. ` : ''}${q0}` : t || q0) || 'Открой, чтобы посмотреть вопрос';
  return `<button class="nf" type="button" data-askopen="${esc(a.id)}"><span class="nf-ic k-ask">${I('help', 15)}</span><span class="nf-t"><b>${(() => { const ap = projById(a.project_id); return ap ? esc(empName(ap)) : txt(a.project || 'ИИ'); })()}</b><small>${esc(q.slice(0, 160))}</small></span><span class="nf-w">${when(a.finished_at)}</span></button>`;
}
function nfRow(n, seen) {
  const to = String(n.url || '').split('#')[1] || 'home';
  return `<button class="nf ${n.at > seen ? 'new' : ''}" type="button" data-nfgo="${esc(to)}"><span class="nf-ic k-${esc(n.kind)}">${I(NF_IC[n.kind] || 'bell', 15)}</span><span class="nf-t"><b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}</span><span class="nf-w">${n.at > seen ? '<i class="nf-dot" aria-label="новое"></i>' : ''}${when(n.at)}</span></button>`;
}
function notifDrawer(d) {
  const as = asked(), seen = d.seen ?? notifSeen();
  // A question still waiting is listed once, at the top.
  const list = notifs().filter((n) => !(n.kind === 'ask' && as.some((a) => String(n.url || '').includes(`ask=${a.id}&`))));
  const loading = !D.notif;
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('bell', 12)}Уведомления</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${as.length ? `Ждут твоего решения: ${as.length}` : 'Всё, о чём сообщал пульт'}</h2><p>Вопросы ИИ, заявки, сообщения и итоги задач за 7 дней. Нажми, чтобы открыть</p></div>
    <div class="dr-body">
      ${as.length ? `<section class="dr-s"><h3>Ждёт твоего решения</h3><div class="nf-l">${as.map(nfAsk).join('')}</div></section>` : ''}
      <section class="dr-s"><h3>Недавние</h3>${loading ? skRows(3, 56) : list.length ? `<div class="nf-l">${list.map((n) => nfRow(n, seen)).join('')}</div>` : '<p class="muted" style="font-size:14px">Пока ничего. Сюда попадает всё, о чём пульт присылает уведомления</p>'}</section>
    </div>
  </aside>`;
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
    const DR = { mess:['projects', 'home', 'state'], notif:['notif', 'home'], wa:['wa'], deal:['crm'], proj:['projects', 'state'], note:['memory'], post:['content'], todo:['todos'], day:['agenda', 'crm', 'todos', 'content', 'tasks'], item:['agenda', 'tasks'] };
    const dr = DR[S.drawer?.type] || [];
    const keys = [...evKeys].filter((k) => ROUTES[S.route].needs.includes(k) || dr.includes(k) || k === 'inboxAll' || k === 'notif'); evKeys.clear();
    const tlId = evRun && S.drawer?.type === 'proj' ? S.drawer.id : null;
    // The video page lists the Видеомонтажёр's runs: a run event refreshes them in place.
    const vid = evRun && S.route === 'marketing/video' ? videoProj()?.id : null; evRun = false;
    if (keys.length) { await load(keys); render({ calm:true }); if (S.drawer && S.drawer.type !== 'proj') renderDrawer(); }
    if (vid && vid !== tlId) loadTimeline(vid);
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
  $('#scroll').style.visibility = 'hidden'; $('#tabbar').style.visibility = 'hidden'; const rl = $('#rail'); if (rl) rl.style.visibility = 'hidden';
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

/* ================= Answers with undo ================= */
let later = null;
function sendLater(a, prompt) {
  if (later) flushLater();
  S.gone.add(`a${a.id}`); S.ui.hero = 0;
  if (S.drawer?.type === 'ask') closeDrawer();
  render({ calm:true });
  const bar = $('#undo');
  bar.innerHTML = `<span>Отправлю: «${esc(clean(prompt).slice(0, 40))}»</span><button type="button" data-undo>Отменить</button>`;
  bar.classList.add('on');
  later = { a, prompt, timer: setTimeout(flushLater, 5000) };
}
async function flushLater() {
  const l = later; if (!l) return;
  later = null; clearTimeout(l.timer); $('#undo').classList.remove('on');
  const ok = await act(() => api(`/api/projects/${l.a.project_id}/message`, { method:'POST', body:{ prompt: l.prompt } }), 'Отправил');
  if (!ok) { S.gone.delete(`a${l.a.id}`); render({ calm:true }); }
}
function undoLater() {
  const l = later; if (!l) return;
  later = null; clearTimeout(l.timer); $('#undo').classList.remove('on');
  S.gone.delete(`a${l.a.id}`); render({ calm:true }); toast('Не отправил');
}
// Leaving the page sends what is waiting, so an answer is never lost silently.
addEventListener('pagehide', () => { if (later) { const l = later; later = null; fetch(`/api/projects/${l.a.project_id}/message`, { method:'POST', headers: headers(true), body: JSON.stringify({ prompt: l.prompt }), credentials:'same-origin', keepalive:true }); } });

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
  $('#tabs').innerHTML = `${MAIN.map((k) => `<button class="tab" type="button" data-nav="${goOf(k)}">${PLACES[k].t}</button>`).join('')}<button class="tab tab-more" type="button" data-menu="tabs" aria-haspopup="true" aria-expanded="false" aria-controls="menu" aria-label="Ещё: память, система, приложение" title="Ещё">${I('dots', 18)}</button>`;
  $('#tabbar').innerHTML = `${MAIN_PHONE.map((k) => `<button class="tb" type="button" data-nav="${goOf(k)}">${I(PLACES[k].ic, 20)}<span>${PLACES[k].t}</span></button>`).join('')}<button class="tb" type="button" data-menu="bar" aria-haspopup="true" aria-expanded="false" aria-controls="menu">${I('dots', 20)}<span>Ещё</span></button>`;
  $('#bell').innerHTML = I('bell', 17);
  $('#inbBtn').innerHTML = I('inbox', 18);
  const u = $('#user');
  u.removeAttribute('data-nav'); u.dataset.menu = 'top';
  u.setAttribute('aria-haspopup', 'true'); u.setAttribute('aria-expanded', 'false'); u.setAttribute('aria-controls', 'menu');
  u.setAttribute('aria-label', 'Меню: память, система, приложение');
  const m = document.createElement('nav');
  m.id = 'menu'; m.className = 'menu'; m.setAttribute('aria-label', 'Ещё'); m.hidden = true;
  $('#win').appendChild(m);
}
// The avatar menu (desktop) and «Ещё» (phone) are one list, placed next to whichever opened it.
function openMenu(from) {
  const m = $('#menu'); S.menu = from;
  // The phone «Ещё» also holds the places that did not fit the bar.
  m.innerHTML = (from === 'bar' ? MORE_PHONE : MENU).map(([k, t, ic]) => `<button type="button" data-nav="${goOf(k)}">${I(ic, 17)}<span>${t}</span></button>`).join('');
  m.hidden = false; m.className = `menu from-${from}`;
  document.body.classList.add('menu-open');
  m.style.left = m.style.top = '';
  if (from === 'tabs') { const b = $('#tabs [data-menu]').getBoundingClientRect(), w = $('#win').getBoundingClientRect(); m.style.left = `${Math.max(8, b.right - w.left - 250)}px`; m.style.top = `${b.bottom - w.top + 8}px`; }
  markNav();
  document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.menu === from)));
  m.querySelector('button')?.focus();
}
function closeMenu(refocus = false) {
  if (!S.menu) return;
  const from = S.menu; S.menu = null; $('#menu').hidden = true;
  document.body.classList.remove('menu-open');
  document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (refocus) $(`[data-menu="${from}"]`)?.focus();
}
// Search across deals, AI employees, tasks and course leads that are loaded.
function search(q) {
  const box = $('#sres'), inp = $('#q');
  q = q.trim().toLowerCase();
  if (!q) { box.classList.remove('on'); inp.setAttribute('aria-expanded', 'false'); return; }
  const has = (...xs) => xs.join(' ').toLowerCase().includes(q);
  // Places and sub-tabs first: «календарь», «трейдинг», «память» jump straight there.
  const pls = Object.entries(ROUTES).filter(([k, r]) => has(r.t, PLACES[placeOf(k)]?.t || '')).slice(0, 3);
  const cs = clients().filter((c) => has(c.name, c.company, c.contact)).slice(0, 4);
  const ps = (D.projects || []).filter((p) => !isHidden(p) && has(empName(p), p.name, p.description, roleOf(p))).slice(0, 4);
  const ts = (D.todos?.items || []).filter((t) => t.status !== 'done' && has(t.title)).slice(0, 3);
  const row = (attr, ic, b, s) => `<button type="button" role="option" ${attr}><span class="p-ic" style="width:28px;height:28px">${I(ic, 13)}</span><span style="min-width:0"><b class="clamp1" style="display:block">${b}</b><small class="clamp1">${s}</small></span></button>`;
  const html = [
    ...pls.map(([k, r]) => row(`data-nav="${k}"`, PLACES[placeOf(k)]?.ic || 'grid', esc(r.t === PLACES[placeOf(k)]?.t ? r.t : `${PLACES[placeOf(k)]?.t || ''} · ${r.t}`), 'перейти')),
    ...cs.map((c) => row(`data-deal="${esc(c.id)}"`, 'deals', txt(c.name), `${esc(stageOf(c.stage).name)}${c.company ? ` · ${txt(c.company)}` : ''}`)),
    ...ps.map((p) => row(`data-proj="${esc(p.id)}"`, isProject(p) ? 'briefcase' : 'ai', esc(empName(p)), esc(roleOf(p)))),
    ...ts.map((t) => row('data-nav="tasks"', 'tasks', txt(t.title), `задача${t.due ? ` · ${dayWord(t.due)}` : ''}`)),
  ].join('');
  // The last line always offers the deep search in memory and history.
  box.innerHTML = `${html || '<div class="empty" style="border:0;padding:12px">В пульте ничего не нашлось.</div>'}${row('data-recall-q', 'brain', `Искать «${esc(q)}» в памяти и переписке`, 'память, чаты, письма')}`;
  box.classList.add('on'); inp.setAttribute('aria-expanded', 'true');
}

/* ================= Events ================= */
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!t.closest('.search')) $('#sres').classList.remove('on');
  const mb = t.closest('[data-menu]'); if (mb) { e.preventDefault(); const from = mb.dataset.menu, was = S.menu; closeMenu(); if (was !== from) openMenu(from); return; }
  if (S.menu && !t.closest('#menu')) closeMenu();
  if (t.closest('[data-undo]')) return undoLater();
  const pr2 = t.closest('[data-post-raw]'); if (pr2) { S.ui.postRaw = Number(pr2.dataset.postRaw) || pr2.dataset.postRaw; return renderDrawer(); }
  if (t.closest('[data-skip]')) { $('#page').focus(); return; }
  if (t.closest('[data-close]')) return closeDrawer();
  if (t.closest('[data-back]')) return backOrClose();
  if (t.closest('#eye')) { setEye(!S.money); toast(S.money ? 'Суммы показаны' : 'Суммы скрыты'); return; }
  // The bell and the «Ждёт тебя» tile open the first decision in full.
  if (t.closest('#bell')) { e.preventDefault(); openNotif(); return; }
  // Edit everything: agents, projects, stages, deals, todos, schedule, posts, notes.
  const me = t.closest('[data-member-edit]'); if (me) { const p = (D.projects || []).find((x) => String(x.id) === me.dataset.memberEdit); if (p) openMemberEdit(p); return; }
  const mn = t.closest('[data-member-new]'); if (mn) { openMemberEdit(null, mn.dataset.memberNew); return; }
  const mr = t.closest('[data-member-restore]'); if (mr) { await act(() => api(`/api/team/${mr.dataset.memberRestore}`, { method:'POST', body:{ archived:false } }), 'Вернул из архива', ['projects', 'team']); return; }
  const mp = t.closest('[data-member-purge]'); if (mp) { const p = (D.projects || []).find((x) => String(x.id) === mp.dataset.memberPurge); if (p && await ask(`Удалить «${empName(p)}» навсегда? Вся история запусков и чат удалятся, это не отменить.`)) await act(() => api(`/api/projects/${p.id}`, { method:'DELETE' }), 'Удалено', ['projects', 'team']); return; }
  const se = t.closest('[data-stage-edit]'); if (se) { openStageEdit(se.dataset.stageEdit); return; }
  if (t.closest('[data-stage-add]')) { openStageEdit(null); return; }
  if (t.closest('[data-stage-list]')) { openDrawer({ type:'stages' }); return; }
  const de = t.closest('[data-deal-edit]'); if (de) { if (!D.crmPosts) await load(['crmPosts']).catch(() => {}); openDealEdit(de.dataset.dealEdit); return; }
  const sp = t.closest('[data-step]'); if (sp) { openStepEdit(sp.dataset.step); return; }
  const wo = t.closest('[data-why-open]'); if (wo) { openDrawer({ type:'why', id: wo.dataset.whyOpen, back: S.drawer }); return; }
  const wy = t.closest('[data-why]'); if (wy) { setWhy(wy.dataset.id, wy.dataset.why, wy.dataset.whyT); return; }
  const te = t.closest('[data-todo-edit]'); if (te) { e.preventDefault(); if (!D.todos) await load(['todos']); openTodoEdit(te.dataset.todoEdit); return; }
  const sc = t.closest('[data-sched-edit]'); if (sc) { openSchedEdit(sc.dataset.schedEdit); return; }
  if (t.closest('[data-sched-new]')) { if (!D.projects) await load(['projects']); openSchedEdit(null); return; }
  const sr = t.closest('[data-sched-run]'); if (sr) { await act(() => api(`/api/tasks/${sr.dataset.schedRun}/run`, { method:'POST' }), 'Запустил, итог придёт в чат', ['tasks']); return; }
  const pe = t.closest('[data-post-edit]'); if (pe) { openPostEdit(pe.dataset.postEdit); return; }
  const nd = t.closest('[data-note-del]'); if (nd) { const name = nd.dataset.noteDel; if (await ask('Удалить эту заметку из памяти? ИИ перестанет её помнить.')) { const ok = await act(() => api(`/api/memory/${encodeURIComponent(name)}`, { method:'DELETE' }), 'Заметка удалена', ['memory']); if (ok) closeDrawer(); } return; }
  if (t.closest('[data-edit-del]') && EDIT?.del) { const d0 = EDIT.del, keys = EDIT.reload || []; if (await ask(d0.ask)) { const ok = await act(d0.run, d0.ok || 'Удалено', keys); if (ok) closeDrawer(); } return; }
  const nfg = t.closest('[data-nfgo]'); if (nfg) { closeDrawer(); go(nfg.dataset.nfgo); return; }
  if (t.closest('[data-hint]')) { S.ui.hintsBy = { ...S.ui.hintsBy, [S.route]: !hintsOn() }; return render({ calm:true }); }
  const nav = t.closest('[data-nav]'); if (nav) { e.preventDefault(); $('#sres').classList.remove('on'); return go(nav.dataset.nav); }
  const retry = t.closest('[data-retry]'); if (retry) { const keys = retry.dataset.retry.split(',').filter((k) => EP[k]); keys.forEach((k) => { delete S.err[k]; delete S.data[k]; }); render({ calm:true }); await load(keys); return render({ calm:true }); }
  const tlr = t.closest('[data-tl]'); if (tlr) { delete S.tlErr[tlr.dataset.tl]; renderDrawer(); return loadTimeline(Number(tlr.dataset.tl)); }
  const rq = t.closest('[data-recall-q]'); if (rq) { const q = $('#q').value.trim(); $('#sres').classList.remove('on'); go('memory'); if (q) runRecall(q); return; }
  if (t.closest('[data-igc]')) { openDrawer({ type:'igc' }); await load(['igc']); renderDrawer(); return; }
  if (t.closest('[data-igc-check]')) { const ok = await act(() => api('/api/igcomments/check', { method:'POST', body:{} }), 'Проверил', ['igc', 'inboxAll', 'crm']); if (ok) renderDrawer(); return; }
  if (t.closest('[data-igc-off]')) { if (await ask('Отключить комментарии Instagram? Токен удалится с сервера.')) { const ok = await act(() => api('/api/igcomments/token', { method:'DELETE' }), 'Отключено', ['igc']); if (ok) renderDrawer(); } return; }
  if (t.closest('[data-thr]')) { openDrawer({ type:'thr' }); await load(['thr']); renderDrawer(); return; }
  if (t.closest('[data-thr-login]')) { const r = await act(() => api('/api/threads/auth'), null); if (r?.url) location.href = r.url; return; }
  if (t.closest('[data-thr-check]')) { const ok = await act(() => api('/api/threads/check', { method:'POST', body:{} }), 'Проверил', ['thr', 'content', 'factory']); if (ok) renderDrawer(); return; }
  if (t.closest('[data-thr-off]')) { if (await ask('Отключить Threads? Токен удалится с сервера, посты перестанут выходить сами.')) { const ok = await act(() => api('/api/threads/token', { method:'DELETE' }), 'Отключено', ['thr', 'factory']); if (ok) renderDrawer(); } return; }
  if (t.closest('[data-wa]')) { openDrawer({ type:'wa' }); await load(['wa']); renderDrawer(); if (['qr', 'connecting'].includes(D.wa?.state)) waWatch(); return; }
  if (t.closest('[data-wa-link]')) { const ok = await act(() => api('/api/whatsapp/link', { method:'POST', body:{} }), null, ['wa']); if (ok) { renderDrawer(); waWatch(); } return; }
  if (t.closest('[data-wa-unlink]')) { if (await ask('Отвязать WhatsApp? Новые сообщения перестанут приходить во «Входящие».')) await act(() => api('/api/whatsapp/unlink', { method:'POST', body:{} }), 'WhatsApp отвязан', ['wa'], () => renderDrawer()); return; }
  const ib = t.closest('[data-inb]'); if (ib) { openDrawer({ type:'msg', id: ib.dataset.inb }); return loadMsgHistory(ib.dataset.inb); }
  const ibc = t.closest('[data-inbch]'); if (ibc) { S.ui.inb.ch = ibc.dataset.inbch; return render({ calm:true }); }
  const ibs = t.closest('[data-inbst]'); if (ibs) { S.ui.inb.st = ibs.dataset.inbst; return render({ calm:true }); }
  if (t.closest('[data-inbpromo]')) { S.ui.inb.promo = !S.ui.inb.promo; return render({ calm:true }); }
  const sg = t.closest('[data-suggest]'); if (sg) {
    const id = sg.dataset.suggest; S.past[`draft${id}`] = { busy:true }; renderDrawer();
    try { const r = await api(`/api/inbox/${id}/suggest`, { method:'POST', body:{} }); S.past[`draft${id}`] = { text: String(r?.text || r?.draft || r?.reply || '') }; }
    catch (e) { S.past[`draft${id}`] = {}; if (!(e instanceof AuthError)) toast(e.message, true); }
    const ta = $(`#rpm${CSS.escape(id)}`); if (ta) ta.value = S.past[`draft${id}`].text || ta.value;
    return renderDrawer();
  }
  const ao = t.closest('[data-askopen]'); if (ao) { const a = asked().find((x) => String(x.id) === ao.dataset.askopen); if (!a) return; openDrawer({ type:'ask', id:a.id }); return loadAskPhotos(a); }
  const hn = t.closest('[data-hero]'); if (hn) return heroPage(Number(hn.dataset.hero));
  const ch = t.closest('[data-choice]'); if (ch) {
    const a = asked().find((x) => String(x.id) === ch.dataset.ask); if (!a) return;
    const choice = a.choices[Number(ch.dataset.choice)];
    // The answer leaves after 5 seconds; «Отменить» brings the question back untouched.
    return sendLater(a, choice);
  }
  const stop = t.closest('[data-stop]'); if (stop) { const id = stop.dataset.stop; return once(`[data-stop="${CSS.escape(id)}"]`, () => act(() => api(`/api/runs/${id}/stop`, { method:'POST' }), 'Остановил', ['state', 'home', 'projects'])); }
  const ex = t.closest('[data-expand]'); if (ex) { document.getElementById(ex.dataset.expand)?.classList.remove('cut'); ex.remove(); return; }
  const ss = t.closest('[data-stage-set]'); if (ss) return changeStage(ss.dataset.id, ss.dataset.stageSet);
  const tf = t.closest('[data-task-for]'); if (tf) return openProject(tf.dataset.taskFor, '#pmsg');
  const ci = t.closest('[data-calitem]'); if (ci) {
    const v = ci.dataset.calitem, k = v.slice(0, v.indexOf(':')), id = v.slice(v.indexOf(':') + 1);
    const back = S.drawer?.type === 'day' ? { type:'day', id:S.drawer.id, scope:S.drawer.scope } : null;
    const d = k === 'deal' || k === 'post' || k === 'todo' ? { type:k, id } : { type:'item', kind:k, id };
    return openDrawer({ ...d, back });
  }
  const cday = t.closest('[data-calday]'); if (cday) return openDrawer({ type:'day', id: cday.dataset.calday, scope: calScope() });
  const cn = t.closest('[data-calnav]'); if (cn) {
    const st = S.ui.cal[calScope()], n = Number(cn.dataset.calnav), a = calAnchor(calScope());
    st.at = !n ? null : isPhone() || st.view === 'week' ? addDays(a, 7 * n).getTime() : new Date(a.getFullYear(), a.getMonth() + n, 1).getTime();
    return render({ calm:true });
  }
  const cv = t.closest('[data-calview]'); if (cv) { S.ui.cal[calScope()].view = cv.dataset.calview; return render({ calm:true }); }
  const cm = t.closest('[data-calmonth]'); if (cm) {
    const [y, m] = cm.dataset.calmonth.split('-').map(Number), now = new Date();
    S.ui.cal[calScope()].at = y === now.getFullYear() && m - 1 === now.getMonth() ? null : new Date(y, m - 1, 1).getTime();
    return render({ calm:true });
  }
  const ly = t.closest('[data-layer]'); if (ly) {
    const L = S.ui.cal[calScope()].layers, k = ly.dataset.layer; L[k] = !L[k];
    render({ calm:true });
    const key = LAYERS[k].key;
    if (L[k] && S.data[key] === undefined) { delete S.err[key]; await load([key]); render({ calm:true }); }
    return;
  }
  const qa = t.closest('[data-qadd]'); if (qa) { S.ui.qadd = qa.dataset.qadd; return renderDrawer(); }
  const nf = t.closest('[data-net]'); if (nf) { S.ui.smmNet = nf.dataset.net; S.ui.posts = 12; return render({ calm:true }); }
  const ps = t.closest('[data-pst]'); if (ps) { S.ui.smmSt = ps.dataset.pst; S.ui.posts = 12; return render({ calm:true }); }
  const po = t.closest('[data-post]'); if (po) { if (!D.content) await load(['content']).catch(() => {}); return openDrawer({ type:'post', id: po.dataset.post, back: S.drawer?.type === 'deal' ? S.drawer : null }); }
  const pl = t.closest('[data-plan]'); if (pl) return openDrawer({ type:'post', id: pl.dataset.plan, focus:'#schedAt' });
  const up = t.closest('[data-unplan]'); if (up) { const id = up.dataset.unplan; return once(`[data-unplan="${CSS.escape(id)}"]`, () => act(() => api(`/api/content/posts/${id}/unschedule`, { method:'POST' }), 'Вернул в черновики', ['content'])); }
  const iu = t.closest('[data-idea-use]'); if (iu) {
    const id = iu.dataset.ideaUse, idea = (D.content?.ideas || []).find((x) => String(x.id) === id); if (!idea) return;
    // Posts are written for the network picked in the filter, or for every network Kai posts to.
    const mine = [...new Set((D.content.posts || []).map((p) => p.network))].filter((n) => D.content.networks?.[n]);
    const networks = S.ui.smmNet !== 'all' ? [S.ui.smmNet] : mine.length ? mine : ['telegram', 'linkedin', 'threads'];
    return once(`[data-idea-use="${CSS.escape(id)}"]`, () => act(() => api('/api/content/generate', { method:'POST', body:{ topic: [idea.title, idea.angle].filter(Boolean).map(clean).join('. '), networks, link:true, idea_id: idea.id } }), 'Пишу посты по идее, это около минуты', ['content'], () => { S.gone.add(`idea${id}`); render({ calm:true }); }));
  }
  const isrc = t.closest('[data-idea-src]'); if (isrc) { S.ui.ideaSrc = isrc.dataset.ideaSrc; S.ui.ideas = 8; return render({ calm:true }); }
  const rvi = t.closest('[data-rival-idea]'); if (rvi) {
    const p = rivalHits(D.rivals?.items)[Number(rvi.dataset.rivalIdea)]; if (!p) return;
    const title = clean(firstLine(p.text)).replace(/^[^\p{L}\p{N}«"]+/u, '').slice(0, 120) || `Тема из поста ${p.ch}`;
    return once(`[data-rival-idea="${rvi.dataset.rivalIdea}"]`, async () => { let dup = false; await act(async () => { const r = await api('/api/content/ideas', { method:'POST', body:{ title, angle: `У ${p.ch} это набрало ${compact(p.views)} просмотров, ${xTimes(p.x)} к обычному. ${clean(p.text).slice(0, 300)}`, source:'конкуренты', link: p.link } }); dup = Boolean(r?.dup); return r; }, null, ['content']); toast(dup ? 'Такая идея уже есть в банке' : 'Добавил в идеи'); });
  }
  const rvo = t.closest('[data-rival-off]'); if (rvo) { const u = rvo.dataset.rivalOff; if (await ask(`Больше не смотреть канал ${u}?`)) await act(() => api(`/api/content/competitors/${encodeURIComponent(u)}`, { method:'DELETE' }), 'Убрал из конкурентов', ['content']); return; }
  if (t.closest('[data-rival-find]')) return once('[data-rival-find]', () => act(() => api('/api/content/competitors/find', { method:'POST', body:{} }), 'Лиза ищет похожие каналы, это несколько минут', []));
  const idr = t.closest('[data-idea-drop]'); if (idr) { const id = idr.dataset.ideaDrop; return once(`[data-idea-drop="${CSS.escape(id)}"]`, () => act(() => api(`/api/content/ideas/${id}`, { method:'PATCH', body:{ status:'dropped' } }), 'Убрал идею', [], () => { S.gone.add(`idea${id}`); render({ calm:true }); })); }
  const tdd = t.closest('[data-todo-done]'); if (tdd) { const id = tdd.dataset.todoDone; return once(`[data-todo-done="${CSS.escape(id)}"]`, () => act(() => api(`/api/todos/${id}/done`, { method:'POST' }), 'Готово', [], () => { S.gone.add(`t${id}`); backOrClose(); render({ calm:true }); })); }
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
    if (k === 'more-posts') { S.ui.posts += 12; return render({ calm:true }); }
    if (k === 'drafts-clean') {
      const posts = (D.content?.posts || []).filter((p) => S.ui.smmNet === 'all' || p.network === S.ui.smmNet), old = oldDrafts(posts), n = old.length;
      if (!n || !(await ask(`Удалить ${n} ${plural(n, 'черновик', 'черновика', 'черновиков')} старше 7 дней? Опубликованные, запланированные и свежие посты не тронутся. Это не отменить.`))) return;
      return once('[data-act="drafts-clean"]', async () => {
        let done = 0;
        for (const p of old) { try { await api(`/api/content/posts/${p.id}`, { method:'DELETE' }); done++; } catch (e) { if (e instanceof AuthError) break; } }
        toast(done === n ? `Удалено ${done} ${plural(done, 'черновик', 'черновика', 'черновиков')}` : `Удалено ${done} из ${n}`, done !== n);
        await load(['content', 'factory']).catch(() => {}); render({ calm:true });
      });
    }
    if (k === 'more-ideas') { S.ui.ideas += 8; return render({ calm:true }); }
    if (k === 'recall-clear') { S.recall = null; return render({ calm:true }); }
    if (k === 'recall-again' && S.recall) return runRecall(S.recall.q);
    if (k === 'stop-all') { if (await ask('Остановить все сессии и поставить автоматику на паузу?')) await once('[data-act="stop-all"]', () => act(() => api('/api/stop-all', { method:'POST' }), 'Всё остановлено', ['state', 'home', 'projects'])); return; }
    if (k === 'resume') return once('[data-act="resume"]', () => act(() => api('/api/resume', { method:'POST' }), 'Автоматика включена', ['state']));
    if (k === 'install') return installApp();
    if (k === 'push-on') return pushOn();
    if (k === 'push-off') return pushOff();
    if (k === 'push-reload') { PWA.err = ''; render({ calm:true }); return pushStatus(); }
    if (k === 'push-test') return once('[data-act="push-test"]', () => act(() => api('/api/push/test', { method:'POST' }), 'Отправил, уведомление придёт через пару секунд'));
    if (k === 'copy-url') { try { await navigator.clipboard.writeText('https://pult.everydayagent.app'); toast('Адрес скопирован'); } catch { toast('pult.everydayagent.app'); } return; }
  }
  const pf = t.closest('[data-pref]'); if (pf) return pushPref(pf.dataset.pref);
  const prm = t.closest('[data-push-rm]'); if (prm) { const id = prm.dataset.pushRm; await once(`[data-push-rm="${CSS.escape(id)}"]`, () => act(() => api('/api/push/remove', { method:'POST', body:{ id } }), 'Устройство убрано')); return pushStatus(); }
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
  const dv = t.closest('[data-dview]'); if (dv) { S.ui.dview = dv.dataset.dview; return render({ calm:true }); }
  const dy = t.closest('[data-day]'); if (dy) { S.ui.tday = S.ui.tday === dy.dataset.day ? null : dy.dataset.day; return render({ calm:true }); }
});
// Optimistic: the card moves at once and goes back if the server says no. One move per deal at a time.
function changeStage(id, stage) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c || c.stage === stage) return null;
  // A refusal (the «Не сложилось» column or «Отказ») first asks why; the reason is the stage or a note.
  if (stage === 'lost') { openDrawer({ type:'why', id: c.id, back: S.drawer?.type === 'deal' ? S.drawer : null }); return null; }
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
document.addEventListener('input', (e) => {
  if (e.target.matches?.('[data-mess-q]')) { S.ui.messQ = e.target.value; if (S.drawer?.type === 'mess') renderDrawer(); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f).entries());
  const kind = f.dataset.form, id = f.dataset.id || '';
  const str = (v) => String(v || '').trim();
  if (kind === 'recall') { const q = str(fd.q); if (q) runRecall(q); return; }
  if (kind === 'edit' && EDIT) {
    const err = f.querySelector('#edErr'), miss = EDIT.fields.find((x) => x.req && !str(fd[x.k]));
    if (miss) { err.textContent = `Заполни поле «${miss.label}»`; f.querySelector(`[name="${miss.k}"]`)?.focus(); return; }
    err.textContent = '';
    const vals = Object.fromEntries(EDIT.fields.map((x) => [x.k, x.type === 'textarea' ? String(fd[x.k] ?? '') : str(fd[x.k])]));
    const spec = EDIT, ok = await once('form[data-form="edit"] [type="submit"]', () => act(() => spec.save(vals), spec.ok || 'Сохранено', spec.reload || []));
    if (ok && EDIT === spec) closeDrawer();
    return;
  }
  // The form can be re-rendered while the request runs: clear the live inputs by their data-keep names.
  const keepNames = [...f.querySelectorAll('[data-keep]')].map((el) => el.dataset.keep);
  const clear = () => keepNames.forEach((k) => document.querySelectorAll(`[data-keep="${CSS.escape(k)}"]`).forEach((el) => { el.value = ''; }));
  const sel = `form[data-form="${kind}"]${id ? `[data-id="${CSS.escape(id)}"]` : ''} [type="submit"]`;
  await once(sel, async () => {
    if (kind === 'vkey') {
      const key = str(fd.key); if (!key) return;
      await act(() => api('/api/video/keys', { method:'POST', body:{ [fd.which]: key } }), 'Ключ сохранён', ['vgen'], () => f.reset());
    } else if (kind === 'studio') {
      const prompt = str(fd.prompt); if (!prompt) { toast('Опиши, что нужно сделать', true); return; }
      const g = D.studio, u = stUI(), m = stModel(g, u), o = stOpts(m, u);
      const body = u.kind === 'image' ? { kind:'image', model: m.id, prompt, aspect_ratio: o.ar, resolution: o.res || undefined, image: u.ref?.path }
        : { kind:'video', model: m.id, prompt, duration: o.dur, aspect_ratio: o.ar, resolution: o.res, audio: o.audio, image: u.ref?.path };
      await act(() => api('/api/video/studio/run', { method:'POST', body }), u.kind === 'image' ? 'Рисую, картинка появится ниже' : 'Снимаю, ролик появится ниже', ['studio'], () => { clear(); u.ref = null; stPoll(); });
    } else if (kind === 'vgen') {
      const prompt = str(fd.prompt); if (!prompt) return;
      await act(() => api('/api/video/generate', { method:'POST', body:{ model: fd.model, prompt, duration: Number(fd.duration), aspect_ratio:'9:16' } }), 'Ролик делается, пришлю в бот', ['vgen'], clear);
    } else if (kind === 'fk-new') {
      const topic = str(fd.topic); if (!topic) { toast('Напиши тему комплекта', true); return; }
      await act(() => api('/api/factory/kits', { method:'POST', body:{ topic, mode: fd.mode || 'text', nh:10, nm: Number(fd.nm) || 5, ne:3 } }), 'Лиза пишет комплект, это около минуты', ['factory'], (k) => { clear(); facUI().kit = k?.id || null; });
    } else if (kind === 'fk-part') {
      const u = facUI(), k = (D.factory?.kits || []).find((x) => x.id === u.kit) || D.factory?.kits?.[0]; if (!k) return;
      const lines = String(fd.lines || '').split('\n').map((x) => x.trim()).filter(Boolean);
      if (!lines.length) { toast('Нужна хотя бы одна строка', true); return; }
      await act(() => api(`/api/factory/kits/${k.id}`, { method:'PATCH', body:{ [id]: lines } }), 'Сохранил', ['factory'], () => { u.edit = null; });
    } else if (kind === 'fac-rec') {
      const link = str(fd.link), vp = videoProj(), c = D.factory?.config;
      if (!link) { toast('Вставь ссылку на запись или путь к файлу', true); $('[data-keep="fac-link"]')?.focus(); return; }
      if (!vp || !c) { toast('Марк не найден', true); return; }
      await act(() => api(`/api/projects/${vp.id}/message`, { method:'POST', body:{ prompt: facRecPrompt(c, link, str(fd.about)) } }), 'Запись ушла в сборку, части придут в пачку', ['factory'], clear);
    } else if (kind === 'fac-gen') {
      const c = D.factory?.config; if (!c) return;
      const clip = fd.clip || c.clip, tn = facNets(c, false), vn = facNets(c, true);
      let topic = str(fd.topic), idea = null;
      if (!topic) { idea = (D.content?.ideas || []).find((i) => i.status === 'new'); if (!idea) { toast('Напиши тему: новых идей сейчас нет', true); return; } topic = [idea.title, idea.angle].filter(Boolean).map((x) => clean(x)).join('. '); }
      const jobs = [];
      if (tn.length) jobs.push(['посты', () => api('/api/content/generate', { method:'POST', body:{ topic, networks: tn, link:true, idea_id: idea?.id || null } })]);
      if (clip === 'montage') { const vp = videoProj(); if (vp) jobs.push(['ролик', () => api(`/api/projects/${vp.id}/message`, { method:'POST', body:{ prompt: videoPrompt({ fmt:'reels', style:'faceless', dur:'30', nets: vn.length ? vn : ['instagram'] }, topic, '') } })]); }
      if (clip === 'scenes' && fd.model) jobs.push(['генерация', () => api('/api/video/generate', { method:'POST', body:{ model: fd.model, prompt: str(fd.scene) || topic, duration: Number(fd.duration) || 5, aspect_ratio:'9:16' } })]);
      if (!jobs.length) { toast('Выбери соцсети или ролик в настройках завода', true); return; }
      await act(async () => {
        const r = await Promise.allSettled(jobs.map(([, fn]) => fn()));
        const bad = r.map((x, i) => [x, jobs[i][0]]).filter(([x]) => x.status === 'rejected');
        if (bad.length === r.length) throw bad[0][0].reason;
        if (bad.length) setTimeout(() => toast(`Не запустилось: ${bad.map(([x, n]) => `${n}, ${x.reason?.message || 'ошибка'}`).join('; ')}`, true), 1600);
        return r;
      }, `Запустил: ${jobs.map(([n]) => n).join(', ')}. Всё придёт в пачку`, ['factory', 'content', 'vgen'], () => { clear(); if (idea) S.gone.add(`idea${idea.id}`); });
    } else if (kind === 'todo-add') {
      const title = str(fd.title); if (!title) return;
      if (await act(() => api('/api/todos', { method:'POST', body:{ title } }), 'Записал', ['todos'], clear)) $('#todoNew')?.focus();
    } else if (kind === 'ask') {
      const prompt = str(fd.prompt), a = asked().find((x) => String(x.id) === String(id)); if (!prompt || !a) return;
      clear(); sendLater(a, prompt);
    } else if (kind === 'msg') {
      const prompt = str(fd.prompt); if (!prompt) return;
      await act(() => api(`/api/projects/${id}/message`, { method:'POST', body:{ prompt } }), 'Отправил', [], () => { clear(); loadTimeline(Number(id)); });
    } else if (kind === 'reply') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/inbox/${id}/reply`, { method:'POST', body:{ text } }), 'Ответ отправлен', ['inboxAll'], () => { clear(); if (S.drawer?.type === 'msg') closeDrawer(); else S.gone.add(`i${id}`); render({ calm:true }); });
    } else if (kind === 'why') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/crm/${id}`, { method:'POST', body:{ stage:'lost', note:`Причина отказа: ${text}` } }), 'Причина сохранена', ['crm'], () => { clear(); if (S.drawer?.type === 'why') backOrClose(); });
    } else if (kind === 'note') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/crm/${id}/note`, { method:'POST', body:{ text } }), 'Заметка сохранена', ['crm'], clear);
    } else if (kind === 'sched') {
      const at = fd.at ? new Date(fd.at).getTime() : NaN;
      if (!(at > Date.now() + 60000)) { toast('Выбери время в будущем', true); return; }
      await act(() => api(`/api/content/posts/${id}/schedule`, { method:'POST', body:{ at } }), `В плане на ${new Date(at).toLocaleString('ru', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' })}`, ['content']);
    } else if (kind === 'qtodo') {
      const title = str(fd.title); if (!title) return;
      const today = isoDay(Date.now()), status = id <= today ? 'today' : Date.parse(`${id}T00:00`) - Date.now() < 7 * 864e5 ? 'week' : 'inbox';
      await act(() => api('/api/todos', { method:'POST', body:{ title, due:id, status } }), 'Задача добавлена', ['todos'], clear);
    } else if (kind === 'qmeet') {
      const title = str(fd.title), from = fd.from, to = fd.to; if (!title || !from || !to) return;
      // A meeting that ends past midnight ends the next day.
      const end = to <= from ? `${isoDay(addDays(new Date(`${id}T12:00`), 1))}T${to}:00` : `${id}T${to}:00`;
      await act(() => api('/api/events', { method:'POST', body:{ title, start:`${id}T${from}:00`, end, location: str(fd.location) } }), 'Встреча в календаре', ['agenda'],
        () => document.querySelectorAll('[data-keep^="qm-t-"],[data-keep^="qm-l-"]').forEach((el) => { el.value = ''; }));
    } else if (kind === 'thr-app') {
      const app_id = str(fd.app_id), app_secret = str(fd.app_secret); if (!app_id || !app_secret) return;
      const ok = await act(() => api('/api/threads/app', { method:'POST', body:{ app_id, app_secret } }), 'Приложение сохранено', ['thr'], () => f.reset());
      if (ok) renderDrawer();
    } else if (kind === 'thr-token') {
      const token = str(fd.token); if (!token) return;
      const ok = await act(() => api('/api/threads/token', { method:'POST', body:{ token } }), 'Threads подключён', ['thr', 'factory'], () => f.reset());
      if (ok) renderDrawer();
    } else if (kind === 'igc-token') {
      const token = str(fd.token); if (!token) return;
      const ok = await act(() => api('/api/igcomments/token', { method:'POST', body:{ token } }), 'Instagram подключён', ['igc'], () => f.reset());
      if (ok) renderDrawer();
    } else if (kind === 'igc-words') {
      await act(() => api('/api/igcomments/words', { method:'POST', body:{ words: str(fd.words) } }), 'Слова сохранены', ['igc']);
      renderDrawer();
    } else if (kind === 'deal') {
      const amount = fd.amount === '' || fd.amount == null ? null : Number(fd.amount);
      const body = { name: str(fd.name), company: str(fd.company), contact: str(fd.contact), stage: fd.stage, amount: Number.isFinite(amount) ? amount : null, currency: fd.currency || 'RUB', source: str(fd.source), next_step: str(fd.next_step), next_at: fd.next_at ? Date.parse(`${fd.next_at}T10:00`) : null };
      if (!body.name) return;
      await act(() => api('/api/crm', { method:'POST', body }), 'Сделка добавлена', ['crm'], () => { clear(); closeDrawer(); });
    }
  });
});
document.addEventListener('keydown', (e) => {
  // Chat boxes send on Enter; Shift+Enter is a new line. Not while an input method is composing a word.
  if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.isComposing && e.keyCode !== 229 && e.target.matches?.('textarea')) {
    const f = e.target.closest('form[data-form]');
    if (f && ['msg', 'ask', 'reply'].includes(f.dataset.form)) {
      e.preventDefault();
      if (e.target.value.trim()) f.requestSubmit();
      return;
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') { if (S.menu) { closeMenu(true); return; } backOrClose(); $('#sres').classList.remove('on'); }
  // Arrow keys move through the open menu.
  if (S.menu && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    const bs = [...document.querySelectorAll('#menu button')], i = bs.indexOf(document.activeElement);
    e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus();
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-deal][tabindex], [role="button"][data-deal]') && !e.target.matches('button')) { e.preventDefault(); openDrawer({ type:'deal', id: e.target.dataset.deal }); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('article[data-proj]')) { e.preventDefault(); openProject(e.target.dataset.proj); }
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
/* Swipe through «Ждёт твоего решения»: a finger on the phone, two fingers on a trackpad */
function heroPage(dir) {
  const n = asked().length; if (n < 2) return;
  S.ui.hero = (S.ui.hero + dir + n) % n;
  render({ calm:true });
  const h = $('#hero'); if (!h) return;
  h.classList.remove('in-l', 'in-r'); void h.offsetWidth; h.classList.add(dir > 0 ? 'in-r' : 'in-l');
}
let sw = null;
const swReset = (h) => { const l = h?.querySelector('.h-l'); if (l) { l.style.transition = ''; l.style.transform = ''; l.style.opacity = ''; } };
document.addEventListener('touchstart', (e) => {
  const h = e.target.closest?.('#hero.h-dec');
  if (!h || e.touches.length !== 1 || asked().length < 2) return;
  sw = { x: e.touches[0].clientX, y: e.touches[0].clientY, h, lock: null };
}, { passive:true });
document.addEventListener('touchmove', (e) => {
  if (!sw) return;
  const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
  // The first clear movement decides: sideways pages the card, up and down scrolls the page.
  if (sw.lock === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) sw.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
  if (sw.lock !== 'x') return;
  const l = sw.h.querySelector('.h-l');
  if (l) { l.style.transition = 'none'; l.style.transform = `translateX(${dx * 0.6}px)`; l.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 400)); }
}, { passive:true });
document.addEventListener('touchend', (e) => {
  if (!sw) return;
  const s0 = sw; sw = null;
  const dx = (e.changedTouches[0]?.clientX ?? s0.x) - s0.x;
  swReset(s0.h);
  if (s0.lock === 'x' && Math.abs(dx) > 50) heroPage(dx < 0 ? 1 : -1);
});
document.addEventListener('touchcancel', () => { if (sw) { swReset(sw.h); sw = null; } });
let whAcc = 0, whUntil = 0;
document.addEventListener('wheel', (e) => {
  if (!e.target.closest?.('#hero.h-dec') || Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Date.now() < whUntil) return;
  whAcc += e.deltaX;
  if (Math.abs(whAcc) > 80) { heroPage(whAcc > 0 ? 1 : -1); whAcc = 0; whUntil = Date.now() + 650; }
}, { passive:true });
document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.dc[data-deal]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.deal); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); });
document.addEventListener('dragend', (e) => { e.target.closest?.('.dc')?.classList.remove('dragging'); document.querySelectorAll('.col.over').forEach((x) => x.classList.remove('over')); });
document.addEventListener('dragover', (e) => { const col = e.target.closest?.('.col[data-stage]'); if (!col) return; e.preventDefault(); document.querySelectorAll('.col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
document.addEventListener('drop', (e) => { const col = e.target.closest?.('.col[data-stage]'); if (!col) return; e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); if (id) changeStage(id, col.dataset.stage); });
// On the phone the field is narrow: a short placeholder instead of «Поиск по г…» (audit 4.12.2026).
{ const mq = matchMedia('(max-width:760px)'), ph = () => { $('#q').placeholder = mq.matches ? 'Поиск' : 'Поиск по пульту'; }; ph(); mq.addEventListener('change', ph); addEventListener('resize', ph, { passive:true }); }
$('#q').addEventListener('input', (e) => search(e.target.value));
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('sys-more')) S.ui.sysMore = e.target.open; }, true);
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

/* ================= Некит on every screen ================= */
// Kai 27.11.2026: «пусть Некит всегда будет доступен на любом экране». The button opens his chat over any page.
function nekitFab() {
  const b = $('#nkFab'); if (!b) return;
  b.innerHTML = `<span class="nk-ava" aria-hidden="true"><mf-spark size="30"></mf-spark></span><span class="nk-l">Чаты</span><i class="nk-dot" aria-hidden="true"></i>`;
  b.setAttribute('aria-label', 'Чаты с командой');
  b.addEventListener('click', () => openChats());
}
// The floating tooltip for charts: hover on a computer, a tap on a phone.
const ftip = document.createElement('div');
ftip.className = 'ftip'; ftip.setAttribute('role', 'tooltip');
document.body.appendChild(ftip);
let ftipT = null;
function showTip(el) {
  ftip.textContent = el.dataset.tip;
  ftip.classList.add('on');
  const r = el.getBoundingClientRect(), w = ftip.offsetWidth, h = ftip.offsetHeight;
  ftip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  ftip.style.top = `${Math.max(8, r.top - h - 8)}px`;
}
document.addEventListener('pointerover', (e) => { const t = e.target.closest?.('[data-tip]'); if (t && e.pointerType === 'mouse') showTip(t); });
document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && e.target.closest?.('[data-tip]') && !e.relatedTarget?.closest?.('[data-tip]')) ftip.classList.remove('on'); });
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t || e.pointerType === 'mouse') { if (e.pointerType !== 'mouse') ftip.classList.remove('on'); return; }
  showTip(t); clearTimeout(ftipT); ftipT = setTimeout(() => ftip.classList.remove('on'), 2500);
});
addEventListener('scroll', () => ftip.classList.remove('on'), true);

/* ================= Start ================= */
// Telegram's Back button (and Android's back) closes an open drawer instead of the Mini App.
if (inTG) try { tg.BackButton?.onClick(() => backOrClose()); } catch { /* old client */ }
// The calendar draws a week agenda on the phone and a month grid on wider screens.
window.matchMedia('(max-width:760px)').addEventListener?.('change', () => { if (['tasks/calendar', 'marketing/plan'].includes(S.route)) render({ calm:true }); });
import('/spark.js').catch(() => { /* the cat is optional */ });
// iOS gives an installed web app a layout height shorter than the screen (fixed layers stop above the
// bottom), so on an iPhone home-screen app the window takes its height from the real screen size.
function fitIOSApp() {
  if (!standalone() || !/iPhone/.test(navigator.userAgent)) return;
  const port = innerHeight >= innerWidth, a = Math.max(screen.height, screen.width), b = Math.min(screen.height, screen.width);
  document.documentElement.style.setProperty('--app-h', `${Math.max(innerHeight, port ? a : b)}px`);
  document.documentElement.classList.add('ios-app');
}
fitIOSApp();
addEventListener('resize', fitIOSApp);
// When the on-screen keyboard opens, the visible part of the screen (visualViewport) gets shorter while the
// page does not (iOS). The window is then sized and placed to that part: the input stays right above the keys.
function fitKeyboard() {
  const vv = window.visualViewport; if (!vv) return;
  const root = document.documentElement, full = root.clientHeight;
  const open = innerWidth <= 760 && full - vv.height > 120;
  root.classList.toggle('kb-open', open);
  if (open) { root.style.setProperty('--vv-h', `${vv.height}px`); root.style.setProperty('--vv-top', `${vv.offsetTop}px`); }
  const c = open ? $('#chatBody') : null; if (c && document.activeElement?.id === 'pmsg') c.scrollTop = c.scrollHeight;
}
window.visualViewport?.addEventListener('resize', fitKeyboard);
window.visualViewport?.addEventListener('scroll', fitKeyboard);
addEventListener('focusout', () => setTimeout(fitKeyboard, 120));
addEventListener('orientationchange', () => setTimeout(fitIOSApp, 300));
buildNav();
nekitFab();
setEye(S.money, false);
// Back from the Threads sign-in: Meta sends Kai to /app/?code=…&state=th_…; the code goes to the server once
// and leaves the address bar.
(() => {
  const q = new URLSearchParams(location.search), st = q.get('state') || '';
  if (!st.startsWith('th_')) return;
  const code = q.get('code'), err = q.get('error_description') || q.get('error');
  history.replaceState(null, '', `${location.pathname}#marketing/factory`);
  if (!code) { toast(err ? `Threads: ${err}` : 'Threads не вернул код входа', true); return; }
  act(() => api('/api/threads/callback', { method:'POST', body:{ code, state: st } }), 'Threads подключён', ['thr', 'factory']).then((ok) => { if (ok) { openDrawer({ type:'thr' }); renderDrawer(); } });
})();
setRoute(location.hash.slice(1) || 'home');
stream();
// The Входящие counter works on every page: the feed loads once at start, then with live events.
// On the first visit everything counts as already seen, so the counter starts at zero.
load(['inboxAll']).then(() => { if (!LS.get('mf_inbox_seen')) markInboxSeen(); inboxBadge(); });
load(['notif']).then(() => { if (!LS.get('mf_notif_seen')) { const top = notifs()[0]; LS.set('mf_notif_seen', String(top?.at || Date.now())); } topbar(); });
// The service worker makes the pult installable and carries push notifications (not inside Telegram).
swReady().catch(() => { /* no service workers here */ });
