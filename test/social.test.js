import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Главная: подписчики и просмотры соцсетей напрямую (Instagram, Threads, YouTube, Telegram), Metricool запасной,
// показы и переходы рекламы по дням.
const { config } = await import('../src/config.js');
const { kvGet } = await import('../src/db.js');
const s = await import('../src/social.js');
const noDirect = () => { config.instagram = { token: '' }; config.threads = { token: '' }; config.social = { channel: '', youtube: '' }; config.composio = { key: '' }; };

test('points: читает и v2 timelines, и старый stats/timeline', () => {
  const v2 = { data: [{ metric: 'followers', values: [{ dateTime: '2026-12-02T00:00:00', value: 158 }, { dateTime: '2026-12-05T00:00:00', value: '181' }, { dateTime: '2026-12-06T00:00:00', value: null }] }] };
  assert.deepEqual(s.points(v2).map((p) => p.v), [158, 181]);
  assert.equal(s.lastOf(s.points(v2)), 181);
  assert.equal(s.sumOf(s.points([['20261201', '669'], ['20261202', 977]])), 1646);
  assert.equal(s.lastOf(s.points({ data: [] })), null);
});

test('ничего не настроено: сетей нет, понятная причина, в сеть не ходит', async () => {
  noDirect();
  config.metricool = { token: '', userId: '', blogId: '' };
  const r = await s.collect({ fetchFn: async () => { throw new Error('не должен ходить в сеть'); } });
  assert.equal(r.source, 'direct');
  assert.deepEqual(r.nets, []);
  assert.equal(r.followers, null);
  assert.match(r.missing, /IG_ACCESS_TOKEN/);
});

test('parseCount: разные записи чисел', () => {
  assert.equal(s.parseCount('133 subscribers'), 133);
  assert.equal(s.parseCount('54,674 views'), 54674);
  assert.equal(s.parseCount('1.2K'), 1200);
  assert.equal(s.parseCount('3.4M subscribers'), 3400000);
  assert.equal(s.parseCount('12,5 тыс.'), 12500);
  assert.equal(s.parseCount('нет'), null);
  assert.equal(s.scrape.youtube('..."subscriberCountText":"133 subscribers","viewCountText":"54,674 views"...'), 133);
  assert.equal(s.scrape.youtube('..."subscriberCountText":{"simpleText":"1.5K subscribers"}'), 1500);
});

test('напрямую: Instagram и Threads по API, YouTube по странице; ошибка одной цифры не роняет остальное', async () => {
  config.metricool = { token: '', userId: '', blogId: '' };
  config.instagram = { token: 'ig-env-token-1' };
  config.threads = { token: 'th-env-token-1' };
  config.social = { channel: '', youtube: 'UCabc' };
  config.composio = { key: '' };
  const seen = [];
  const fetchFn = async (url) => {
    const u = new URL(String(url));
    seen.push(u);
    const json = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (u.host === 'graph.instagram.com' && u.pathname === '/refresh_access_token') return json({ access_token: 'ig-fresh-token-2', expires_in: 5184000 });
    if (u.host === 'graph.instagram.com' && u.pathname === '/me') return json({ username: 'x', followers_count: 186, id: '1' });
    if (u.host === 'graph.instagram.com' && u.pathname === '/me/insights') return json({ error: { message: 'нет прав на просмотры' } }, 400);
    if (u.host === 'graph.threads.net' && u.searchParams.get('metric') === 'followers_count') return json({ data: [{ name: 'followers_count', total_value: { value: 293 } }] });
    if (u.host === 'graph.threads.net' && u.searchParams.get('metric') === 'views') return json({ data: [{ name: 'views', values: [{ value: 304, end_time: '2026-12-07T08:00:00+0000' }, { value: 96, end_time: '2026-12-08T08:00:00+0000' }] }] });
    if (u.host === 'www.youtube.com') return new Response('<script>var x={"subscriberCountText":"133 subscribers"}</script>', { status: 200 });
    return json({}, 404);
  };
  const r = await s.collect({ fetchFn });
  const by = Object.fromEntries(r.nets.map((n) => [n.id, n]));
  assert.deepEqual(r.nets.map((n) => n.id), ['instagram', 'threads', 'youtube']);
  assert.deepEqual([by.instagram.followers, by.instagram.views], [186, null]);
  assert.deepEqual([by.threads.followers, by.threads.views], [293, 400]);
  assert.deepEqual([by.youtube.followers, by.youtube.views, by.youtube.viewsTotal], [133, null, null]);
  assert.equal(r.followers, 186 + 293 + 133);
  assert.equal(r.views, 400);
  assert.equal(r.missing, null);
  assert.ok(seen.find((u) => u.pathname === '/me/insights').searchParams.get('since'));
  // Продлённый токен Instagram хранится и дальше идёт в запросы.
  assert.equal(s.igToken(), 'ig-fresh-token-2');
  assert.equal(kvGet('ig_token').token, 'ig-fresh-token-2');
  seen.length = 0;
  await s.collect({ fetchFn });
  assert.ok(!seen.some((u) => u.pathname === '/refresh_access_token'), 'неделю не продлевает');
  assert.equal(seen.find((u) => u.pathname === '/me').searchParams.get('access_token'), 'ig-fresh-token-2');
  // Новый токен в .env заменяет продлённый.
  config.instagram = { token: 'ig-env-token-3' };
  assert.equal(s.igToken(), 'ig-env-token-3');
});

test('Metricool запасной: подписчики последним значением, просмотры суммой, запасная метрика и ошибки не роняют', async () => {
  noDirect();
  config.metricool = { token: 'tok-123', userId: '42', blogId: '7' };
  const seen = [];
  const series = (...vals) => ({ data: [{ values: vals.map((value, i) => ({ dateTime: `2026-12-0${i + 1}T00:00:00`, value })) }] });
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    seen.push({ path: u.pathname, metric: u.searchParams.get('metric'), net: u.searchParams.get('network'), auth: init?.headers?.['X-Mc-Auth'] });
    const key = u.pathname.startsWith('/api/stats/') ? u.pathname.split('/').pop() : `${u.searchParams.get('network')}:${u.searchParams.get('metric')}:${u.searchParams.get('subject') || ''}`;
    const routes = {
      'instagram:followers:account': series(170, 181),
      'instagram:views:account': series(1000, 2000),
      'threads:followers_count:account': series(50),
      'threads:views:account': { data: [] }, // пусто: берётся запасная метрика по постам
      'threads:views:posts': series(300),
      'tiktok:followers_count:account': series(10),
      'tiktok:video_views:account': series(5, 5),
      yttotalSubscribers: [['20261201', 120], ['20261206', 132]],
      ytviews: [['20261201', 600], ['20261202', 400]],
    };
    if (!routes[key]) return new Response('{}', { status: 403 });
    return new Response(JSON.stringify(routes[key]), { status: 200 });
  };
  const r = await s.collect({ fetchFn });
  const by = Object.fromEntries(r.nets.map((n) => [n.id, n]));
  assert.deepEqual([by.instagram.followers, by.instagram.views], [181, 3000]);
  assert.deepEqual([by.threads.followers, by.threads.views], [50, 300]);
  assert.deepEqual([by.youtube.followers, by.youtube.views], [132, 1000]);
  assert.ok(!by.facebook, 'сеть без единой цифры не показывается');
  assert.equal(r.followers, 181 + 50 + 10 + 132);
  assert.equal(r.views, 3000 + 300 + 10 + 1000);
  assert.equal(r.source, 'direct+metricool');
  assert.ok(seen.every((x) => x.auth === 'tok-123'));
  const ig = seen.find((x) => x.metric === 'followers');
  assert.equal(ig.path, '/api/v2/analytics/timelines');
});

test('socialStats держит снимок 6 часов и собирает один раз на параллельные запросы', async () => {
  noDirect();
  config.metricool = { token: '', userId: '', blogId: '' };
  const a = await s.socialStats({ fresh: true });
  const [b, c] = await Promise.all([s.socialStats(), s.socialStats()]);
  assert.equal(b.at, a.at);
  assert.equal(c.at, a.at);
  assert.equal(kvGet('social_stats').at, a.at);
});

test('реклама: день заменяется, сумма за 30 дней, старое не попадает', () => {
  const at = Date.parse('2026-12-07T12:00:00Z');
  assert.equal(s.adsTotals({ at }).impressions, null);
  s.setAdsDay({ day: '2026-12-06', impressions: 1000, clicks: 30 });
  s.setAdsDay({ day: '2026-12-06', impressions: 1200, clicks: 40 });
  s.setAdsDay({ day: '2026-12-07', impressions: 800, clicks: 10, spend: 12.5, currency: 'usd' });
  s.setAdsDay({ day: '2026-10-01', impressions: 99999, clicks: 999 });
  const t = s.adsTotals({ at });
  assert.deepEqual([t.impressions, t.clicks, t.filled, t.last], [2000, 50, 2, '2026-12-07']);
  assert.throws(() => s.setAdsDay({ day: '7.12.2026', impressions: 1, clicks: 1 }), /ГГГГ-ММ-ДД/);
});

test('Composio: просмотры YouTube за 30 дней, подписчики Facebook, просмотры Telegram-канала; пустых сетей нет', async () => {
  noDirect();
  config.metricool = { token: '', userId: '', blogId: '' };
  config.social = { channel: 'chan', youtube: 'UCabc' };
  const calls = [];
  const composio = async (slug, args) => {
    calls.push({ slug, args });
    if (slug === 'YOUTUBE_QUERY_ANALYTICS') return { rows: [[35002]] };
    if (slug === 'METAADS_GET_OBJECT' && args.fields[0].startsWith('accounts')) return { accounts: { data: [{ id: '10', name: 'Page', followers_count: 7 }] } };
    if (slug === 'METAADS_GET_OBJECT') return { adaccounts: { data: [{ id: 'act_1', account_status: 1 }] } };
    if (slug === 'METAADS_GET_INSIGHTS') return { data: [] };
    throw new Error(slug);
  };
  const tgFn = async () => ({ results: [{ id: 1, engagement: { views: 70 } }, { id: 2, grouped_id: 9, engagement: { views: 40 } }, { id: 3, grouped_id: 9, engagement: { views: 40 } }, { id: 4 }] });
  const fetchFn = async () => new Response('"subscriberCountText":"133 subscribers","viewCountText":"54,674 views"', { status: 200 });
  const r = await s.collect({ fetchFn, composio, tgFn });
  const by = Object.fromEntries(r.nets.map((n) => [n.id, n]));
  assert.deepEqual([by.youtube.followers, by.youtube.views, by.youtube.viewsTotal], [133, 35002, 54674]);
  assert.equal(calls.find((c) => c.slug === 'YOUTUBE_QUERY_ANALYTICS').args.ids, 'channel==UCabc');
  assert.deepEqual([by.facebook.followers, by.facebook.views], [7, null]);
  assert.deepEqual([by.telegram.followers, by.telegram.views], [null, 110], 'альбом считается один раз');
  assert.equal(r.views, 35002 + 110);
  assert.ok(!by.tiktok);
});

test('Meta Ads: дни за 30 дней в mkt_ads, пустые дни нулями, ручной день из другого кабинета не трогается', async () => {
  const at = Date.parse('2026-12-20T12:00:00Z');
  config.composio = { key: '', metaAds: '9' };
  s.setAdsDay({ day: '2026-12-19', impressions: 5, clicks: 1, spend: 2, currency: 'USD', source: 'Google Ads' });
  const asked = [];
  const composio = async (slug, args) => {
    asked.push(slug);
    assert.equal(args.object_id, 'act_9');
    assert.deepEqual(args.time_range, { since: '2026-11-21', until: '2026-12-20' });
    return { data: [{ date_start: '2026-12-18', impressions: '1000', inline_link_clicks: '20', spend: '150000', account_currency: 'VND' }, { date_start: '2026-12-19', impressions: '9', inline_link_clicks: '9', spend: '9', account_currency: 'VND' }] };
  };
  const r = await s.syncMetaAds({ at, composio });
  assert.equal(r.days, 29);
  assert.deepEqual(asked, ['METAADS_GET_INSIGHTS']);
  const t = s.adsTotals({ at });
  assert.equal(t.filled, 30);
  assert.deepEqual([t.impressions, t.clicks], [1005, 21]);
  assert.equal(kvGet('mkt_ads')['2026-12-19'].source, 'Google Ads');
  assert.equal(kvGet('mkt_ads')['2026-12-01'].impressions, 0);
  assert.equal(t.spend, null, 'разные валюты не складываются');
});
