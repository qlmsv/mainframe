import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { ROOT, writeEnv } from '../src/env.js';
import { config, validateConfigEnv } from '../src/config.js';
import { collectLiterals, makeRedactor } from '../src/secrets.js';
import { addLog, get, redact } from '../src/db.js';

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf env test '"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, file: path.join(dir, '.env'), targetEnv: {} };
}

test('atomic dotenv update preserves comments and unrelated multiline settings', (t) => {
  const opts = temp(t);
  fs.writeFileSync(opts.file, [
    '# Owner settings', 'OWNER_ABOUT="first line', 'MODEL_API_KEY=not-a-setting', 'last line"',
    ' export MODEL_API_KEY = old # keep this comment', 'MODEL_API_KEY=duplicate # and this one', 'EDITED_LATER=yes',
  ].join('\r\n'), { mode: 0o644 });
  const key = '# A \'quoted\' value with "double quotes", $$ and backslash \\';
  const pairs = { MODEL_API_KEY: key, OWNER_NAME: ' Кай #1 ', OTHER_FLAG: '', LITERAL_SUFFIX: 'end$&' };
  writeEnv(pairs, opts);
  const text = fs.readFileSync(opts.file, 'utf8');
  assert.deepEqual(opts.targetEnv, pairs);
  assert.deepEqual({ ...parseEnv(text) }, {
    ...pairs, EDITED_LATER: 'yes', OWNER_ABOUT: 'first line\nMODEL_API_KEY=not-a-setting\nlast line',
  });
  assert.equal(text.split('\r\n').filter((line) => line.startsWith('MODEL_API_KEY=')).length, 2);
  for (const line of ['# Owner settings', '# keep this comment', '# and this one']) assert.ok(text.includes(line));
  if (process.platform !== 'win32') assert.equal(fs.statSync(opts.file).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(opts.dir), ['.env']);
});

test('a rejected update or failed rename leaves the file and live configuration unchanged', (t) => {
  const opts = temp(t);
  fs.writeFileSync(opts.file, 'OWNER_NAME=old\n');
  const original = fs.readFileSync(opts.file, 'utf8');
  assert.throws(() => writeEnv({ OWNER_NAME: 'another\nline' }, opts), /однострочное/);
  assert.throws(() => writeEnv({ 'OWNER.NAME': 'invalid' }, opts), /Недопустимое имя/);
  t.mock.method(fs, 'renameSync', () => { throw new Error('simulated save failure'); });
  assert.throws(() => writeEnv({ OWNER_NAME: 'new' }, opts), /simulated save failure/);
  assert.equal(fs.readFileSync(opts.file, 'utf8'), original);
  assert.deepEqual(opts.targetEnv, {});
  assert.deepEqual(fs.readdirSync(opts.dir), ['.env']);
});

test('loaded and newly saved credentials are masked without restarting or forgetting previous values', (t) => {
  const opts = temp(t);
  const oldKey = 'fictional provider password';
  const newKey = 'another fictional value #2';
  assert.equal(redact(oldKey), oldKey); // db and its redactor have already been imported
  writeEnv({ MODEL_API_KEY: oldKey }, opts);
  writeEnv({ MODEL_API_KEY: newKey }, opts);
  assert.equal(redact(`a ${oldKey} b ${newKey}`), 'a *** b ***');
  assert.ok(redact(config.dashboardToken) === '***', 'dashboard token masked');
  assert.ok(redact(config.pairingCode) === '***', 'pairing code masked');
  assert.equal(makeRedactor(collectLiterals({ envText: "FOO_API_KEY='plain sample #2' # comment" }))('plain sample #2'), '***');
  assert.equal(opts.targetEnv.MODEL_API_KEY, newKey);
  addLog('test', `${'.'.repeat(1996)} ${newKey} trailing content`);
  assert.equal(get("SELECT message FROM log WHERE kind = 'test' ORDER BY id DESC LIMIT 1").message, `${'.'.repeat(1996)} ***`);
});

test('startup reports invalid settings together without displaying their values or creating data', (t) => {
  const opts = temp(t);
  const data = path.join(opts.dir, 'not-created');
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./src/config.js')"], {
    cwd: ROOT, encoding: 'utf8',
    env: { DATA_DIR: data, PORT: '70000', HOST: 'not a host', OWNER_TZ: 'Invalid/Place', PUBLIC_URL: 'not-to-be-echoed', MODEL_PROVIDER: 'not-a-provider' },
  });
  assert.equal(child.error, undefined);
  assert.notEqual(child.status, 0);
  for (const key of ['PORT', 'HOST', 'OWNER_TZ', 'PUBLIC_URL', 'MODEL_PROVIDER']) assert.match(child.stderr, new RegExp(key));
  assert.doesNotMatch(child.stderr, /not-to-be-echoed/);
  assert.equal(fs.existsSync(data), false);
});

test('config accepts first-run defaults and valid local endpoint settings', () => {
  assert.doesNotThrow(() => validateConfigEnv({}));
  assert.doesNotThrow(() => validateConfigEnv({
    CHANNEL: 'MAX', PORT: '0', HOST: '::1', TUNNEL: 'off', OWNER_TZ: 'Asia/Ho_Chi_Minh',
    WHISPER_URL: 'none', TG_MCP_URL: 'http://127.0.0.1:8765/mcp', BOT_TOKEN: '', SESSION_GAP_HOURS: '0.5',
  }));
});

test('mail is checked twice a day by default, at sorted local times', async () => {
  const { config } = await import('../src/config.js');
  assert.deepEqual(config.mail.times, ['09:00', '19:00']);
});
