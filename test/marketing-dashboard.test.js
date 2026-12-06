import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marketingMetrics } from '../public/glass/marketing-metrics.js';
import { renderMarketingOverview } from '../public/glass/views/marketing-overview.js';

const overview = { period:'2026-12', from:100, to:200, groups:[], launches:[], at:150 };
const plan = { period:'2026-12', currency:'RUB', sources:['ads'], qualifiedStages:['offer'], targets:{ spend:0, qualified:4, revenue:100 } };
test('missing data differs from a confirmed zero and stale plans expire', () => {
  assert.equal(marketingMetrics(overview, plan).spend, null);
  assert.equal(marketingMetrics(overview, { ...plan, expensesComplete:true }).spend, 0);
  const stale = marketingMetrics(overview, { ...plan, period:'2026-11', expensesComplete:true });
  assert.equal(stale.spend, null);
  assert.equal(stale.targets.spend, null);
  assert.equal(marketingMetrics(overview, plan).targets.spend, 0);
  assert.equal(marketingMetrics(overview, { ...plan, targets:{ spend:'0', qualified:-1 } }).targets.spend, null);
});
test('currencies stay separate; revenue is never inferred from a won deal', () => {
  const m = marketingMetrics({ ...overview, groups:[{ currency:'USD', amount:7 }, { currency:'RUB', amount:100 }] }, plan, { clients:[{ stage:'won', amount:99999, currency:'USD', source:'ads', created_at:120 }] });
  assert.equal(m.spend, 100);
  assert.equal(m.otherCurrencies[0].amount, 7);
  assert.equal(m.revenue, null);
  assert.equal(marketingMetrics({ ...overview, groups:[{ currency:'', amount:50 }] }, plan).spend, null);
});
test('qualification uses explicit exact sources, stages and bounded cohort', () => {
  const clients = [
    { id:1, source:'ads', stage:'offer', created_at:100 },
    { id:2, source:'ads', stage:'offer', created_at:200 },
    { id:3, source:'ads-other', stage:'offer', created_at:150 },
    { id:4, source:'ads', stage:'new', created_at:150 },
  ];
  assert.equal(marketingMetrics(overview, plan, { clients }).qualified, 1);
  assert.equal(marketingMetrics(overview, { ...plan, sources:[] }, { clients }).qualified, null);
  assert.equal(marketingMetrics(overview, plan, { clients:[] }).qualified, 0);
  assert.equal(marketingMetrics(overview, plan, null).qualified, null);
});
test('empty workspace explains gaps; populated workspace escapes data and links existing CRM', () => {
  const empty = renderMarketingOverview(overview, {}, null, [], []);
  assert.match(empty, /нет данных/);
  assert.match(empty, /не задан/);
  assert.match(empty, /Нет данных о запусках/);
  const html = renderMarketingOverview({ ...overview, launches:[{ id:1, day:'2026-12-06', network:'<script>', text:'<img>', status:'черновик' }], groups:[{ currency:'RUB', amount:10 }] }, plan, { clients:[{ id:1, name:'<img>', stage:'offer', source:'ads', created_at:110 }] }, [{ status:'в работе', owner:'' }], []);
  assert.match(html, /data-deal-edit="1"/);
  assert.match(html, /выше плана/);
  assert.match(html, /Без ответственного/);
  assert.doesNotMatch(html, /<script>|<img>/);
});

test('money privacy hides values, targets and currency alerts', () => {
  const data = { ...overview, groups:[{ currency:'RUB', amount:12345 }, { currency:'USD', amount:98765 }] };
  const html = renderMarketingOverview(data, { ...plan, targets:{ spend:10000 } }, null, [], []);
  assert.doesNotMatch(html, /12345|12.345|98765|98.765|10000|10.000|2345|2.345/);
  assert.match(html, /•••/);
  assert.equal(marketingMetrics(overview, plan, { clients:[], stageList:[{ id:'new' }] }).qualified, null);
});

test('stuck pipeline work from the department pulse joins the attention list, escaped', () => {
  const html = renderMarketingOverview(overview, plan, null, [], [], { alerts:['1 пост ждёт твоего «да» больше суток. <img>'] });
  assert.match(html, /1 пост ждёт твоего «да» больше суток/);
  assert.match(html, /&lt;img&gt;/);
  assert.doesNotMatch(html, /<img>/);
});

test('«all» sources count every CRM lead of the month; ISO dates are read', () => {
  const p = { ...plan, sources:'all' };
  const clients = [{ stage:'won', source:'что угодно', created_at:new Date(110).toISOString() }, { stage:'new', source:'x', created_at:115 }];
  const m = marketingMetrics(overview, p, { clients });
  assert.equal(m.missingRules, false);
  assert.equal(m.cohort.length, 2);
});
