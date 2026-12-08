import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adhdPrompt, adhdState, setAdhd, skillBody } from '../src/adhd.js';
import { baseOptions } from '../src/session-options.js';

test('i-have-adhd: правила из SKILL.md без YAML-шапки', () => {
  const body = skillBody();
  assert.match(body, /^# i-have-adhd/);
  assert.match(body, /Lead with the next action/);
  assert.doesNotMatch(body, /disable-model-invocation/);
  assert.equal(skillBody('/nonexistent/SKILL.md'), '');
});

test('режим СДВГ по умолчанию включён и выключается из пульта', () => {
  assert.deepEqual(adhdState(), { on: true, ready: true });
  assert.match(baseOptions({ cwd: '/tmp', tools: { mac: false, connectors: false } }).systemPrompt.append, /Режим СДВГ включён[\s\S]*# i-have-adhd/);
  assert.deepEqual(setAdhd(false), { on: false, ready: true });
  assert.equal(adhdPrompt(), '');
  assert.doesNotMatch(baseOptions({ cwd: '/tmp', tools: { mac: false, connectors: false } }).systemPrompt.append, /i-have-adhd/);
  setAdhd(true);
  assert.match(adhdPrompt(), /Посты|посты/);
});
