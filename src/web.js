import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { authorized, browserSession, cookies, isLocal, safeEq, sameOrigin } from './web-auth.js';
import { fixedWindow, requestPeer } from './web-rate-limit.js';
import { createSession } from './web-sessions.js';
import { staticPublic, resolveStatic } from './webstatic.js';
import { ROOT, config } from './config.js';
import { get, addLog } from './db.js';
import { bus } from './bus.js';
import { ownerId } from './bot.js';
import { clientFile } from './modules.js';
import { verifyInitData, miniPage, miniCsp } from './miniapp.js';
import { widgetHtml, miniQuery } from './widgets.js';
import * as setup from './setup.js';
import * as modes from './modes.js';
import * as mailbox from './mailbox.js';
import * as google from './google.js';
import { photosOf, TYPE as PHOTO_TYPE } from './photos.js';
import { coverFile } from './mkt-gpt.js';
import { findRoute } from './router.js';
// The API: each file registers its routes when loaded.
import './routes/state.js';
import './routes/marketing.js';
import './routes/inbox.js';
import './routes/projects.js';
import './routes/home.js';
import './routes/settings.js';
import './routes/personal.js';
import './routes/tasks.js';
import './routes/pipeline.js';
import { baseUrl, connectState, connectStateFresh, saveMail } from './routes/settings.js';

export const PUBLIC = path.join(ROOT, 'public');
// The owner's own public pages (kept out of git), served over public/ (src/webstatic.js).
export const PERSONAL_PUBLIC = path.join(ROOT, 'personal', 'public');
export const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

// ---------- helpers ----------
export function send(res, code, body, headers = {}) {
  const isStr = typeof body === 'string' || Buffer.isBuffer(body);
  res.writeHead(code, { 'content-type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(isStr ? body : JSON.stringify(body));
}

export async function readBody(req, max = 1_000_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > max) throw new Error('Слишком большой запрос');
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

// ---------- server ----------
export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export function staticOwner(req) {
  const host = (req.headers.host || '').split(':')[0];
  if (isLocal(req) && ['127.0.0.1', 'localhost'].includes(host)) return true;
  return Boolean(browserSession(req));
}

export function serveStatic(res, pathname, req = null) {
  // personal/public/ first (the owner's own public pages), then public/.
  const normalized = path.posix.normalize(decodeURIComponent(pathname));
  const roots = normalized === '/glass/presets.js' ? [PUBLIC] : [PERSONAL_PUBLIC, PUBLIC];
  const hit = resolveStatic(roots, pathname === '/' ? '/index.html' : pathname);
  const mine = hit?.root === PERSONAL_PUBLIC;
  if (req && !mine && !staticPublic(pathname) && !staticOwner(req)) return send(res, 404, 'Не найдено');
  if (!hit) return send(res, 404, 'Не найдено');
  // A folder opens its index.html (/tour and /tour/ both work).
  if (hit.dir && !pathname.endsWith('/')) return send(res, 301, '', { location: `${pathname}/` });
  const file = hit.file;
  if (!file) return send(res, 404, 'Не найдено');
  const headers = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  // The page holds the key to the Mac: scripts only from here and from Telegram's Mini App SDK.
  if (file.endsWith('.html')) headers['content-security-policy'] = CSP;
  res.writeHead(200, headers);
  // The remote's shell and manifest carry the default name «Некит»: show ASSISTANT_NAME instead.
  if ((file === path.join(PUBLIC, 'glass', 'index.html') || file.endsWith('manifest.webmanifest')) && config.assistantName !== 'Некит') {
    return res.end(fs.readFileSync(file, 'utf8').replaceAll('Некит', config.assistantName.replace(/[<>"&\\]/g, '')));
  }
  fs.createReadStream(file).pipe(res);
}

export const eventStreams = new Set();
export function closeEventStreams() { for (const res of eventStreams) res.end(); }

export function sse(req, res, who) {
  eventStreams.add(res);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write('retry: 3000\n\n');
  const stillAuthorized = () => who !== 'session' || Boolean(browserSession(req));
  const onChange = (e) => stillAuthorized() ? res.write(`data: ${JSON.stringify(e)}\n\n`) : res.end();
  const ping = setInterval(() => stillAuthorized() ? res.write(': ping\n\n') : res.end(), 25000);
  bus.on('change', onChange);
  // The response's close is the one that fires when the browser or Caddy drops the stream;
  // without it dead streams piled up on the bus (101 listeners, audit 6.12.2026).
  const done = () => { eventStreams.delete(res); clearInterval(ping); bus.off('change', onChange); };
  res.once('close', done);
  req.once('close', done);
  res.once('error', done);
}

// ---------- first-run wizard (src/setup.js) ----------
export const SETUP_API = {
  'GET state': () => setup.setupState(),
  'POST profile': (b) => setup.saveProfile(b),
  'POST bot': (b) => setup.saveBot(b),
  'POST model': (b) => setup.saveModel(b),
  'POST model-test': (b) => setup.checkModel(b),
  'POST claude-start': () => setup.claudeStart(),
  'POST claude-code': (b) => setup.claudeCode(b),
  'GET connect': () => connectStateFresh(),
  'POST connect-done': () => setup.connectDone(),
  'POST claude-token': (b) => setup.claudeTokenPaste(b),
  'POST mode': (b) => { modes.saveMode(b.mode); return setup.setupState(); },
  'POST mail': (b) => saveMail(b),
  'POST mail-preset': (b) => ({ preset: mailbox.presetFor(b.address) }),
  'POST google-client': (b) => { google.saveGoogleClient(b); return connectState(); },
  'POST google-start': (b) => google.googleStart(b),
  'POST google-finish': async (b) => { await google.googleFinish(b); return connectState(); },
  'POST finish': () => {
    const out = setup.finish(() => process.kill(process.pid, 'SIGTERM'));
    const bridge = modes.currentMode() === 'both' && config.publicUrl ? modes.bridgeCommands(config.publicUrl) : null;
    return { ...out, bridge, dashboard: makeLoginLink() };
  },
};
export async function handleSetup(req, res, url) {
  if (!setup.setupOpen()) {
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Настройка уже завершена' });
    return send(res, 404, 'Настройка уже завершена. Пульт открывается по ссылке из бота.');
  }
  if (!url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
  if (!sameOrigin(req)) return send(res, 403, { error: 'Нет доступа' });
  const body = req.method === 'POST' ? await readBody(req, 100_000) : {};
  const name = url.pathname.slice('/api/setup/'.length);
  if (req.method === 'POST' && name === 'login') {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const sid = setup.setupLogin(ip, body.code);
    return send(res, 200, { ok: true }, { 'set-cookie': `mf_setup=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${isLocal(req) ? '' : '; Secure'}` });
  }
  if (!setup.setupAuthorized(cookies(req).mf_setup)) return send(res, 401, { error: 'Сначала введи фразу' });
  const h = SETUP_API[`${req.method} ${name}`];
  if (!h) return send(res, 404, { error: 'Нет такого шага' });
  return send(res, 200, (await h(body)) ?? { ok: true });
}

// Sign-in from a plain browser. The page asks, the bot shows the owner «Пустить этот браузер?» with a
// button, and the waiting page gets the long-lived cookie on its next poll. Works on any device: no link
// to open in the right browser. /login in the bot still gives a one-time link (10 minutes) as a fallback.
export const loginCodes = new Map();
export const pendingLogins = new Map();
export const loginGlobal = fixedWindow({limit:4, interval:15*60_000});
export const loginPeer = fixedWindow({limit:2, interval:10*60_000});
export const bridgeGlobal = fixedWindow({limit:40, interval:60_000});
export const bridgePeer = fixedWindow({limit:12, interval:60_000});
export function makeLoginLink() {
  const base = config.publicUrl;
  if (!base?.startsWith('https://')) return null;
  for (const [c, exp] of loginCodes) if (exp < Date.now()) loginCodes.delete(c);
  const code = crypto.randomBytes(24).toString('base64url');
  loginCodes.set(code, Date.now() + 10 * 60_000);
  return `${base.replace(/\/$/, '')}/?login=${code}`;
}
// A short name of the device for the owner's question: «Mac, Chrome».
export function deviceOf(req) {
  const ua = String(req.headers['user-agent'] || '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'устройство';
  const br = /Telegram/.test(ua) ? 'Telegram' : /YaBrowser/.test(ua) ? 'Яндекс Браузер' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'браузер';
  return `${os}, ${br}`;
}
export function approveLogin(id) {
  const p = pendingLogins.get(id);
  if (!p || p.exp < Date.now()) return false;
  p.approved = true;
  return true;
}
export async function requestLogin(req) {
  for (const [k, p] of pendingLogins) if (p.exp < Date.now()) pendingLogins.delete(k);
  const id = crypto.randomBytes(16).toString('base64url');
  pendingLogins.set(id, { exp: Date.now() + 10 * 60_000, approved: false });
  const { sendOwner } = await import('./bot.js');
  const where = deviceOf(req).replace(/[<>&]/g, '');
  await sendOwner(`🔑 Вход в пульт: <b>${where}</b>\nПустить этот браузер? Если это не ты, ничего не нажимай.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Пустить', callback_data: `login:${id}` }]] } });
  addLog('system', `Пульт: запрос на вход (${where})`);
  return { ok: true, id };
}
export const tokenCookie = (req) => {
  const s = createSession(deviceOf(req), config.dashboardToken);
  return `mf_token=${s.cookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${s.maxAge}${isLocal(req) ? '' : '; Secure'}`;
};

export function startWeb() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      // The short-lived login link is redeemed into a separate browser session.
      const lc = url.searchParams.get('login');
      if (lc) {
        const exp = loginCodes.get(lc);
        loginCodes.delete(lc);
        if (exp && exp > Date.now()) {
          addLog('system', 'Пульт: вход по одноразовой ссылке');
          return send(res, 302, '', { location: '/', 'set-cookie': tokenCookie(req) });
        }
        return send(res, 302, '', { location: '/app?expired=1' });
      }
      // A browser asks to sign in: the question goes only to the owner's own Telegram.
      if (url.pathname === '/api/login-request' && req.method === 'POST') {
        if (!sameOrigin(req)) return send(res, 403, { error: 'Нет доступа' });
        if (!loginPeer(requestPeer(req)) || !loginGlobal('all')) return send(res, 429, { error:'Слишком много запросов. Открой пульт командой /login в боте или попробуй позже.' });
        try { return send(res, 200, await requestLogin(req)); } catch (e) { return send(res, 500, { error: `Не отправилось: ${e.message.slice(0, 120)}` }); }
      }
      // The waiting page asks every 2 seconds; once the owner said yes it gets the cookie, once.
      if (url.pathname === '/api/login-poll' && req.method === 'GET') {
        if (req.headers['x-mf-client'] !== '1') return send(res, 403, { error: 'Нет доступа' });
        const p = pendingLogins.get(String(url.searchParams.get('id') || ''));
        if (!p || p.exp < Date.now()) return send(res, 200, { expired: true });
        if (!p.approved) return send(res, 200, { wait: true });
        pendingLogins.delete(String(url.searchParams.get('id')));
        addLog('system', 'Пульт: вход разрешён в Telegram');
        return send(res, 200, { ok: true }, { 'set-cookie': tokenCookie(req) });
      }
      const t = url.searchParams.get('token');
      if (t && safeEq(t, config.dashboardToken)) {
        return send(res, 302, '', { location: '/', 'set-cookie': tokenCookie(req) });
      }
      // Dashboard files of optional modules (only the ones each module declared).
      const mf = url.pathname.match(/^\/modules\/([\w-]+)\/([\w.-]+)$/);
      if (mf) {
        const file = clientFile(mf[1], mf[2]);
        if (!file) return send(res, 404, 'Не найдено');
        res.writeHead(200, { 'content-type': file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
        return fs.createReadStream(file).pipe(res);
      }
      // Connecting a computer: the script with a one-time code, then the computer's key (src/modes.js).
      const br = url.pathname.match(/^\/bridge\/([\w-]{20,40})\/(mac\.sh|windows\.ps1)$/);
      if (br && req.method === 'GET') {
        const script = modes.bridgeScript(br[1], br[2] === 'windows.ps1' ? 'windows' : 'mac', baseUrl(req));
        if (!script) return send(res, 404, 'echo "Код устарел или уже использован. Возьми новую команду в пульте: Ещё → Система → Компьютер"');
        return send(res, 200, script, { 'content-type': 'text/plain; charset=utf-8' });
      }
      if (url.pathname === '/bridge/register' && req.method === 'POST') {
        if (!bridgePeer(requestPeer(req)) || !bridgeGlobal('all')) return send(res, 429, { error:'Слишком много попыток привязки' });
        return send(res, 200, modes.bridgeRegister(await readBody(req, 20_000)));
      }
      // The widgets as a Telegram Mini App (src/miniapp.js): the page is public and empty,
      // its data only for the owner's signed Telegram initData.
      const wm = url.pathname.match(/^\/w\/([\w-]{2,30})$/);
      if (wm && req.method === 'GET') {
        const html = widgetHtml(wm[1]);
        if (!html) return send(res, 404, 'Нет такого экрана');
        const nonce = crypto.randomBytes(16).toString('base64');
        return send(res, 200, miniPage(html, wm[1], nonce), { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': miniCsp(nonce), 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      }
      if (url.pathname === '/w/api' && req.method === 'POST') {
        if (req.headers['x-mf-client'] !== '1') return send(res, 403, { error: 'Нет доступа' });
        const body = await readBody(req, 20_000);
        const user = verifyInitData(body.initData, config.botToken);
        if (!user || !ownerId() || String(user.id) !== String(ownerId())) return send(res, 401, { error: 'Открой из бота: этот экран только для владельца' });
        return send(res, 200, { data: await miniQuery(String(body.q || '').slice(0, 100)) });
      }
      // First-run wizard: only while SETUP_CODE is set and the setup is not finished.
      if (url.pathname === '/setup' || url.pathname.startsWith('/setup/') || url.pathname.startsWith('/api/setup/')) return await handleSetup(req, res, url);
      if (url.pathname === '/' && setup.setupOpen() && !cookies(req).mf_token) return send(res, 302, '', { location: '/setup/' });
      if (!url.pathname.startsWith('/api/')) {
        // The owner gets the dashboard at /; everyone else gets the public page about it (/promo/, if
        // there is one in personal/public/ or public/), else the dashboard shell with its sign-in.
        // The dashboard itself is also at /app: the sign-in screen and the Telegram Mini App open it there.
        if ((url.pathname === '/' || url.pathname === '/index.html') && !staticOwner(req) && resolveStatic([PERSONAL_PUBLIC, PUBLIC], '/promo/index.html')) return serveStatic(res, '/promo/index.html', req);
        // The dashboard is the glass one in public/glass/.
        if (['/', '/index.html', '/app', '/app/'].includes(url.pathname)) return serveStatic(res, '/glass/index.html', req);
        return serveStatic(res, url.pathname, req);
      }
      const who = authorized(req);
      if (!who) return send(res, 401, { error: 'Нет доступа. Открой через бота или по ссылке с токеном.' });
      if (url.pathname === '/api/events') return sse(req, res, who);
      const ph = /^\/api\/runs\/(\d+)\/photo\/(\d+)$/.exec(url.pathname);
      if (ph && req.method === 'GET') {
        const file = photosOf(get('SELECT result FROM runs WHERE id = ?', Number(ph[1]))?.result)[Number(ph[2])];
        if (!file) return send(res, 404, { error: 'Нет картинки' });
        res.writeHead(200, { 'content-type': PHOTO_TYPE[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' });
        return fs.createReadStream(file).pipe(res);
      }
      const cv = /^\/api\/mkt\/posts\/(\d+)\/image$/.exec(url.pathname);
      if (cv && req.method === 'GET') {
        const file = coverFile(get('SELECT image FROM mkt_posts WHERE id = ?', Number(cv[1])));
        if (!file) return send(res, 404, { error: 'Нет обложки' });
        res.writeHead(200, { 'content-type': PHOTO_TYPE[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' });
        return fs.createReadStream(file).pipe(res);
      }
      const r = findRoute(req.method, url.pathname);
      if (!r) return send(res, 404, { error: 'Нет такого метода' });
      const { p } = r;
      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req, req.url.startsWith('/api/upload') ? 30_000_000 : 1_000_000) : {};
      const validated = {};
      for (const [key, value] of Object.entries({p, body, query:Object.fromEntries(url.searchParams)})) {
        if (!r.schema?.[key]) continue;
        const v = r.schema[key].safeParse(value);
        if (!v.success) return send(res, 400, { error:'Неверные параметры запроса' });
        validated[key] = v.data;
      }
      const out = await r.handler({ req, url, p, body, who, ...validated });
      return send(res, 200, out ?? { ok: true });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  });
  // Resolves once the port is ours. A second copy (e.g. launchd plus a manual `npm start`)
  // fails here, before it can start a duplicate bot, tunnel or Telegram connection.
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      console.log(`\n  Мейнфрейм: http://${config.host}:${config.port}`);
      if (!ownerId() && config.botToken) console.log(`  Код привязки бота: /start ${config.pairingCode}`);
      resolve(server);
    });
  });
}
