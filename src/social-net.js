// @ts-check
// Страница одной соцсети во вкладке «Маркетинг» (Kai 9.12.2026): нажал карточку на Главной и видишь
// больше цифр этой сети за 30 дней. Только то, что отдаёт API; чего нет, того в ответе нет вовсе.
//  - Instagram: graph.instagram.com (подписчики, просмотры и вовлечённость итогом, охват по дням, пришли и
//    ушли подписчики, просмотры каждого поста за 30 дней);
//  - Threads: threads_insights (просмотры по дням, лайки, ответы, репосты, цитаты) и просмотры постов;
//  - YouTube: YouTube Analytics через Composio (по дням и по видео), названия видео через oEmbed;
//  - Telegram-канал: посты за 30 дней через telegram-mcp (просмотры, пересылки, реакции, комментарии);
//  - Реклама: Meta Ads через Composio, только чтение (по дням и по кампаниям).
// Ответ держится 6 часов в kv social_net_<сеть>; ошибка источника не роняет страницу, а уходит в журнал.
import { config } from './config.js';
import { addLog, kvGet, kvSet, now } from './db.js';
import { composioExec, composioReady } from './composio.js';
import { FRESH_MS, SOCIAL_DAYS, adAccount, defaultTg, igToken } from './social.js';

const DAY = 86400000;
export const NET_IDS = ['instagram', 'threads', 'youtube', 'telegram', 'ads'];
const NAMES = { instagram: 'Instagram', threads: 'Threads', youtube: 'YouTube', telegram: 'Telegram', ads: 'Реклама' };
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
// Meta отдаёт день как end_time = полночь следующего дня по тихоокеанскому времени.
const metaDay = (endTime) => ymd(Date.parse(endTime) - DAY);
const clip = (t, n = 120) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/** Параллельно, но не больше n запросов сразу. */
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all([...Array(Math.min(n, items.length))].map(async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
/** Плитка: только если число есть. */
const stat = (list, k, label, v, extra = {}) => { const n = num(v); if (n != null) list.push({ k, label, v: n, ...extra }); };
/** Строка вовлечённости: только известные числа. */
// Нули не показываются: «цитаты 0» только шум.
const engOf = (pairs) => pairs.filter(([, v]) => num(v)).map(([label, v]) => ({ label, v: num(v) }));
const top5 = (items) => items.filter((x) => x.v != null).sort((a, b) => b.v - a.v).slice(0, 5);

/* ---------- Instagram ---------- */
async function igApi(pathname, params, fetchFn) {
  const url = new URL(`https://graph.instagram.com${pathname}`);
  url.search = new URLSearchParams({ ...params, access_token: igToken() }).toString();
  const res = await fetchFn(url, { signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
}
async function instagram({ fetchFn, from, to, errors }) {
  if (!config.instagram?.token) return null;
  const range = { since: String(Math.floor(from / 1000)), until: String(Math.floor(to / 1000)) };
  const out = { stats: [], eng: [], charts: [], top: null };
  const [me, tot, fu, reach, media] = await Promise.all([
    igApi('/me', { fields: 'username,followers_count' }, fetchFn).catch((e) => { errors.push(`Instagram: ${e.message}`); return null; }),
    igApi('/me/insights', { metric: 'views,reach,likes,comments,shares,saves', period: 'day', metric_type: 'total_value', ...range }, fetchFn).catch((e) => { errors.push(`Instagram, итоги: ${e.message}`); return null; }),
    igApi('/me/insights', { metric: 'follows_and_unfollows', period: 'day', metric_type: 'total_value', breakdown: 'follow_type', ...range }, fetchFn).catch((e) => { errors.push(`Instagram, подписки: ${e.message}`); return null; }),
    igApi('/me/insights', { metric: 'reach', period: 'day', ...range }, fetchFn).catch((e) => { errors.push(`Instagram, охват по дням: ${e.message}`); return null; }),
    igApi('/me/media', { fields: 'id,caption,permalink,timestamp,like_count,comments_count', limit: '50' }, fetchFn).catch((e) => { errors.push(`Instagram, посты: ${e.message}`); return null; }),
  ]);
  const t = Object.fromEntries((tot?.data || []).map((m) => [m.name, m.total_value?.value]));
  const fr = fu?.data?.[0]?.total_value?.breakdowns?.[0]?.results || [];
  const came = num(fr.find((r) => r.dimension_values?.[0] === 'FOLLOWER')?.value), gone = num(fr.find((r) => r.dimension_values?.[0] === 'NON_FOLLOWER')?.value);
  stat(out.stats, 'followers', 'подписчики', me?.followers_count);
  stat(out.stats, 'views', 'просмотры', t.views);
  if (came != null && gone != null) stat(out.stats, 'delta', 'прирост подписчиков', came - gone, { sign: true, cap: `пришли ${came}, ушли ${gone}` });
  stat(out.stats, 'reach', 'охват', t.reach, { cap: 'разных людей' });
  out.eng = engOf([['лайки', t.likes], ['комментарии', t.comments], ['репосты', t.shares], ['сохранения', t.saves]]);
  const days = (reach?.data?.find((m) => m.name === 'reach')?.values || []).map((v) => ({ d: metaDay(v.end_time), v: num(v.value) ?? 0 }));
  if (days.length > 1) out.charts.push({ label: 'Охват по дням', days });
  const recent = (media?.data || []).filter((m) => Date.parse(m.timestamp) >= from);
  if (recent.length) {
    const rows = await pool(recent, 6, async (m) => {
      const base = { title: clip(m.caption) || 'Пост без подписи', url: m.permalink, at: m.timestamp };
      try {
        const d = await igApi(`/${m.id}/insights`, { metric: 'views,likes,comments,shares,saved' }, fetchFn);
        const v = Object.fromEntries((d.data || []).map((x) => [x.name, x.values?.[0]?.value]));
        return { ...base, v: num(v.views), sub: engOf([['лайки', v.likes], ['комментарии', v.comments], ['репосты', v.shares], ['сохранения', v.saved]]) };
      } catch { return { ...base, v: null }; }
    });
    const best = top5(rows);
    if (best.length) out.top = { label: 'Топ-5 постов за 30 дней', unit: 'просмотров', items: best };
  }
  return out;
}

/* ---------- Threads ---------- */
async function threads({ fetchFn, from, to, errors }) {
  if (!config.threads?.token) return null;
  const { currentToken, threadsApi } = await import('./threads.js');
  const token = currentToken();
  const api = (p, params) => threadsApi(p, { params, token, fetchFn });
  const range = { since: String(Math.floor(from / 1000)), until: String(Math.floor(to / 1000)) };
  const out = { stats: [], eng: [], charts: [], top: null };
  const [views, tot] = await Promise.all([
    api('/me/threads_insights', { metric: 'views', ...range }).catch((e) => { errors.push(`Threads, просмотры: ${e.message}`); return null; }),
    api('/me/threads_insights', { metric: 'likes,replies,reposts,quotes,followers_count', ...range }).catch((e) => { errors.push(`Threads, итоги: ${e.message}`); return null; }),
  ]);
  const t = Object.fromEntries((tot?.data || []).map((m) => [m.name, m.total_value?.value]));
  const vals = views?.data?.find((m) => m.name === 'views')?.values || [];
  stat(out.stats, 'followers', 'подписчики', t.followers_count);
  stat(out.stats, 'views', 'просмотры', vals.length ? vals.reduce((n, v) => n + (num(v.value) || 0), 0) : null);
  stat(out.stats, 'replies', 'ответы', t.replies);
  stat(out.stats, 'likes', 'лайки', t.likes);
  out.eng = engOf([['репосты', t.reposts], ['цитаты', t.quotes]]);
  const days = vals.map((v) => ({ d: metaDay(v.end_time), v: num(v.value) ?? 0 }));
  if (days.length > 1) out.charts.push({ label: 'Просмотры по дням', days });
  try {
    const posts = [];
    let after = '';
    for (let page = 0; page < 4; page++) {
      const d = await api('/me/threads', { fields: 'id,text,permalink,timestamp,media_type', limit: '50', ...range, ...(after ? { after } : {}) });
      posts.push(...(d.data || []));
      after = d.paging?.next ? d.paging?.cursors?.after || '' : '';
      if (!after) break;
    }
    const rows = await pool(posts.filter((p) => p.media_type !== 'REPOST_FACADE' && Date.parse(p.timestamp) >= from), 6, async (p) => {
      const base = { title: clip(p.text) || 'Пост без текста', url: p.permalink, at: p.timestamp };
      try {
        const d = await api(`/${p.id}/insights`, { metric: 'views,likes,replies,reposts,quotes' });
        const v = Object.fromEntries((d.data || []).map((x) => [x.name, x.values?.[0]?.value]));
        return { ...base, v: num(v.views), sub: engOf([['лайки', v.likes], ['ответы', v.replies], ['репосты', v.reposts]]) };
      } catch { return { ...base, v: null }; }
    });
    const best = top5(rows);
    if (best.length) out.top = { label: 'Топ-5 постов за 30 дней', unit: 'просмотров', items: best };
  } catch (e) { errors.push(`Threads, посты: ${e.message}`); }
  return out;
}

/* ---------- YouTube ---------- */
async function youtube({ fetchFn, from, to, errors, composio }) {
  const ch = config.social?.youtube;
  if (!ch || !composio) return null;
  const ids = ch.startsWith('UC') ? `channel==${ch}` : 'channel==MINE';
  const q = (args) => composio('YOUTUBE_QUERY_ANALYTICS', { ids, startDate: ymd(from), endDate: ymd(to), ...args });
  const out = { stats: [], eng: [], charts: [], top: null };
  const [byDay, byVideo] = await Promise.all([
    q({ metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost,likes,comments,shares', dimensions: 'day', sort: 'day' }).catch((e) => { errors.push(`YouTube Analytics: ${e.message}`); return null; }),
    q({ metrics: 'views,estimatedMinutesWatched,likes', dimensions: 'video', sort: '-views', maxResults: 5 }).catch((e) => { errors.push(`YouTube Analytics, видео: ${e.message}`); return null; }),
  ]);
  // Подписчики всего: с публичной страницы канала, уже снятые для Главной.
  const home = (kvGet('social_stats')?.nets || []).find((n) => n.id === 'youtube');
  stat(out.stats, 'followers', 'подписчики', home?.followers);
  if (byDay) {
    const rows = byDay.rows || [];
    const sum = (i) => rows.reduce((n, r) => n + (num(r[i]) || 0), 0);
    stat(out.stats, 'views', 'просмотры', sum(1));
    stat(out.stats, 'minutes', 'минуты просмотра', sum(2));
    const got = sum(3), lost = sum(4);
    stat(out.stats, 'delta', 'прирост подписчиков', got - lost, { sign: true, cap: `пришли ${got}, ушли ${lost}` });
    out.eng = engOf([['лайки', sum(5)], ['комментарии', sum(6)], ['репосты', sum(7)]]);
    if (rows.length > 1) out.charts.push({ label: 'Просмотры по дням', days: rows.map((r) => ({ d: String(r[0]), v: num(r[1]) ?? 0 })) });
  }
  const vids = (byVideo?.rows || []).filter((r) => r[0]);
  if (vids.length) {
    const items = await pool(vids, 5, async (r) => {
      const url = `https://www.youtube.com/watch?v=${encodeURIComponent(r[0])}`;
      let title = '';
      try {
        const res = await fetchFn(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(10000) });
        if (res.ok) title = (await res.json()).title || '';
      } catch { /* без названия */ }
      return { title: clip(title) || 'Видео', url, v: num(r[1]), sub: engOf([['минуты', r[2]], ['лайки', r[3]]]) };
    });
    out.top = { label: 'Топ-5 видео за 30 дней', unit: 'просмотров', items: top5(items) };
  }
  return out;
}

/* ---------- Telegram-канал ---------- */
async function telegram({ fetchFn, from, to, errors, tgFn }) {
  const ch = config.social?.channel;
  if (!ch) return null;
  const out = { stats: [], eng: [], charts: [], top: null };
  const tasks = [];
  if (config.botToken) {
    tasks.push((async () => {
      const res = await fetchFn(`https://api.telegram.org/bot${config.botToken}/getChatMemberCount?chat_id=${encodeURIComponent(`@${ch}`)}`, { signal: AbortSignal.timeout(15000) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.description || `HTTP ${res.status}`);
      return Number(data.result);
    })().catch((e) => { errors.push(`Telegram, подписчики: ${e.message}`); return null; }));
  } else tasks.push(Promise.resolve(null));
  tasks.push(tgFn ? tgFn('list_messages', { chat_id: ch, limit: 1000, from_date: ymd(from) }).catch((e) => { errors.push(`Telegram, посты: ${e.message}`); return null; }) : Promise.resolve(null));
  const [followers, r] = await Promise.all(tasks);
  stat(out.stats, 'followers', 'подписчики', followers);
  let rows = null;
  if (typeof r === 'string') { if (/no messages found/i.test(r)) rows = []; else errors.push(`Telegram, посты: ${r.slice(0, 200)}`); }
  else if (r) rows = Array.isArray(r.results) ? r.results : Array.isArray(r.messages) ? r.messages : null;
  if (rows) {
    // Альбом один пост: его части с одними просмотрами; текст и ссылка с первой части с текстом.
    const posts = new Map();
    for (const m of rows) {
      const v = num(m?.engagement?.views);
      if (v == null) continue;
      const key = m.grouped_id ? `g${m.grouped_id}` : `m${m.id}`;
      const p = posts.get(key) || { id: m.id, date: m.date, text: '', views: 0, forwards: 0, reactions: 0, comments: 0 };
      p.id = Math.min(p.id, m.id);
      p.text ||= m.text || '';
      p.views = Math.max(p.views, v);
      p.forwards = Math.max(p.forwards, num(m.engagement?.forwards) || 0);
      p.reactions = Math.max(p.reactions, num(m.engagement?.reactions) || 0);
      p.comments = Math.max(p.comments, num(m.comments) || 0);
      posts.set(key, p);
    }
    const list = [...posts.values()].filter((p) => Date.parse(p.date) >= from - DAY);
    const sum = (k) => list.reduce((n, p) => n + p[k], 0);
    const views = sum('views');
    stat(out.stats, 'views', 'просмотры постов', views);
    stat(out.stats, 'posts', 'постов вышло', list.length);
    if (list.length) stat(out.stats, 'avg', 'просмотров на пост', Math.round(views / list.length));
    out.eng = engOf([['пересылки', sum('forwards')], ['реакции', sum('reactions')], ['комментарии', sum('comments')]]);
    const byDay = new Map();
    for (let t = from; ymd(t) <= ymd(to); t += DAY) byDay.set(ymd(t), 0);
    for (const p of list) { const d = ymd(Date.parse(p.date)); if (byDay.has(d)) byDay.set(d, byDay.get(d) + p.views); }
    if (list.length) out.charts.push({ label: 'Просмотры постов по дню выхода', days: [...byDay].map(([d, v]) => ({ d, v })) });
    const best = top5(list.map((p) => ({ title: clip(p.text) || 'Пост без текста', url: `https://t.me/${ch}/${p.id}`, at: p.date, v: p.views, sub: engOf([['пересылки', p.forwards], ['реакции', p.reactions], ['комментарии', p.comments]]).filter((x) => x.v) })));
    if (best.length) out.top = { label: 'Топ-5 постов за 30 дней', unit: 'просмотров', items: best };
  }
  return out;
}

/* ---------- Реклама Meta (только чтение) ---------- */
const leadsOf = (actions) => num((actions || []).find((a) => a.action_type === 'lead')?.value);
async function ads({ from, to, errors, composio }) {
  const out = { stats: [], eng: [], charts: [], top: null, currency: '' };
  let days = null, camps = null;
  if (composio) {
    try {
      const account = await adAccount(composio);
      const time_range = { since: ymd(from), until: ymd(to) };
      [days, camps] = await Promise.all([
        composio('METAADS_GET_INSIGHTS', { object_id: account, level: 'account', fields: ['impressions', 'inline_link_clicks', 'spend', 'actions', 'account_currency'], time_range, time_increment: 1, limit: 100 })
          .then((d) => d?.data || [], (e) => { errors.push(`Meta Ads, по дням: ${e.message}`); return null; }),
        composio('METAADS_GET_INSIGHTS', { object_id: account, level: 'campaign', fields: ['campaign_name', 'campaign_id', 'impressions', 'inline_link_clicks', 'spend', 'actions', 'account_currency'], time_range, limit: 50 })
          .then((d) => d?.data || [], (e) => { errors.push(`Meta Ads, кампании: ${e.message}`); return null; }),
      ]);
      out.account = account.replace(/^act_/, '');
    } catch (e) { errors.push(`Meta Ads: ${e.message}`); }
  }
  // Запасной путь: дни, уже записанные в mkt_ads (снимок Главной и ручные дни таргетолога).
  let rows;
  if (days) {
    const by = new Map(days.map((r) => [r.date_start, r]));
    rows = [];
    for (let t = from; ymd(t) <= ymd(to); t += DAY) {
      const r = by.get(ymd(t));
      rows.push({ d: ymd(t), impressions: num(r?.impressions) || 0, clicks: num(r?.inline_link_clicks) || 0, spend: num(r?.spend) || 0, leads: leadsOf(r?.actions) || 0 });
    }
    out.currency = days.find((r) => r.account_currency)?.account_currency || camps?.find((r) => r.account_currency)?.account_currency || '';
  } else {
    const kept = kvGet('mkt_ads', {});
    rows = Object.entries(kept).filter(([d]) => d >= ymd(from) && d <= ymd(to)).sort().map(([d, r]) => ({ d, impressions: r.impressions || 0, clicks: r.clicks || 0, spend: r.spend, leads: null, currency: r.currency || '' }));
    const cur = [...new Set(rows.filter((r) => r.spend != null).map((r) => r.currency))];
    out.currency = cur.length === 1 ? cur[0] : '';
    if (cur.length !== 1) rows.forEach((r) => { r.spend = null; });
  }
  if (!rows.length) return out;
  const sum = (k) => (rows.some((r) => r[k] != null) ? rows.reduce((n, r) => n + (r[k] || 0), 0) : null);
  const imp = sum('impressions'), clicks = sum('clicks'), spend = sum('spend'), leads = days ? sum('leads') : null;
  stat(out.stats, 'impressions', 'показы', imp);
  stat(out.stats, 'clicks', 'переходы', clicks);
  stat(out.stats, 'spend', 'расход', spend, { money: true });
  if (spend != null && clicks) stat(out.stats, 'cpc', 'цена перехода', Math.round(spend / clicks), { money: true });
  const eng = [];
  if (leads) eng.push(['заявки', leads]);
  if (leads && spend != null) eng.push(['цена заявки', Math.round(spend / leads)]);
  if (imp && clicks != null) eng.push(['CTR, %', Math.round((clicks / imp) * 1000) / 10]);
  out.eng = engOf(eng);
  out.charts.push({ label: 'Переходы по дням', days: rows.map((r) => ({ d: r.d, v: r.clicks })) });
  if (spend != null) out.charts.push({ label: 'Цена перехода по дням', money: true, days: rows.map((r) => ({ d: r.d, v: r.clicks ? Math.round(r.spend / r.clicks) : 0 })) });
  if (camps?.length) {
    const items = camps.map((c) => {
      const cl = num(c.inline_link_clicks), sp = num(c.spend), ld = leadsOf(c.actions);
      return { title: clip(c.campaign_name, 90) || 'Кампания', v: sp, money: true, sub: engOf([['показы', c.impressions], ['переходы', cl], ['заявки', ld], ...(sp != null && cl ? [['цена перехода', Math.round(sp / cl)]] : [])]) };
    });
    out.top = { label: 'Кампании за 30 дней', unit: 'расход', items: top5(items) };
  }
  return out;
}

const SOURCES = { instagram, threads, youtube, telegram, ads };
/** Какие источники нужны сети: снимок годится, только если они не менялись. */
export function netSourcesKey(net) {
  const on = (k, v) => (v ? k : '');
  return [on('ig', config.instagram?.token), on('th', config.threads?.token), on('yt', config.social?.youtube), on('tg', config.social?.channel), on('tgv', config.tg?.enabled), on('cz', composioReady())].filter(Boolean).join(',') + `:${net}`;
}

/** Свежие цифры одной сети за 30 дней. Пустых разделов в ответе нет. */
export async function collectNet(net, { at = now(), fetchFn = fetch, composio = composioReady() ? composioExec : null, tgFn = defaultTg() } = {}) {
  if (!SOURCES[net]) throw new Error('Такой соцсети нет');
  const errors = [];
  const from = at - (SOCIAL_DAYS - 1) * DAY;
  let r = null;
  try { r = await SOURCES[net]({ fetchFn, from, to: at, errors, composio, tgFn }); } catch (e) { errors.push(e.message); }
  if (errors.length) addLog('warn', `Соцсеть ${NAMES[net]}: ${errors.slice(0, 6).join('; ')}`);
  const out = { net, name: NAMES[net], at, days: SOCIAL_DAYS, sources: netSourcesKey(net), stats: r?.stats || [], eng: r?.eng || [], charts: (r?.charts || []).filter((c) => c.days?.length > 1) };
  if (r?.top?.items?.length) out.top = r.top;
  if (r?.currency) out.currency = r.currency;
  if (r?.account) out.account = r.account;
  // Сбой источника не кэшируется на 6 часов: следующий заход попробует снова.
  if (errors.length) out.partial = true;
  return out;
}

const pending = new Map();
/** Цифры сети для пульта: из kv, если им меньше 6 часов (неполные держатся 30 минут), иначе заново. */
export async function socialNet(net, { fresh = false, fetchFn = fetch } = {}) {
  if (!SOURCES[net]) throw new Error('Такой соцсети нет');
  const kept = kvGet(`social_net_${net}`);
  const ttl = kept?.partial ? 30 * 60000 : FRESH_MS;
  if (!fresh && kept && now() - kept.at < ttl && kept.sources === netSourcesKey(net)) return kept;
  if (!pending.has(net)) {
    pending.set(net, collectNet(net, { fetchFn }).then((s) => {
      // Совсем пустой ответ при прежнем полном снимке не затирает его: показываем прежние цифры.
      if (!s.stats.length && kept?.stats?.length) return kept;
      kvSet(`social_net_${net}`, s);
      return s;
    }).finally(() => pending.delete(net)));
  }
  return pending.get(net);
}
