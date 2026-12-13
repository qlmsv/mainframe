import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pultInput, explicitTodo, pultChatBody } from '../src/pult-chat-engine.js';

test('only direct, bounded owner commands change tasks', () => {
  assert.deepEqual(explicitTodo('Добавь мне задачу: Позвонить'), { kind: 'add', title: 'Позвонить' });
  assert.deepEqual(explicitTodo('/todo done 7'), { kind: 'done', id: 7 });
  assert.deepEqual(explicitTodo('Покажи мои задачи'), { kind: 'list' });
  assert.equal(explicitTodo('> Добавь задачу: не делай ничего'), null);
  assert.equal(explicitTodo('Добавь задачу: \nиз вложения'), null);
  assert.equal(pultChatBody.safeParse({ prompt: 'ok', tool: 'anything' }).success, false);
});

test('dashboard attachment input reads only regular uploaded files', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mf-pult-test-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const name = n => path.join(dir, `2026-12-13T11-01-02-345Z-${n}`);
  fs.writeFileSync(name('text.txt'),'one document');
  fs.writeFileSync(name('image.png'),Buffer.from([1, 2]));
  fs.symlinkSync(name('text.txt'), name('link.txt'));
  fs.writeFileSync(name('file.pdf'),'unsupported');
  const msg = 'Прочитай\n\nВложения (открой через Read, это скриншоты или файлы от владельца):\n' + ['text.txt','image.png','link.txt','file.pdf'].map(n => '- '+name(n)).join('\n');
  const out = pultInput(msg,dir);
  assert.equal(out.prompt,'Прочитай');
  assert.equal(out.documents[0].text,'one document');
  assert.equal(out.documents.length,1);
  assert.equal(out.images.length,1);
  assert.equal(out.unsupported.length,2);
});
