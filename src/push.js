// Web push for the installed dashboard (PC and phone): the owner gets the same important news
// as in Telegram, and a tap opens the right place of the pult. Subscriptions live in kv, the
// VAPID key pair in data/push-vapid.secret (created once, never shown).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import webpush from 'web-push';
import { DATA_DIR, ROOT, config } from './config.js';
import { get, kvGet, kvSet, addLog } from './db.js';
import { bus } from './bus.js';
import { onRunFinished } from './agent.js';
import { onInboxUpdate } from './dispatcher.js';

// The key lives in DATA_DIR. Older installs kept it in ROOT/data whatever DATA_DIR said: keep using that
// file, or every subscribed device would stop getting pushes.
const LEGACY_KEY_FILE = path.join(ROOT, 'data', 'push-vapid.secret');
const KEY_FILE = fs.existsSync(LEGACY_KEY_FILE) ? LEGACY_KEY_FILE : path.join(DATA_DIR, 'push-vapid.secret');
const SUBS = 'push_subs';

// What can ring, with the default for a new device. The pult shows the same list as switches.
export const KINDS = {
  ask: { title: 'Ждёт твоего решения', on: true },
  done: { title: 'ИИ закончил задачу', on: true },
  urgent: { title: 'Срочное от ИИ', on: true },
  inbox: { title: 'Важные сообщения', on: true },
  lead: { title: 'Новые заявки', on: true },
  post: { title: 'Публикации', on: false },
};

let vapid = null;
function keys() {
  if (vapid) return vapid;
  try { vapid = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')); } catch { /* no key yet */ }
  if (!vapid?.publicKey) {
    vapid = webpush.generateVAPIDKeys();
    fs.writeFileSync(KEY_FILE, JSON.stringify(vapid), { mode: 0o600 });
    addLog('system', 'Пуш-уведомления: созданы ключи');
  }
  webpush.setVapidDetails(config.publicUrl || 'https://localhost', vapid.publicKey, vapid.privateKey);
  return vapid;
}

export const publicKey = () => keys().publicKey;
const subs = () => kvGet(SUBS, []);
const save = (list) => kvSet(SUBS, list.slice(-20));
const prefsOf = (p = {}) => Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, typeof p[k] === 'boolean' ? p[k] : v.on]));

export function subscribe({ sub, prefs, device } = {}) {
  if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false, error: 'Нет подписки' };
  const list = subs().filter((s) => s.sub.endpoint !== sub.endpoint);
  const old = subs().find((s) => s.sub.endpoint === sub.endpoint);
  list.push({ sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, prefs: prefsOf(prefs || old?.prefs), device: String(device || 'Устройство').slice(0, 60), at: old?.at || Date.now() });
  save(list);
  return { ok: true, prefs: prefsOf(prefs || old?.prefs) };
}
export function unsubscribe(endpoint) {
  save(subs().filter((s) => s.sub.endpoint !== endpoint));
  return { ok: true };
}
// A short id for a device: the endpoint itself stays on the server.
const idOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 12);
export function status(endpoint) {
  const s = subs().find((x) => x.sub.endpoint === endpoint);
  return {
    key: publicKey(), on: Boolean(s), prefs: prefsOf(s?.prefs), kinds: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.title])),
    devices: subs().length, list: subs().map((x) => ({ id: idOf(x.sub.endpoint), device: x.device, at: x.at, me: x.sub.endpoint === endpoint })),
  };
}
export function remove(id) {
  save(subs().filter((s) => idOf(s.sub.endpoint) !== String(id)));
  return { ok: true };
}

// Decisions still waiting (the same rule as /api/home): the app icon shows this number.
function waiting() {
  return get(`SELECT COUNT(*) n FROM runs r WHERE r.status = 'done' AND r.finished_at > ? AND r.result LIKE '%[[кнопки:%'
    AND NOT EXISTS (SELECT 1 FROM runs x WHERE x.project_id = r.project_id AND x.id > r.id AND x.origin IN ('bot', 'ui'))`, Date.now() - 86400000)?.n || 0;
}

// Plain text for a notification: no [[markers]], markdown, tags or long runs of spaces.
const plain = (s, n) => String(s || '').replace(/\[\[[^\]]*\]\]/g, '').replace(/<[^>]+>/g, '').replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

// The bell in the pult: the last 60 notifications of 7 days, whether or not a device got them.
const FEED = 'push_feed';
export const feed = () => kvGet(FEED, []).filter((n) => n.at > Date.now() - 7 * 86400000);
function remember(n) {
  // The same thing again (a new answer of the same employee) replaces its older line.
  const list = feed().filter((x) => !(n.tag && x.tag === n.tag));
  list.unshift(n);
  kvSet(FEED, list.slice(0, 60));
  bus.change('notif');
}

export async function pushOwner(kind, { title, body = '', url = '/app#home', tag } = {}) {
  if (tag !== 'test') remember({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, title: plain(title, 80), body: plain(body, 240), url, tag: tag || null, at: Date.now() });
  const list = subs().filter((s) => prefsOf(s.prefs)[kind]);
  if (!list.length) return 0;
  keys();
  const payload = JSON.stringify({ title: plain(title, 80), body: plain(body, 240), url, tag: tag || kind, badge: waiting() });
  let sent = 0;
  const dead = new Set();
  await Promise.all(list.map(async (s) => {
    try {
      await webpush.sendNotification(s.sub, payload, { TTL: 86400, urgency: ['ask', 'urgent'].includes(kind) ? 'high' : 'normal', timeout: 10000 });
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) dead.add(s.sub.endpoint);
      else addLog('error', `Пуш не ушёл (${s.device}): ${String(e.statusCode || e.message).slice(0, 120)}`);
    }
  }));
  if (dead.size) save(subs().filter((s) => !dead.has(s.sub.endpoint)));
  return sent;
}

export const test = () => pushOwner('ask', { title: 'Уведомления работают', body: 'Так будут приходить решения, итоги работы ИИ и заявки.', url: '/app#home', tag: 'test' });

const QUIET_RE = /^\s*\[\[(?:тихо|quiet)\]\]\s*$/im;
const TASK_RE = /^\[Задача по расписанию «(.+?)»\]/;

// Finished runs. A run the owner started from Telegram answers him there, so it does not ring twice.
onRunFinished(async (r, project) => {
  if (r.inbox_id || r.origin === 'bot' || r.origin === 'inbox') return;
  if (!['done', 'error'].includes(r.status) || QUIET_RE.test(r.result || '')) return;
  const result = String(r.result || '');
  const lines = result.split('\n').map((l) => plain(l, 240)).filter(Boolean);
  const task = TASK_RE.exec(r.prompt || '')?.[1];
  const who = task ? `По расписанию: ${task}` : project.name;
  // A tap opens the decision itself, or the employee with this answer.
  const url = `/app#team?proj=${project.id}`;
  if (r.status === 'error') return pushOwner('done', { title: `${who}: не получилось`, body: lines[0] || 'Ошибка', url, tag: `p${project.id}` });
  if (/\[\[кнопки:/i.test(result)) return pushOwner('ask', { title: `${who} ждёт решения`, body: lines[lines.length - 1] || lines[0] || '', url: `/app#home?ask=${r.id}&proj=${project.id}`, tag: `ask${project.id}` });
  return pushOwner('done', { title: `${who}: готово`, body: lines[0] || '', url, tag: `p${project.id}` });
});

// Inbox items the dispatcher shows to the owner (not the quiet notes, not «подождёт»).
onInboxUpdate(async (item, reason) => {
  if (!['routed', 'batch', 'auto_forwarded', 'auto_replied', 'run_done'].includes(reason)) return;
  if (item.urgency === 'подождёт') return;
  const where = item.source === 'mail' ? 'Почта' : 'Сообщение';
  return pushOwner('inbox', { title: `${where}: ${plain(item.name, 50) || 'новое'}`, body: item.text || '', url: `/app#inbox?msg=${item.id}`, tag: `in${item.id}` });
});
