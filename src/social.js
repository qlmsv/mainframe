// @ts-check
// Главная пульта (Kai 7.12.2026): подписчики и просмотры по всем соцсетям, показы и переходы рекламы.
//
// Соцсети берутся из REST API Metricool без агентов: METRICOOL_TOKEN (Metricool → Настройки → API,
// тариф Advanced), METRICOOL_USER_ID и METRICOOL_BLOG_ID (видны в адресе любой страницы Metricool).
// Агентам Metricool запрещён (Kai 6.12), сюда ходит только сам сервер. Telegram-канал считается через
// Bot API (SOCIAL_TG_CHANNEL). Показы и переходы рекламы вносит таргетолог инструментом mkt_ads_day.
// Считается только по запросу пульта, без фоновых таймеров и без Мака; ответ держится 6 часов в kv.
import { config } from './config.js';
import { addLog, kvGet, kvSet, now } from './db.js';

const API = 'https://app.metricool.com/api';
const DAY = 86400000;
export const FRESH_MS = 6 * 3600000;
export const SOCIAL_DAYS = 30;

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

/** Свежий снимок по всем сетям. Нет токена Metricool: сети с прочерком и пометкой, почему. */
export async function collect({ at = now(), fetchFn = fetch } = {}) {
  const errors = [];
  const from = at - (SOCIAL_DAYS - 1) * DAY;
  const opt = { ...config.metricool, from, to: at, tz: process.env.TZ || 'UTC', fetchFn };
  const nets = metricoolReady()
    ? await Promise.all(NETS.map((n) => netStats(n, opt, errors)))
    : NETS.map((n) => ({ id: n.id, name: n.name, followers: null, views: null }));
  const tg = await telegramStats(fetchFn);
  if (tg) nets.push(tg);
  if (errors.length) addLog('warn', `Соцсети, Metricool: ${errors.slice(0, 8).join('; ')}`);
  const known = (k) => nets.filter((n) => n[k] != null);
  return {
    at, days: SOCIAL_DAYS, nets,
    followers: known('followers').length ? known('followers').reduce((s, n) => s + n.followers, 0) : null,
    views: known('views').length ? known('views').reduce((s, n) => s + n.views, 0) : null,
    source: metricoolReady() ? 'metricool' : 'none',
    missing: metricoolReady() ? null : 'Нет METRICOOL_TOKEN: в Metricool → Настройки → API (тариф Advanced)',
  };
}

let pending = null;
/** Снимок для пульта: из kv, если ему меньше 6 часов, иначе собирается заново (один запрос за раз). */
export async function socialStats({ fresh = false, fetchFn = fetch } = {}) {
  const kept = kvGet('social_stats');
  if (!fresh && kept && now() - kept.at < FRESH_MS && kept.source === (metricoolReady() ? 'metricool' : 'none')) return kept;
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
