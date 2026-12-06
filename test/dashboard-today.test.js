import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildToday, renderToday } from '../public/glass/today.js';

const now = Date.parse('2026-12-06T17:10:00Z'); // December 7, 00:10 in Ho Chi Minh City.
const timeZone = 'Asia/Ho_Chi_Minh';
const at = (s) => Date.parse(`2026-12-06T${s}Z`);
const ready = () => ({ crm:{ clients:[] }, home:{ asked:[] }, inboxAll:[], tasks:[], agenda:{ events:[] } });
const deal = (id, due, stage = 'talk') => ({ id, stage, next_at:due, name:`Сделка ${id}` });
const run = (data, options = {}) => buildToday({ data, now, timeZone, ...options });
const ids = (groups) => groups.map((g) => g.rows.map((x) => `${x.k}:${x.id}`));
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const render = (model) => renderToday(model, { esc, text:esc, icon:() => '', emptyBox:(_, title) => title });

test('owner-local midnight, date-only deals, and editable closed stages agree in both views', () => {
  const data = ready();
  data.crm.stageList = [{ id:'custom-closed', kind:'lost' }, { id:'expensive', kind:'open' }];
  data.crm.clients = [
    deal(1, at('16:59:00')), deal(2, at('17:03:00')), deal(3, '2026-12-07'),
    deal(4, at('17:30:00'), 'custom-closed'), deal(5, at('17:25:00'), 'expensive'),
    deal(6, at('17:00:00'), 'paid'), deal(7, '2026-12-08'), deal(8, '2026-02-30'),
  ];
  data.agenda.events = [
    { id:'yesterday', start:at('16:58:00') },
    { id:'today', start:at('17:15:00'), title:'Встреча' },
    { id:'malformed', start:'не дата' },
  ];
  const model = run(data);
  assert.match(model.date, /7 декабря/);
  assert.deepEqual(ids(model.attention.groups), [['deal:1','deal:2'], ['deal:3','deal:5']]);
  assert.equal(model.attention.counts.deal, 4);
  assert.equal(model.overdueDeals, 1);
  assert.deepEqual(model.calendar.rows.map(({ id, time }) => [id, time]), [[3, 'весь день'], [2, '00:03'], ['today', '00:15'], [5, '00:25']]);
  assert.notDeepEqual(run(data, { timeZone:'UTC' }).calendar.rows.map((x) => x.id), model.calendar.rows.map((x) => x.id));
});

test('input order cannot change priorities, equal-time tie breaks, or paging', () => {
  const data = ready();
  data.home.asked = [{ id:100, at:at('17:09:00') }, { id:101, at:at('17:06:00') }, { id:102, at:at('17:09:00') }];
  data.crm.clients = [
    deal(6, at('17:33:00')), deal(3, at('17:17:00')), deal(10, at('17:17:00')), deal(1, at('17:11:00')), deal(11, at('17:34:00')),
  ];
  const model = run(data);
  assert.deepEqual(ids(model.attention.groups), [['deal:1','deal:3','deal:10','deal:6']]);
  assert.equal(model.attention.groups[0].rest, 4);
  const full = run(data, { more:true });
  assert.deepEqual(ids(full.attention.groups), [['deal:1','deal:3','deal:10','deal:6','deal:11','approval:102','approval:100','approval:101']]);
  data.home.asked.reverse();
  data.crm.clients.reverse();
  assert.deepEqual(run(data, { more:true }), full);
  const decisions = run(data, { focus:'approval', hiddenApproval:(id) => id === 102 });
  assert.deepEqual(ids(decisions.attention.groups), [['approval:100','approval:101']]);
  assert.equal(decisions.attention.counts.approval, 2);
});

test('only the latest actionable message per channel and chat survives; failures are distinct', () => {
  const data = ready();
  const message = (id, chat_id, status, extra = {}) => ({ id, source:'telegram', chat_id, status, created_at:id * 1_000, ...extra });
  data.inboxAll = [
    message(1, 'replied', 'new'), message(2, 'replied', 'replied'),
    message(3, 'ignored', 'new'), message(4, 'ignored', 'ignored'),
    message(5, 'noted', 'new'), message(6, 'noted', 'noted'),
    message(7, 'draft', 'done', { draft:'Reply' }), message(8, 'draftless', 'done'),
    message(9, 'delivery', 'send_uncertain'), message(11, 'delivery', 'new', { created_at:8_000 }),
    message(10, 'replied', 'new', { source:'mail' }), message(12, 'promo', 'new', { promo:true }),
    message(13, 'hidden', 'new'), message(14, 'hidden', 'new'),
  ];
  data.tasks = [
    { id:21, enabled:true, last_status:'failed', last_run_at:at('17:09:30') },
    { id:22, enabled:false, last_status:'error' }, { id:23, enabled:true, last_status:'done' },
    { id:24, enabled:true, last_status:'stopped', last_run_at:'not a time' },
  ];
  const model = run(data, { isPromo:(i) => i.promo, hiddenInbox:(id) => id === 14, more:true });
  assert.deepEqual(ids(model.attention.groups), [['automation:21','inbox:10','inbox:9','inbox:7','automation:24']]);
  assert.equal(model.attention.groups[0].rows.find((r) => r.id === 9).detail, 'telegram · Проверить доставку');
  assert.match(model.attention.groups[0].rows[0].detail, /только что/);
});

test('pending, partial, stale, unavailable and empty sources have distinct states', () => {
  const data = { home:{ asked:[{ id:55 }] }, inboxAll:[] };
  const options = { err:{ crm:'offline', agenda:'error' } };
  const partial = run(data, options);
  assert.equal(partial.attention.counts.all, null);
  assert.equal(partial.attention.counts.approval, 1);
  assert.equal(partial.attention.counts.inbox, 0);
  assert.deepEqual(partial.attention.pending, ['tasks']);
  assert.deepEqual(partial.attention.failed, ['crm']);
  const view = render(partial);
  assert.match(view.feedHtml, /data-askopen="55"/);
  assert.match(view.feedHtml, /data-retry="crm"/);
  assert.match(view.calendarHtml, /data-retry="agenda,crm"/);
  assert.doesNotMatch(view.calendarHtml, /Свободный день/);
  assert.match(run(data, { ...options, focus:'inbox' }).attention.empty, /ничего не требует/);
  const stale = run({ ...ready(), crm:{ clients:[deal(4,'2026-12-07')] } }, options);
  assert.equal(stale.attention.counts.deal, 1);
  assert.match(render(stale).calendarHtml, /data-calitem="deal:4"/);
  const disabled = run(ready(), { dealsEnabled:false, agendaEnabled:false, focus:'deal', err:options.err });
  assert.equal(disabled.attention.focus, 'all');
  assert.equal(disabled.attention.counts.all, 0);
  assert.equal(render(disabled).calendarHtml, '');
  assert.doesNotMatch(render(disabled).feedHtml, /data-attention="deal"|data-retry/);
});

test('renderer preserves delegated drawer attributes, escaping and accessible labels', () => {
  const data = ready();
  data.crm.clients.push(deal('a" b', at('17:20:00')));
  data.agenda.events.push({ id:'calendar:item', start:at('17:20:00'), title:'Метка <данные>' });
  data.tasks.push({ id:5, enabled:true, last_status:'error' });
  const { feedHtml, calendarHtml } = render(run(data));
  assert.match(feedHtml, /aria-labelledby="fd-title"/);
  assert.match(feedHtml, /data-attention="all" aria-pressed="true"/);
  assert.match(feedHtml, /data-deal="a&quot; b"/);
  assert.match(feedHtml, /data-calitem="ai:5"/);
  assert.match(calendarHtml, /data-calitem="meet:calendar:item"/);
  assert.match(calendarHtml, /Метка &lt;данные&gt;/);
  assert.match(calendarHtml, /aria-labelledby="today-h"/);
  assert.match(run(data, { timeZone:'invalid-timezone' }).date, /6 декабря/);
});
