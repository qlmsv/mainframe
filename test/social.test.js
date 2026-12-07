import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Главная: подписчики и просмотры из Metricool (без агентов), показы и переходы рекламы по дням.
const { config } = await import('../src/config.js');
const { kvGet } = await import('../src/db.js');
const s = await import('../src/social.js');

test('points: читает и v2 timelines, и старый stats/timeline', () => {
  const v2 = { data: [{ metric: 'followers', values: [{ dateTime: '2026-12-02T00:00:00', value: 158 }, { dateTime: '2026-12-05T00:00:00', value: '181' }, { dateTime: '2026-12-06T00:00:00', value: null }] }] };
  assert.deepEqual(s.points(v2).map((p) => p.v), [158, 181]);
  assert.equal(s.lastOf(s.points(v2)), 181);
  assert.equal(s.sumOf(s.points([['20261201', '669'], ['20261202', 977]])), 1646);
  assert.equal(s.lastOf(s.points({ data: [] })), null);
});

test('без токена Metricool сети с прочерком и понятной причиной', async () => {
  config.metricool = { token: '', userId: '', blogId: '' };
  const r = await s.collect({ fetchFn: async () => { throw new Error('не должен ходить в сеть'); } });
  assert.equal(r.source, 'none');
  assert.equal(r.followers, null);
  assert.equal(r.views, null);
  assert.match(r.missing, /METRICOOL_TOKEN/);
  assert.ok(r.nets.some((n) => n.id === 'instagram'));
});

test('с токеном: подписчики последним значением, просмотры суммой, запасная метрика и ошибки не роняют', async () => {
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
  assert.deepEqual([by.facebook.followers, by.facebook.views], [null, null]);
  assert.equal(r.followers, 181 + 50 + 10 + 132);
  assert.equal(r.views, 3000 + 300 + 10 + 1000);
  assert.equal(r.source, 'metricool');
  assert.ok(seen.every((x) => x.auth === 'tok-123'));
  const ig = seen.find((x) => x.metric === 'followers');
  assert.equal(ig.path, '/api/v2/analytics/timelines');
});

test('socialStats держит снимок 6 часов и собирает один раз на параллельные запросы', async () => {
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
