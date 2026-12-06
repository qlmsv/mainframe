import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all } from '../src/db.js';
import { logged, cosmetic } from '../src/oops.js';

const lines = (where) => all("SELECT kind, message FROM log WHERE message LIKE ?", `${where}:%`).map((r) => ({ ...r }));

test('logged leaves one warn line per place within 10 minutes', async () => {
  await Promise.reject(new Error('boom')).catch(logged('Тест А'));
  await Promise.reject(new Error('boom again')).catch(logged('Тест А'));
  assert.deepEqual(lines('Тест А'), [{ kind: 'warn', message: 'Тест А: boom' }]);
});

test('cosmetic ignores harmless Telegram answers and logs the rest', async () => {
  await Promise.reject({ description: 'Bad Request: message is not modified' }).catch(cosmetic('Тест Б'));
  assert.equal(lines('Тест Б').length, 0);
  await Promise.reject({ description: 'Forbidden: bot was blocked by the user' }).catch(cosmetic('Тест Б'));
  assert.equal(lines('Тест Б').length, 1);
});
