// GPT по подписке ChatGPT (Kai 7.12.2026): второй исполнитель рядом с Claude там, где он даёт своё:
// обложки к постам (модель картинок), второе мнение в чате с агентами, проверка постов перед «да».
// Не API-ключ, а подписка: работает через официальный Codex CLI (пакет @openai/codex) со входом
// через ChatGPT по одноразовому коду. Каждый вызов: `codex exec` в пустой папке, только чтение,
// без шелла и плагинов, с минимальным окружением (никаких токенов мейнфрейма). Вызовы идут по одному:
// картинки Codex кладёт в общую папку, и так понятно, чья картинка новая. Тратит лимиты подписки.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, DATA_DIR } from './config.js';
import { bus } from './bus.js';

export const CODEX_HOME = path.join(DATA_DIR, 'codex');
const localBin = path.join(ROOT, 'node_modules', '.bin', 'codex');
const BIN = process.env.CODEX_BIN || (fs.existsSync(localBin) ? localBin : 'codex');
const MODEL = String(process.env.GPT_MODEL || '').trim();
export const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

// Только то, что нужно Codex: путь, дом, язык, прокси и сертификаты. Токены бота, ключи и пароли
// мейнфрейма в процесс GPT не попадают; OPENAI_API_KEY тоже нет, иначе счёт ушёл бы на API.
const PASS = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy'];
export function codexEnv(src = process.env) {
  const env = Object.fromEntries(PASS.filter((k) => src[k]).map((k) => [k, src[k]]));
  return { ...env, CODEX_HOME, NO_COLOR: '1', RUST_LOG: 'error' };
}

export const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

// «Follow these steps…: 1. Open this link … https://auth.openai.com/codex/device 2. Enter this one-time code ABCD-EFGHI»
export function parseDeviceAuth(text) {
  const t = stripAnsi(text);
  const url = (t.match(/https:\/\/\S+/) || [])[0]?.replace(/[).,]+$/, '') || '';
  const code = (t.match(/\b[A-Z0-9]{4,5}-[A-Z0-9]{4,6}\b/) || [])[0] || '';
  return url && code ? { url, code } : null;
}
// `codex login status`: «Logged in using ChatGPT», «Logged in using an API key», «Not logged in».
export function parseStatus(text) {
  const t = stripAnsi(text);
  if (/not logged in/i.test(t) || !/logged in/i.test(t)) return { connected: false, via: '' };
  return { connected: true, via: /chatgpt/i.test(t) ? 'chatgpt' : /api key/i.test(t) ? 'apikey' : '' };
}
// Понятная ошибка вместо хвоста логов Codex.
export function explain(text) {
  const t = stripAnsi(text);
  if (/not logged in|login|401|unauthori[sz]ed|refresh token/i.test(t)) return 'GPT не подключён или вход истёк: Система → GPT → Подключить';
  if (/usage limit|rate limit|429|quota|limit reached/i.test(t)) return 'Лимит подписки ChatGPT на ближайшие часы исчерпан, попробуй позже';
  const last = t.split('\n').map((l) => l.trim()).filter(Boolean).filter((l) => !/^warning/i.test(l)).slice(-2).join(' ');
  return last ? `GPT: ${last.slice(0, 300)}` : 'GPT не ответил';
}

function exec(args, { stdin = '', timeoutMs = 240_000, cwd, signal } = {}) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false;
    const p = spawn(BIN, args, { cwd, env: codexEnv(), signal, stdio: ['pipe', 'pipe', 'pipe'] });
    const finish = (code) => { if (done) return; done = true; clearTimeout(timer); resolve({ code, out, err }); };
    const timer = setTimeout(() => { err += '\nвремя вышло'; p.kill('SIGKILL'); }, timeoutMs);
    p.stdout.on('data', (d) => { out += d; if (out.length > 200_000) out = out.slice(-100_000); });
    p.stderr.on('data', (d) => { err += d; if (err.length > 200_000) err = err.slice(-100_000); });
    p.on('error', (e) => { err += `\n${e.code === 'ENOENT' ? 'Codex CLI не установлен (npm ci)' : e.message}`; if (e.name !== 'AbortError') finish(-1); });
    p.on('close', finish);
    p.stdin.on('error', () => {});
    p.stdin.end(stdin);
  });
}

// По одному вызову за раз.
const queue = () => {
  let chain = Promise.resolve();
  return (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };
};
const serial = queue();
const serialText = queue();

// ---------- вход по коду ----------
const st = { connected: false, via: '', checkedAt: 0, error: '', login: null };
let loginProc = null;
export const gptState = () => ({ connected: st.connected, via: st.via, checkedAt: st.checkedAt, error: st.error, login: st.login && st.login.expiresAt > Date.now() ? st.login : null });

export async function refreshStatus() {
  fs.mkdirSync(CODEX_HOME, { recursive: true, mode: 0o700 });
  const r = await exec(['login', 'status'], { timeoutMs: 20_000 });
  const was = st.connected;
  Object.assign(st, parseStatus(`${r.out}\n${r.err}`), { checkedAt: Date.now(), error: r.code === -1 ? explain(r.err) : '' });
  if (was !== st.connected) bus.change('gpt');
  return gptState();
}

// Запускает `codex login --device-auth` и отдаёт ссылку с кодом. Процесс ждёт, пока Кай введёт код
// (код живёт 15 минут), потом сам сохраняет вход в CODEX_HOME.
export function startLogin() {
  if (loginProc && st.login) return Promise.resolve(gptState());
  fs.mkdirSync(CODEX_HOME, { recursive: true, mode: 0o700 });
  return new Promise((resolve, reject) => {
    let buf = '', settled = false;
    const p = spawn(BIN, ['login', '--device-auth'], { env: codexEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    loginProc = p;
    const kill = setTimeout(() => p.kill('SIGTERM'), 16 * 60_000);
    const fail = (msg) => { if (!settled) { settled = true; reject(new Error(msg)); } };
    const read = (d) => {
      buf += d;
      const got = !settled && parseDeviceAuth(buf);
      if (got) { settled = true; st.login = { ...got, expiresAt: Date.now() + 15 * 60_000 }; st.error = ''; bus.change('gpt'); resolve(gptState()); }
    };
    p.stdout.on('data', read);
    p.stderr.on('data', read);
    p.on('error', (e) => { loginProc = null; fail(e.code === 'ENOENT' ? 'Codex CLI не установлен (npm ci)' : e.message); });
    p.on('close', async (code) => {
      clearTimeout(kill); loginProc = null; st.login = null;
      if (!settled) fail(/not enabled|disabled|not allowed/i.test(buf) ? 'ChatGPT не разрешает вход по коду: включи его в настройках ChatGPT → Безопасность' : explain(buf));
      else if (code !== 0) st.error = explain(buf);
      await refreshStatus().catch(() => {});
      bus.change('gpt');
    });
    setTimeout(() => { if (!settled) { p.kill('SIGTERM'); fail('Codex не выдал код входа за 30 секунд'); } }, 30_000);
  });
}

export async function logout() {
  if (loginProc) loginProc.kill('SIGTERM');
  await exec(['logout'], { timeoutMs: 20_000 });
  return refreshStatus();
}

// ---------- вызовы ----------
const baseArgs = (dir, out) => ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules',
  '-s', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'plugins', '--color', 'never',
  ...(MODEL ? ['-m', MODEL] : []), '-C', dir, '-o', out];

async function call(prompt, extra = [], timeoutMs = 240_000, signal, images = []) {
  signal?.throwIfAborted();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gpt-'));
  const out = path.join(dir, 'answer.txt');
  try {
    const attachments = images.flatMap(({ name, bytes }, i) => {
      const ext = path.extname(name).toLowerCase();
      if (!IMG_EXT.has(ext) || !Buffer.isBuffer(bytes) || bytes.length > 8_000_000) return [];
      const file = path.join(dir, `image-${i}${ext}`);
      fs.writeFileSync(file, bytes, { mode: 0o600 });
      return ['--image', file];
    });
    const r = await exec([...baseArgs(dir, out), ...extra, ...attachments, '-'], { stdin: prompt, timeoutMs, cwd: dir, signal });
    signal?.throwIfAborted();
    const answer = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim() : '';
    if (r.code !== 0 || (!answer && !extra.length)) {
      const msg = explain(`${r.err}\n${r.out}`);
      if (/не подключён/.test(msg) && st.connected) { st.connected = false; bus.change('gpt'); }
      throw new Error(msg);
    }
    return answer;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Текстовый ответ GPT. */
export const ask = (prompt, { timeoutMs, signal, images } = {}) => serialText(() => call(String(prompt), [], timeoutMs, signal, images));

// Картинки Codex складывает в CODEX_HOME/generated_images/<сессия>/: берём файлы, которых не было до вызова.
export function imagesIn(dir) {
  const out = [];
  const walk = (d, depth) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && IMG_EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
    }
  };
  walk(dir, 0);
  return out;
}
export function newestNew(before, after) {
  const seen = new Set(before);
  return after.filter((p) => !seen.has(p)).map((p) => { try { return [p, fs.statSync(p).mtimeMs]; } catch { return null; } })
    .filter(Boolean).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

/** Одна картинка по заданию: копируется в dest (без расширения, оно берётся у файла), путь в ответе. */
export const image = (prompt, dest) => serial(async () => {
  const gen = path.join(CODEX_HOME, 'generated_images');
  const before = imagesIn(gen);
  const note = await call(String(prompt), ['--enable', 'image_generation'], 360_000);
  const file = newestNew(before, imagesIn(gen));
  if (!file) throw new Error(note ? `GPT не нарисовал картинку: ${note.slice(0, 200)}` : 'GPT не нарисовал картинку');
  const target = `${dest}${path.extname(file).toLowerCase()}`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(file, target);
  fs.rmSync(file, { force: true });
  return { file: target, note };
});

// Статус при старте (одна быстрая локальная команда, без сети).
setTimeout(() => { refreshStatus().catch(() => {}); }, 3000).unref?.();
