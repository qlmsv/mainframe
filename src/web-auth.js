import crypto from 'node:crypto';
import {config} from './config.js';
import {now} from './db.js';
import {ownerId} from './bot.js';
import {readSession} from './web-sessions.js';

// ---------- auth ----------
export const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export const browserSession = (req) => readSession(cookies(req).mf_token, config.dashboardToken);

export function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter(([k]) => k));
}

export function isLocal(req) {
  const ip = req.socket.remoteAddress || '';
  const proxied = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.headers['cf-ray'];
  return !proxied && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);
}

// Telegram Mini App initData: HMAC-SHA256 with key HMAC("WebAppData", bot_token).
function telegramUser(initData) {
  if (!initData || !config.botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(config.botToken).digest();
  const calc = crypto.createHmac('sha256', key).update(dataCheck).digest('hex');
  if (!safeEq(calc, hash)) return null;
  const age = now() / 1000 - Number(params.get('auth_date'));
  if (!Number.isFinite(age) || age < -60 || age > 86400) return null;
  try {
    return JSON.parse(params.get('user'));
  } catch {
    return null;
  }
}

// Blocks DNS rebinding and cross-site requests from other pages open in the browser:
// a foreign page cannot set custom headers without a CORS preflight, which we never allow.
export function sameOrigin(req) {
  if (req.headers['x-mf-client'] !== '1') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export function authorized(req) {
  if (!sameOrigin(req)) return null;
  const host = (req.headers.host || '').split(':')[0];
  if (isLocal(req) && ['127.0.0.1', 'localhost'].includes(host)) return 'local';
  if (browserSession(req)) return 'session';
  const token = req.headers['x-mf-token'];
  if (token && safeEq(String(token), config.dashboardToken)) return 'token';
  const user = telegramUser(req.headers['x-tg-init-data']);
  if (user && ownerId() && String(user.id) === String(ownerId())) return 'telegram';
  return null;
}
