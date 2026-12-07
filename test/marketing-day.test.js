import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayRows, slotsOn } from '../public/glass/views/marketing-day.js';

const day = new Date(2026, 11, 7); // понедельник
const at = (h, m = 0) => new Date(2026, 11, 7, h, m).getTime();

test('slotsOn: today\'s run times from cron, weekdays and hour lists', () => {
  assert.deepEqual(slotsOn('30 9 * * 1-5', day), [at(9, 30)]);
  assert.deepEqual(slotsOn('0 10,18 * * *', day), [at(10), at(18)]);
  assert.deepEqual(slotsOn('0 10 * * 2', day), []);
  assert.deepEqual(slotsOn('0 10 * * 0', new Date(2026, 11, 6)).length, 1);
  assert.deepEqual(slotsOn('*/5 * * * *', day), []);
  assert.deepEqual(slotsOn('0 9 8 12 *', day), []);
});

test('dayRows: done, failed, missed, running and upcoming, in time order', () => {
  const now = at(12);
  const rows = dayRows([
    { id: 1, name: 'Топ', cron: '0 7 * * *', enabled: 1, last_run_at: at(7), last_status: 'done' },
    { id: 2, name: 'Посты', cron: '0 8 * * *', enabled: 1, last_run_at: at(8), last_status: 'error' },
    { id: 3, name: 'Собрание', cron: '30 9 * * 1-5', enabled: 1, last_run_at: at(9, 30) - 86400000, last_status: 'done' },
    { id: 4, name: 'CRM', cron: '0 10,18 * * *', enabled: 1, last_run_at: at(10), last_status: 'done' },
    { id: 5, name: 'Свежая', cron: '55 11 * * *', enabled: 1, last_run_at: null, last_status: null },
    { id: 6, name: 'Пауза', cron: '0 9 * * *', enabled: 0 },
  ], now);
  assert.deepEqual(rows.map((r) => [r.name, r.st]), [['Топ', 'done'], ['Посты', 'error'], ['Собрание', 'missed'], ['CRM', 'done'], ['Свежая', 'running'], ['CRM', 'later']]);
});
