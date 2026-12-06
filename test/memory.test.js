import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.WORKSPACE_DIR = process.env.DATA_DIR;
const { kvSet } = await import('../src/db.js');
const { MEMORY_DIR, approvePending, approveStale, deleteMemory, listPending, memoryHistory, memoryPrompt, readMemory, rejectPending, saveMemory } = await import('../src/memory.js');
const entry = (name, fields = {}) => ({ name, title: name, description: 'Кратко', body: 'Обычная запись для будущих разговоров.', ...fields });
const age = (...files) => kvSet('memory_announced', Object.fromEntries(files.map((f) => [f, Date.now() - 4 * 86400000])));

test('automatic rule proposals do not take effect until their exact proposal is approved', () => {
  const r = saveMemory(entry('quiet-rule', { type: 'feedback', pending: true, extracted: true, body: 'Не включай звук в час отдыха.' }));
  assert.equal(r.pending, true);
  assert.equal(listPending().find((n) => n.file === r.file).rule, true);
  assert.doesNotMatch(memoryPrompt(), /Не включай звук/);
  age(r.file);
  assert.equal(approveStale(), 0);
  assert.throws(() => approvePending(r.file, { unverified: true }), /Нужно решение/);
  assert.equal(readMemoryAfterApproval(r.file, 'quiet-rule').always, true);
  assert.match(memoryPrompt(), /Не включай звук/);
});

function readMemoryAfterApproval(file, name) {
  assert.equal(approvePending(file).file, name + '.md');
  return readMemory(name);
}

test('a changed proposal does not replace the version an approval referred to', () => {
  const draft = saveMemory(entry('proposal-version', { type: 'feedback', body: 'Проверить первый вариант.' }));
  const second = saveMemory(entry('proposal-version', { type: 'feedback', body: 'Проверить второй вариант.' }));
  assert.notEqual(draft.file, second.file);
  assert.equal(readMemoryAfterApproval(draft.file, 'proposal-version').body, 'Проверить первый вариант.');
  assert.throws(() => approvePending(second.file), /Основная заметка изменилась/);
  assert.equal(readMemory('proposal-version').body, 'Проверить первый вариант.');
  rejectPending(second.file);
});

test('unreviewed facts cannot edit, replace or remove owner rules', () => {
  const original = saveMemory(entry('safe-rule', { type: 'feedback', body: 'Уже проверенное правило.' }));
  approvePending(original.file);
  const pending = saveMemory(entry('safe-rule', { type: 'project', always: false, extracted: true }));
  const separate = saveMemory(entry('separate-fact', { type: 'project', pending: true, replaces: ['safe-rule'] }));
  assert.equal(pending.pending, true);
  assert.equal(separate.pending, true);
  assert.equal(readMemory('safe-rule').body, 'Уже проверенное правило.');
  assert.throws(() => deleteMemory('safe-rule'), /в пульте/);
  assert.equal(deleteMemory('safe-rule', { ownerAction: true }).ok, true);
  assert.ok(memoryHistory('safe-rule').length);
  rejectPending(pending.file);
  rejectPending(separate.file);
});

test('ordinary automated facts are labelled unverified with and without a review timeout', () => {
  kvSet('memory_auto', true);
  assert.equal(saveMemory(entry('autofact', { pending: true, extracted: true })).pending, false);
  assert.equal(readMemory('autofact').unverified, true);
  assert.equal(readMemory('autofact').always, false);
  kvSet('memory_auto', false);
  const r = saveMemory(entry('timeout-fact', { pending: true }));
  assert.equal(r.pending, true);
  age(r.file);
  assert.equal(approveStale(), 1);
  assert.equal(readMemory('timeout-fact').unverified, true);
  kvSet('memory_auto', true);
});

test('current legacy explicitly marked rules keep working; stale and unverified ones do not', () => {
  const legacy = (name, extra = '', body) => fs.writeFileSync(path.join(MEMORY_DIR, name + '.md'), `---\nname: ${name}\n${extra}type: feedback\n---\n${body}\n`);
  legacy('legit-legacy', 'always: true\n', 'Действующее прежнее правило.');
  legacy('old-legacy', 'always: true\nreplaced_by: legit-legacy\n', 'Устаревший текст правила.');
  legacy('unverified-legacy', 'always: true\n', 'Неодобренный текст правила.\n(Сохранено без проверки владельца 2026-12-06: он не ответил за 3 дня.)');
  legacy('suggested-legacy', '', 'Предложенный текст правила.');
  const prompt = memoryPrompt();
  assert.match(prompt, /Действующее прежнее правило/);
  assert.doesNotMatch(prompt, /Устаревший текст правила|Неодобренный текст правила|Предложенный текст правила/);
  assert.equal(readMemory('unverified-legacy').unverified, true);
});

test('credentials are rejected from every input field including metadata', () => {
  const fake = 'vcp_' + 'example123'.repeat(3);
  for (const field of ['name', 'title', 'description', 'body']) {
    assert.throws(() => saveMemory(entry('token-test', { [field]: fake })), /похоже на секрет/);
  }
  assert.throws(() => saveMemory(entry('token-test', { body: 'password: demoOnly' })), /похоже на секрет/);
  assert.throws(() => readMemory('../notes.md'), /Неверное имя/);
});
