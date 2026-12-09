// @ts-check
// Главная пульта (Kai 7.12.2026): подписчики и просмотры по всем соцсетям, показы и переходы рекламы.
//
// Соцсети сервер берёт сам, без агентов и без Metricool (Kai 9.12: ключа Metricool нет):
//  - Instagram: API Instagram Login по IG_ACCESS_TOKEN (токен на 60 дней, раз в неделю продлевается, свежий в kv ig_token);
//  - Threads: threads_insights по токену из src/threads.js;
//  - YouTube: публичная страница канала (SOCIAL_YOUTUBE: id канала или @ник);
//  - Telegram-канал: Bot API (SOCIAL_TG_CHANNEL).
// TikTok и Facebook без входа числа не отдают ни запросу, ни браузеру без экрана (проверено 9.12): они
// появятся, только если когда-нибудь будет METRICOOL_TOKEN, им дополняются цифры, которых нет напрямую.
// Показы и переходы рекламы вносит таргетолог инструментом mkt_ads_day.
// Считается только по запросу пульта, без фоновых таймеров и без Мака; ответ держится 6 часов в kv.
import { createHash } from 'node:crypto';
import { config } from './config.js';
import { addLog, kvGet, kvSet, now } from './db.js';
import { registerSecretLiterals } from './secrets.js';

const API = 'https://app.metricool.com/api';
const IG = 'https://graph.instagram.com';
const DAY = 86400000;
export const FRESH_MS = 6 * 3600000;
export const SOCIAL_DAYS = 30;
const IG_REFRESH_MS = 7 * DAY;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Каждая цифра: несколько вариантов запроса, берётся первый, где нашлись числа. Имена метрик из
// справочника Metricool (Data Studio и его MCP); last = последнее значение, иначе сумма за период.
/** @typedef {{ metric: string, subject?: string, stats?: boolean, postsType?: string }} Ask */
/** @type {{ id: string, name: string, followers: Ask[], views: Ask[] }[]} */
export const NETS = [
  { id: 'instagram', name: 'Instagram', followers: [{ metric: 'followers', subject: 'account' }], views: [{ metric: 'views', subject: 'account' }, { metric: 'impressions', subject: 'account' }] },
  { id: 'threads', name: 'Threads', followers: [{ metric: 'followers_count', subject: 'account' }], views: [{ metric: 'views', subject: 'account' }, { metric: 'views', subject: 'posts' }] },
  { id: 'tiktok', name: 'TikTok', followers: [{ metric: 'followers_count', subject: 'account' }], views: [{ metric: 'video_views', subject: 'account' }] },
  { id: 'youtube', name: 'YouTube', followers: [{ metric: 'yttotalSubscribers', stats: true }], views: [{ metric: 'ytviews', stats: true }, { metric: 'views', postsType: 'publishedInRange' }] },
  { id: 'facebook', name: 'Facebook', followers: [{ metric: 'pageFollows', subject: 'account' }], views: [{ metric: 'pageViews', subject: 'account' }, { metric: 'pageImpressions', subject: 'account' }] },
];

const ymd = (t) => new Date(t).toISOString().slice(0, 10);

/** Все пары (время, число) из ответа Metricool, какой бы формы он ни был. */
export function points(body) {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) {
      // Старый формат stats/timeline: [[дата, значение], ...]
      if (x.length === 2 && (typeof x[0] === 'string' || typeof x[0] === 'number') && x[1] !== null && x[1] !== '' && Number.isFinite(Number(x[1])) && !Array.isArray(x[1])) {
        out.push({ at: String(x[0]), v: Number(x[1]) });
        return;
      }
      x.forEach(walk);
    } else if (x && typeof x === 'object') {
      if ('value' in x && x.value !== null && x.value !== '' && Number.isFinite(Number(x.value))) {
        out.push({ at: String(x.dateTime ?? x.date ?? x.day ?? ''), v: Number(x.value) });
        return;
      }
      Object.values(x).forEach(walk);
    }
  };
  walk(body);
  return out;
}
export const lastOf = (ps) => ps.length ? [...ps].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).at(-1).v : null;
export const sumOf = (ps) => ps.length ? ps.reduce((s, p) => s + p.v, 0) : null;

/** Адрес запроса для одной метрики сети за период. */
export function askUrl(net, ask, { userId, blogId, from, to, tz = 'UTC' }) {
  if (ask.stats) {
    const q = new URLSearchParams({ start: ymd(from).replace(/-/g, ''), end: ymd(to).replace(/-/g, ''), userId, blogId, integrationSource: 'MCP' });
    return `${API}/stats/timeline/${ask.metric}?${q}`;
  }
  const q = new URLSearchParams({ blogId, userId, integrationSource: 'MCP', from: `${ymd(from)}T00:00:00`, to: `${ymd(to)}T23:59:59`, timezone: tz, metric: ask.metric, network: net });
  if (ask.subject) q.set('subject', ask.subject);
  if (ask.postsType) q.set('postsType', ask.postsType);
  return `${API}/v2/analytics/timelines?${q}`;
}

async function getJson(url, token, fetchFn) {
  const res = await fetchFn(url, { headers: { 'X-Mc-Auth': token, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Подписчики и просмотры одной сети: первая метрика с числами; ошибки копятся для журнала. */
async function netStats(net, opt, errors) {
  const pick = async (asks, fold) => {
    for (const ask of asks) {
      try {
        const v = fold(points(await getJson(askUrl(net.id, ask, opt), opt.token, opt.fetchFn)));
        if (v != null) return v;
      } catch (e) { errors.push(`${net.name} ${ask.metric}: ${e.message}`); }
    }
    return null;
  };
  const [followers, views] = await Promise.all([pick(net.followers, lastOf), pick(net.views, sumOf)]);
  return { id: net.id, name: net.name, followers, views: views == null ? null : Math.round(views) };
}

/** «133 subscribers», «1.2K», «12,5 тыс.», «1,234» → число. */
export function parseCount(raw) {
  const m = String(raw ?? '').replace(/\u00a0/g, ' ').match(/(\d[\d\s.,]*)\s*(K|M|B|тыс\.?|млн)?/i);
  if (!m) return null;
  const suffix = (m[2] || '').toLowerCase();
  let digits = m[1].trim().replace(/\s/g, '');
  if (suffix) digits = digits.replace(',', '.');
  else digits = digits.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  const mul = suffix.startsWith('k') || suffix.startsWith('тыс') ? 1e3 : suffix.startsWith('m') || suffix.startsWith('млн') ? 1e6 : suffix.startsWith('b') ? 1e9 : 1;
  return Math.round(n * mul);
}

/** Подписчики из HTML публичной страницы YouTube-канала. */
export const scrape = {
  youtube(html) {
    const m = html.match(/"subscriberCountText":\s*(?:\{"simpleText":)?"([^"]+)"/) || html.match(/"subscriberCountText":\{[^}]*?"content":"([^"]+)"/) || html.match(/([\d.,]+\s*[KMB]?)\s*subscribers/i);
    return m ? parseCount(m[1]) : null;
  },
};

const fingerprint = (t) => createHash('sha256').update(String(t)).digest('hex').slice(0, 16);
/** Токен Instagram: продлённый из kv, пока в .env тот же исходный токен. */
export function igToken(envToken = config.instagram?.token) {
  if (!envToken) return '';
  const kept = kvGet('ig_token');
  return kept?.from === fingerprint(envToken) && kept.token ? kept.token : envToken;
}
async function igApi(pathname, params, fetchFn) {
  const url = new URL(pathname.startsWith('http') ? pathname : `${IG}${pathname}`);
  url.search = new URLSearchParams({ ...params, access_token: igToken() }).toString();
  const res = await fetchFn(url, { signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
}
// Долгий токен Instagram живёт 60 дней; продлевается, когда ему больше суток, держим раз в неделю.
async function refreshIg(fetchFn, errors) {
  const envToken = config.instagram?.token;
  const kept = kvGet('ig_token');
  if (kept?.from === fingerprint(envToken) && now() - (kept.at || 0) < IG_REFRESH_MS) return;
  try {
    const data = await igApi('/refresh_access_token', { grant_type: 'ig_refresh_token' }, fetchFn);
    if (!data.access_token) return;
    registerSecretLiterals(data.access_token);
    kvSet('ig_token', { from: fingerprint(envToken), token: data.access_token, at: now(), expires_at: now() + Number(data.expires_in || 0) * 1000 });
  } catch (e) { errors.push(`Instagram, продление токена: ${e.message}`); }
}

const blank = (id, name) => ({ id, name, followers: null, views: null });
const numOr = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Один источник одной сети: ошибка не роняет остальные, а копится для журнала. */
const SOURCES = {
  async instagram({ fetchFn, from, to, errors }) {
    if (!config.instagram?.token) return null;
    await refreshIg(fetchFn, errors);
    const out = blank('instagram', 'Instagram');
    try { out.followers = numOr((await igApi('/me', { fields: 'username,followers_count' }, fetchFn)).followers_count); } catch (e) { errors.push(`Instagram: ${e.message}`); }
    try {
      const d = await igApi('/me/insights', { metric: 'views', period: 'day', metric_type: 'total_value', since: String(Math.floor(from / 1000)), until: String(Math.floor(to / 1000)) }, fetchFn);
      out.views = numOr(d.data?.find((x) => x.name === 'views')?.total_value?.value);
    } catch (e) { errors.push(`Instagram, просмотры: ${e.message}`); }
    return out;
  },
  async threads({ fetchFn, from, to, errors }) {
    if (!config.threads?.token) return null;
    const out = blank('threads', 'Threads');
    // threads.js тянет диспетчер входящих: статический импорт отсюда даёт круг при загрузке бота.
    const { currentToken, threadsApi } = await import('./threads.js');
    const token = currentToken();
    try {
      const d = await threadsApi('/me/threads_insights', { params: { metric: 'followers_count' }, token, fetchFn });
      out.followers = numOr(d.data?.find((x) => x.name === 'followers_count')?.total_value?.value);
    } catch (e) { errors.push(`Threads: ${e.message}`); }
    try {
      const d = await threadsApi('/me/threads_insights', { params: { metric: 'views', since: String(Math.floor(from / 1000)), until: String(Math.floor(to / 1000)) }, token, fetchFn });
      const m = d.data?.find((x) => x.name === 'views');
      out.views = m?.values?.length ? m.values.reduce((n, v) => n + (Number(v.value) || 0), 0) : numOr(m?.total_value?.value);
    } catch (e) { errors.push(`Threads, просмотры: ${e.message}`); }
    return out;
  },
  async youtube({ fetchFn, errors }) {
    const ch = config.social?.youtube;
    if (!ch) return null;
    const out = blank('youtube', 'YouTube');
    const url = ch.startsWith('@') ? `https://www.youtube.com/${encodeURI(ch)}/about` : `https://www.youtube.com/channel/${encodeURIComponent(ch)}/about`;
    try {
      const res = await fetchFn(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      out.followers = scrape.youtube(await res.text());
      if (out.followers == null) errors.push('YouTube: число подписчиков на странице не найдено');
    } catch (e) { errors.push(`YouTube: ${e.message}`); }
    return out;
  },
};

/** Подписчики Telegram-канала через Bot API; просмотров канала Bot API не даёт. */
async function telegramStats(fetchFn) {
  const ch = config.social?.channel, token = config.botToken;
  if (!ch || !token) return null;
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/getChatMemberCount?chat_id=${encodeURIComponent(`@${ch}`)}`, { signal: AbortSignal.timeout(15000) });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || `HTTP ${res.status}`);
    return { id: 'telegram', name: 'Telegram', followers: Number(data.result), views: null };
  } catch (e) {
    addLog('warn', `Соцсети: Telegram-канал @${ch}: ${e.message}`);
    return { id: 'telegram', name: 'Telegram', followers: null, views: null };
  }
}

export const metricoolReady = () => Boolean(config.metricool?.token && config.metricool.userId && config.metricool.blogId);

/** Какие источники настроены: снимок из kv годится, только если этот набор не менялся. */
export function sourcesKey() {
  const on = (k, v) => (v ? k : '');
  return [on('ig', config.instagram?.token), on('th', config.threads?.token), on('yt', config.social?.youtube), on('tg', config.social?.channel), on('mc', metricoolReady())].filter(Boolean).join(',');
}

/** Свежий снимок по всем сетям, у которых есть источник. */
export async function collect({ at = now(), fetchFn = fetch } = {}) {
  const errors = [];
  const from = at - (SOCIAL_DAYS - 1) * DAY;
  const ctx = { fetchFn, from, to: at, errors };
  const direct = new Map();
  await Promise.all(NETS.map(async (n) => { const r = await SOURCES[n.id]?.(ctx); if (r) direct.set(n.id, r); }));
  if (metricoolReady()) {
    const opt = { ...config.metricool, from, to: at, tz: process.env.TZ || 'UTC', fetchFn };
    await Promise.all(NETS.map(async (n) => {
      const d = direct.get(n.id);
      if (d && d.followers != null && d.views != null) return;
      const m = await netStats(n, opt, errors);
      direct.set(n.id, { ...m, followers: d?.followers ?? m.followers, views: d?.views ?? m.views });
    }));
  }
  const nets = NETS.filter((n) => direct.has(n.id)).map((n) => /** @type {any} */ (direct.get(n.id)));
  const tg = await telegramStats(fetchFn);
  if (tg) nets.push(tg);
  if (errors.length) addLog('warn', `Соцсети: ${errors.slice(0, 8).join('; ')}`);
  const known = (k) => nets.filter((n) => n[k] != null);
  return {
    at, days: SOCIAL_DAYS, nets,
    followers: known('followers').length ? known('followers').reduce((s, n) => s + n.followers, 0) : null,
    views: known('views').length ? known('views').reduce((s, n) => s + n.views, 0) : null,
    source: metricoolReady() ? 'direct+metricool' : 'direct',
    sources: sourcesKey(),
    missing: nets.length ? null : 'не заданы токены и адреса соцсетей (IG_ACCESS_TOKEN, THREADS_ACCESS_TOKEN, SOCIAL_YOUTUBE, SOCIAL_TG_CHANNEL)',
  };
}

let pending = null;
/** Снимок для пульта: из kv, если ему меньше 6 часов, иначе собирается заново (один запрос за раз). */
export async function socialStats({ fresh = false, fetchFn = fetch } = {}) {
  const kept = kvGet('social_stats');
  if (!fresh && kept && now() - kept.at < FRESH_MS && kept.sources === sourcesKey()) return kept;
  pending ??= collect({ fetchFn }).then((s) => { kvSet('social_stats', s); return s; }).finally(() => { pending = null; });
  return pending;
}

/* ---------- Реклама: показы и переходы по дням, вносит таргетолог ---------- */

/** Записать день рекламы (повтор за тот же день заменяет цифры). */
export function setAdsDay({ day, impressions, clicks, spend = null, currency = '', source = '' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) throw new Error('day: ГГГГ-ММ-ДД');
  const n = (v) => (v == null ? null : Math.max(0, Math.round(Number(v)) || 0));
  const days = { ...kvGet('mkt_ads', {}) };
  days[day] = { impressions: n(impressions), clicks: n(clicks), spend: spend == null ? null : Math.max(0, Number(spend) || 0), currency: String(currency || '').toUpperCase().slice(0, 3), source: String(source || '').slice(0, 60), at: now() };
  // Храним 120 дней: на Главной нужно 30.
  const keep = Object.keys(days).sort().slice(-120);
  kvSet('mkt_ads', Object.fromEntries(keep.map((k) => [k, days[k]])));
  return days[day];
}

/** Сумма за последние days дней, включая сегодня; null, если за период не внесено ни одного дня. */
export function adsTotals({ days = SOCIAL_DAYS, at = now() } = {}) {
  const all = kvGet('mkt_ads', {});
  const from = ymd(at - (days - 1) * DAY), to = ymd(at);
  const rows = Object.entries(all).filter(([d]) => d >= from && d <= to).map(([, r]) => r);
  if (!rows.length) return { days, filled: 0, impressions: null, clicks: null, last: null };
  const sum = (k) => rows.some((r) => r[k] != null) ? rows.reduce((s, r) => s + (r[k] || 0), 0) : null;
  return { days, filled: rows.length, impressions: sum('impressions'), clicks: sum('clicks'), last: Object.keys(all).filter((d) => d <= to).sort().at(-1) || null };
}
