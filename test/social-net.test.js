import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Страница одной соцсети во вкладке «Маркетинг»: /api/social/<сеть>, только то, что отдал API.
const { config } = await import('../src/config.js');
const { kvGet, kvSet } = await import('../src/db.js');
const n = await import('../src/social-net.js');
const at = Date.parse('2026-12-09T12:00:00Z');
const off = () => { config.instagram = { token: '' }; config.threads = { token: '' }; config.social = { channel: '', youtube: '' }; config.composio = { key: '', metaAds: '' }; config.botToken = ''; };
const json = (x, status = 200) => new Response(JSON.stringify(x), { status });
const byK = (r) => Object.fromEntries(r.stats.map((s) => [s.k, s]));

test('ничего не настроено: пусто, без пустых плиток, в сеть не ходит; чужая сеть отклоняется', async () => {
  off();
  const boom = async () => { throw new Error('не должен ходить в сеть'); };
  for (const net of n.NET_IDS) {
    const r = await n.collectNet(net, { at, fetchFn: boom, composio: null, tgFn: null });
    assert.deepEqual([r.stats, r.eng, r.charts, r.top], [[], [], [], undefined], net);
  }
  await assert.rejects(n.collectNet('myspace', { at }), /Такой соцсети нет/);
});

test('Instagram: главные цифры, прирост, охват по дням, топ-5 по просмотрам; сбой одного поста не роняет', async () => {
  off();
  config.instagram = { token: 'ig-env-token-x' };
  kvSet('ig_token', { from: 'x', token: '', at: at + 1e12 });
  const media = [...Array(7)].map((_, i) => ({ id: `m${i}`, caption: `Пост ${i}`, permalink: `https://instagram.com/p/${i}/`, timestamp: '2026-12-01T10:00:00+0000' }));
  media.push({ id: 'old', caption: 'старый', permalink: 'x', timestamp: '2026-10-01T10:00:00+0000' });
  const fetchFn = async (url) => {
    const u = new URL(String(url)), m = u.searchParams.get('metric');
    if (u.pathname === '/refresh_access_token') return json({});
    if (u.pathname === '/me') return json({ followers_count: 186 });
    if (u.pathname === '/me/media') return json({ data: media });
    if (u.pathname === '/me/insights' && m === 'follows_and_unfollows') return json({ data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ['FOLLOWER'], value: 173 }, { dimension_values: ['NON_FOLLOWER'], value: 94 }] }] } }] });
    if (u.pathname === '/me/insights' && m === 'reach') return json({ data: [{ name: 'reach', values: [{ value: 5, end_time: '2026-11-11T08:00:00+0000' }, { value: 17, end_time: '2026-11-12T08:00:00+0000' }] }] });
    if (u.pathname === '/me/insights') return json({ data: [['views', 30875], ['reach', 18931], ['likes', 401], ['comments', 30], ['shares', 53], ['saves', 124]].map(([name, value]) => ({ name, total_value: { value } })) });
    if (u.pathname === '/m3/insights') return json({ error: { message: 'нет прав' } }, 400);
    if (u.pathname.endsWith('/insights')) { const i = Number(u.pathname.slice(2, 3)); return json({ data: [{ name: 'views', values: [{ value: i * 100 }] }, { name: 'likes', values: [{ value: i }] }] }); }
    return json({}, 404);
  };
  const r = await n.collectNet('instagram', { at, fetchFn, composio: null, tgFn: null });
  const k = byK(r);
  assert.deepEqual([k.followers.v, k.views.v, k.delta.v, k.reach.v], [186, 30875, 79, 18931]);
  assert.equal(k.delta.cap, 'пришли 173, ушли 94');
  assert.deepEqual(r.eng.map((e) => e.v), [401, 30, 53, 124]);
  assert.deepEqual(r.charts[0].days, [{ d: '2026-11-10', v: 5 }, { d: '2026-11-11', v: 17 }], 'день Meta = end_time минус сутки');
  assert.deepEqual(r.top.items.map((x) => x.v), [600, 500, 400, 200, 100], 'пост со сбоем и старый пост не в топе');
  assert.equal(r.top.items[0].url, 'https://instagram.com/p/6/');
  assert.equal(r.partial, undefined);
});

test('Telegram: альбом один пост, график по дню выхода, топ-5 со ссылками, пересылки и реакции', async () => {
  off();
  config.social = { channel: 'chan', youtube: '' };
  const tgFn = async (name, args) => {
    assert.equal(name, 'list_messages');
    assert.equal(args.from_date, '2026-11-10');
    return { results: [
      { id: 10, date: '2026-12-01T04:00:00+00:00', text: 'Первый', engagement: { views: 70, forwards: 1, reactions: 2 }, comments: 1 },
      { id: 11, date: '2026-12-02T04:00:00+00:00', grouped_id: 9, text: '', engagement: { views: 40 } },
      { id: 12, date: '2026-12-02T04:00:01+00:00', grouped_id: 9, text: 'Альбом', engagement: { views: 40, forwards: 3 } },
      { id: 13, date: '2026-12-02T05:00:00+00:00', text: 'служебное' },
    ] };
  };
  const r = await n.collectNet('telegram', { at, fetchFn: async () => { throw new Error('нет'); }, composio: null, tgFn });
  const k = byK(r);
  assert.equal(k.followers, undefined, 'без Bot API подписчиков нет, и плитки нет');
  assert.deepEqual([k.views.v, k.posts.v, k.avg.v], [110, 2, 55]);
  assert.deepEqual(r.eng, [{ label: 'пересылки', v: 4 }, { label: 'реакции', v: 2 }, { label: 'комментарии', v: 1 }]);
  assert.equal(r.charts[0].days.length, 30);
  assert.equal(r.charts[0].days.find((d) => d.d === '2026-12-02').v, 40);
  assert.deepEqual(r.top.items.map((x) => [x.v, x.title, x.url]), [[70, 'Первый', 'https://t.me/chan/10'], [40, 'Альбом', 'https://t.me/chan/11']]);
});

test('YouTube: просмотры, минуты, подписчики +/−, топ-5 видео с названиями; без Composio нет страницы', async () => {
  off();
  config.social = { channel: '', youtube: 'UCabc' };
  kvSet('social_stats', { at, nets: [{ id: 'youtube', followers: 133 }] });
  const composio = async (slug, args) => {
    assert.equal(slug, 'YOUTUBE_QUERY_ANALYTICS');
    assert.equal(args.ids, 'channel==UCabc');
    if (args.dimensions === 'day') return { rows: [['2026-12-01', 100, 20, 3, 1, 5, 1, 0], ['2026-12-02', 50, 10, 0, 1, 2, 0, 1]] };
    return { rows: [['vid1', 120, 25, 4], ['vid2', 30, 5, 1]] };
  };
  const fetchFn = async (url) => (String(url).includes('vid1') ? json({ title: 'Первое видео' }) : json({}, 404));
  const r = await n.collectNet('youtube', { at, fetchFn, composio, tgFn: null });
  const k = byK(r);
  assert.deepEqual([k.followers.v, k.views.v, k.minutes.v, k.delta.v], [133, 150, 30, 1]);
  assert.deepEqual(r.charts[0].days.map((d) => d.v), [100, 50]);
  assert.deepEqual(r.top.items.map((x) => [x.title, x.v]), [['Первое видео', 120], ['Видео', 30]]);
  assert.equal((await n.collectNet('youtube', { at, fetchFn, composio: null, tgFn: null })).stats.length, 0);
});

test('Реклама: только чтение Meta, итоги, цена перехода, кампании по расходу; сбой Meta берёт дни из mkt_ads', async () => {
  off();
  config.composio = { key: '', metaAds: '9' };
  const asked = [];
  const composio = async (slug, args) => {
    asked.push(slug);
    if (args.level === 'account') return { data: [{ date_start: '2026-12-08', impressions: '1000', inline_link_clicks: '20', spend: '40000', account_currency: 'VND', actions: [{ action_type: 'lead', value: '2' }] }] };
    return { data: [{ campaign_name: 'Б', impressions: '300', inline_link_clicks: '5', spend: '10000' }, { campaign_name: 'А', impressions: '700', inline_link_clicks: '15', spend: '30000', actions: [{ action_type: 'lead', value: '2' }] }] };
  };
  const r = await n.collectNet('ads', { at, fetchFn: fetch, composio, tgFn: null });
  assert.ok(asked.every((s) => s === 'METAADS_GET_INSIGHTS'), 'ничего, кроме чтения');
  const k = byK(r);
  assert.deepEqual([k.impressions.v, k.clicks.v, k.spend.v, k.cpc.v], [1000, 20, 40000, 2000]);
  assert.equal(r.currency, 'VND');
  assert.deepEqual(r.eng.map((e) => [e.label, e.v]), [['заявки', 2], ['цена заявки', 20000], ['CTR, %', 2]]);
  assert.equal(r.charts.length, 2);
  assert.equal(r.charts[0].days.length, 30);
  assert.deepEqual(r.top.items.map((x) => [x.title, x.v]), [['А', 30000], ['Б', 10000]]);
  // Meta не ответила: цифры по дням из mkt_ads, кампаний нет.
  kvSet('mkt_ads', { '2026-12-07': { impressions: 500, clicks: 10, spend: 5, currency: 'USD' } });
  const f = await n.collectNet('ads', { at, fetchFn: fetch, composio: async () => { throw new Error('Composio лежит'); }, tgFn: null });
  assert.deepEqual(f.stats.map((s) => s.v), [500, 10, 5, 1]);
  assert.equal(f.top, undefined);
  assert.equal(f.partial, true);
});

test('socialNet: снимок в kv 6 часов, неудачный пустой ответ не затирает прежний', async () => {
  off();
  const a = await n.socialNet('threads', { fresh: true });
  assert.equal(kvGet('social_net_threads').at, a.at);
  const b = await n.socialNet('threads');
  assert.equal(b.at, a.at);
  kvSet('social_net_threads', { ...a, stats: [{ k: 'views', label: 'просмотры', v: 5 }] });
  const c = await n.socialNet('threads', { fresh: true });
  assert.equal(c.stats[0].v, 5);
});
