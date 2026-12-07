import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addExpense, listExpenses, financeSummary } from '../src/finance.js';

const T = Date.now() - 3600000;
const bank = (id, amount, extra = {}) => ({ at: T, amount, currency: 'VND', merchant: 'FACEBK *X', category: 'прочее', source: 'Bank', external_id: `bank:${id}`, ...extra });
const mail = (id, amount, extra = {}) => ({ at: T + 6 * 3600000 - 3600000 * 5, amount, currency: 'VND', merchant: 'Meta', category: 'сервисы и подписки', source: 'facebook.com', external_id: `mail:${id}`, ...extra });
const rows = (amount) => listExpenses().filter((r) => r.amount === amount);

test('bank notification and receipt are one record, in both orders, and a rescan adds nothing', () => {
  for (const [amount, first, second] of [[800000, bank('a', 800000), mail('a', 800000)], [300000, mail('b', 300000), bank('b', 300000)]]) {
    assert.equal(addExpense(first).added, true);
    assert.equal(addExpense(second).added, false);
    assert.equal(addExpense(first).added, false);
    assert.equal(addExpense(second).added, false);
    const [r, extra] = rows(amount);
    assert.equal(extra, undefined);
    assert.equal(r.source, 'Bank');
    assert.equal(r.merchant, 'Meta');
    assert.equal(r.category, 'сервисы и подписки');
  }
});

test('two real charges stay two, one receipt takes only one of them', () => {
  addExpense(bank('c1', 400000));
  addExpense(bank('c2', 400000));
  assert.equal(addExpense(mail('c1', 400000)).added, false);
  assert.equal(rows(400000).length, 2);
  assert.equal(addExpense(mail('c2', 400000)).added, false);
  assert.equal(addExpense(mail('c3', 400000)).added, true);
});

test('other currency, direction or a distant date is not a copy', () => {
  addExpense(bank('d', 500));
  assert.equal(addExpense(mail('d1', 500, { currency: 'USD' })).added, true);
  assert.equal(addExpense(mail('d2', 500, { direction: 'in' })).added, true);
  assert.equal(addExpense(mail('d3', 500, { at: T - 3 * 86400000 })).added, true);
});

test('a client payment marks the bank record and is counted apart from other income', () => {
  addExpense({ at: T, amount: 46000, currency: 'RUB', direction: 'in', category: 'поступления', external_id: 'bank:p', source: 'Bank' });
  addExpense({ at: T, amount: 1220, currency: 'USDT', direction: 'in', category: 'поступления', external_id: 'bank:dep', source: 'Bank' });
  const r = addExpense({ at: T, amount: 46000, currency: 'RUB', direction: 'in', category: 'оплата клиента' });
  assert.equal(r.marked, true);
  assert.deepEqual(financeSummary().clientsMonth.map((x) => [x.currency, x.total]), new Date(T).getMonth() === new Date().getMonth() ? [['RUB', 46000]] : []);
});
