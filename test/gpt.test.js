import './_env.js';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Поддельный Codex CLI: `login status` читает флаг входа, `exec` пишет ответ в файл -o,
// с --enable image_generation кладёт картинку туда же, куда настоящий (CODEX_HOME/generated_images).
const dir = fs.mkdtempSync(path.join(process.env.DATA_DIR, 'fake-codex-'));
const bin = path.join(dir, 'codex');
fs.writeFileSync(bin, `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const a = process.argv.slice(2), home = process.env.CODEX_HOME;
if (process.env.OPENAI_API_KEY || process.env.BOT_TOKEN !== undefined) { console.error('leaked env'); process.exit(3); }
if (a[0] === 'login' && a[1] === 'status') { console.log(fs.existsSync(path.join(home, 'in')) ? 'Logged in using ChatGPT' : 'Not logged in'); process.exit(0); }
if (a[0] === 'login' && a[1] === '--device-auth') {
  console.log('Follow these steps to sign in with ChatGPT using device code WXYZ-12345:\\n1. Open this link\\n   https://auth.openai.com/codex/device\\n2. Enter this one-time code\\n   WXYZ-12345');
  setTimeout(() => { fs.writeFileSync(path.join(home, 'in'), '1'); process.exit(0); }, 150);
  return;
}
if (a[0] === 'logout') { fs.rmSync(path.join(home, 'in'), { force: true }); process.exit(0); }
if (a[0] === 'exec') {
  const prompt = fs.readFileSync(0, 'utf8');
  if (/FAIL/.test(prompt)) { console.error('ERROR: You have hit your usage limit'); process.exit(1); }
  if (a.includes('image_generation')) {
    const d = path.join(home, 'generated_images', 'sess'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'ig_' + Date.now() + '.png'), 'PNG');
  }
  fs.writeFileSync(a[a.indexOf('-o') + 1], 'Ответ GPT: ' + prompt.slice(0, 40));
  process.exit(0);
}
process.exit(2);
`, { mode: 0o755 });
process.env.CODEX_BIN = bin;
process.env.OPENAI_API_KEY = 'sk-should-not-leak';

const gpt = await import('../src/gpt.js');
const { run, get } = await import('../src/db.js');
const mkt = await import('../src/mkt.js');
const mktGpt = await import('../src/mkt-gpt.js');
const chat = await import('../src/gpt-chat.js');
const login = () => fs.writeFileSync(path.join(gpt.CODEX_HOME, 'in'), '1');
const until = async (fn, ms = 5000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 25)); } };

test('gpt: parses the device code, the login status and the errors', () => {
  const out = '\x1b[1mFollow these steps to sign in with ChatGPT using device code ABCD-EFGHI:\x1b[0m\n\n1. Open this link in your browser and sign in to your account\n   https://auth.openai.com/codex/device\n\n2. Enter this one-time code (expires in 15 minutes)\n   ABCD-EFGHI\n';
  assert.deepEqual(gpt.parseDeviceAuth(out), { url: 'https://auth.openai.com/codex/device', code: 'ABCD-EFGHI' });
  assert.equal(gpt.parseDeviceAuth('Starting…'), null);
  assert.deepEqual(gpt.parseStatus('Logged in using ChatGPT'), { connected: true, via: 'chatgpt' });
  assert.deepEqual(gpt.parseStatus('Not logged in'), { connected: false, via: '' });
  assert.match(gpt.explain('ERROR: You have hit your usage limit. Try again in 3h'), /Лимит подписки/);
  assert.match(gpt.explain('401 Unauthorized'), /не подключён/);
});

test('gpt: Codex gets only the environment it needs, never keys or tokens', () => {
  const env = gpt.codexEnv({ PATH: '/bin', HOME: '/h', OPENAI_API_KEY: 'sk', BOT_TOKEN: 't', ANTHROPIC_API_KEY: 'a', HTTPS_PROXY: 'http://p' });
  assert.deepEqual(Object.keys(env).sort(), ['CODEX_HOME', 'HOME', 'HTTPS_PROXY', 'NO_COLOR', 'PATH', 'RUST_LOG']);
});

test('gpt: sign-in by code shows the link and the code, then connects', async () => {
  const st = await gpt.startLogin();
  assert.deepEqual([st.login.url, st.login.code, st.connected], ['https://auth.openai.com/codex/device', 'WXYZ-12345', false]);
  await until(() => gpt.gptState().connected && !gpt.gptState().login);
  assert.equal((await gpt.logout()).connected, false);
});

test('gpt: status follows the login, asks work only when connected', async () => {
  assert.equal((await gpt.refreshStatus()).connected, false);
  assert.throws(() => mktGpt.requestReview(1), /Нет такого поста/);
  login();
  assert.equal((await gpt.refreshStatus()).connected, true);
  assert.match(await gpt.ask('Привет'), /^Ответ GPT: Привет/);
  await assert.rejects(gpt.ask('FAIL'), /Лимит подписки/);
});

test('mkt-gpt: a post put up for approval gets a review and a cover, both can be redone or removed', async () => {
  login(); await gpt.refreshStatus();
  const p = mkt.addPost({ network: 'instagram', text: 'Как ИИ-агент разбирает заявки за ночь' });
  assert.equal(get('SELECT image_state FROM mkt_posts WHERE id = ?', p.id).image_state, '', 'a draft gets nothing');
  mkt.updatePost(p.id, { status: 'ждёт Кая' });
  await until(() => { const r = mkt.postById(p.id); return r.image && r.review && !r.image_state && !r.review_state; });
  const r = mkt.postById(p.id);
  assert.match(r.review, /^Ответ GPT: Ты строгий редактор/);
  const file = mktGpt.coverFile(r);
  assert.ok(file.startsWith(mktGpt.IMG_DIR) && fs.existsSync(file));
  assert.deepEqual(gpt.imagesIn(path.join(gpt.CODEX_HOME, 'generated_images')), [], 'the picture is moved out of Codex');
  assert.match(mktGpt.coverPrompt(r), /вертикальная 4:5/);

  mktGpt.requestCover(p.id, 'синий фон, крупно «Заявки ночью»');
  assert.throws(() => mktGpt.requestCover(p.id), /уже рисуется/);
  await until(() => !mkt.postById(p.id).image_state);
  const r2 = mkt.postById(p.id);
  assert.notEqual(r2.image, r.image);
  assert.equal(fs.existsSync(file), false, 'the old cover is deleted');
  assert.equal(r2.image_prompt, 'синий фон, крупно «Заявки ночью»');

  mktGpt.dropCover(p.id);
  assert.equal(mkt.postById(p.id).image, null);
  assert.equal(mktGpt.coverFile({ image: '../mainframe.db' }), '', 'only files from the covers folder');
});

test('mkt-gpt: a video post gets no cover, a failed cover keeps the reason', async () => {
  login(); await gpt.refreshStatus();
  const v = mkt.addPost({ network: 'youtube', text: 'Сценарий ролика' });
  mkt.updatePost(v.id, { status: 'ждёт Кая' });
  await until(() => mkt.postById(v.id).review);
  assert.equal(mkt.postById(v.id).image, null);
  const f = mkt.addPost({ network: 'threads', text: 'FAIL' });
  mktGpt.requestCover(f.id);
  await until(() => mkt.postById(f.id).image_state === 'ошибка');
  assert.match(mkt.postById(f.id).image_error, /Лимит подписки/);
});

test('gpt-chat: the second opinion sees the last talk and shows up in the chat timeline', async () => {
  login(); await gpt.refreshStatus();
  const pid = Number(run("INSERT INTO projects (name, cwd, created_at) VALUES ('Лиза', '/tmp', ?)", Date.now()).lastInsertRowid);
  run("INSERT INTO runs (project_id, prompt, result, status, origin, started_at) VALUES (?, 'Сделай пост', 'Вот пост про агентов', 'done', 'ui', ?)", pid, Date.now() - 1000);
  const prompt = chat.askPrompt({ name: 'Лиза', runs: [{ prompt: 'Сделай пост', result: 'Вот пост' }], question: 'Согласен?' });
  assert.match(prompt, /Кай: Сделай пост\nЛиза: Вот пост/);
  const { id } = chat.askGpt(pid, '');
  await until(() => get('SELECT status FROM gpt_asks WHERE id = ?', id).status === 'done');
  const [a] = chat.asksAsRuns(pid);
  assert.equal(a.origin, 'gpt');
  assert.equal(a.prompt, chat.DEFAULT_Q);
  assert.match(a.result, /^Ответ GPT: Ты GPT, второе мнение/);
});
