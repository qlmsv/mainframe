// @ts-check
// Sends to the outside world that the mainframe makes itself (a letter after «Отправить», a reply
// from «Входящие», a post «Сейчас»):
//   - a repeat key: hash(channel, recipient, text) + run id. The same key within 24 hours is not sent
//     again, the earlier result comes back (double taps, retries after a restart);
//   - an undo window: after the button the send waits SEND_UNDO_SEC seconds (default 15) with an
//     «Отменить» button. The pending send is a row in the database, so a restart does not lose it.
// Not covered: what a session sends directly through the telegram MCP server (an outside Python
// process) or other MCP tools; those go through the owner's «да» in the conversation instead.
import crypto from 'node:crypto';
import { config } from './config.js';
import { get, run, all, now, addLog, redact } from './db.js';
import { bus } from './bus.js';
import { logged } from './oops.js';

const DAY = 86400000;
export const UNCERTAIN_SEND = 'Доставка не подтверждена. Проверь отправленные сообщения в исходном сервисе; повтор заблокирован.';
export class SendUncertain extends Error {
  constructor() { super(UNCERTAIN_SEND); this.name = 'SendUncertain'; }
}
// Throw only when validation failed locally or a provider positively rejected the operation BEFORE delivery.
export class SendNotAttempted extends Error {}
export function sendFailedBeforeDelivery(e) {
  if (e instanceof SendNotAttempted) return true;
  // Nodemailer supplies typed SMTP failures before accepting the DATA payload.
  // A socket reset, timeout, SMTP DATA error or unknown response can mean the service did accept it.
  const code = String(e?.code || '');
  const smtp = Number(e?.responseCode);
  const cmd = String(e?.command || '').toUpperCase();
  return Number.isInteger(smtp) && smtp >= 400 && smtp < 600
    && ((code === 'EAUTH' && /^AUTH(?:\s|$)/.test(cmd))
      || (code === 'EENVELOPE' && (cmd === 'MAIL FROM' || cmd === 'RCPT TO')));
}

function recordSendFailure(id, e) {
  const failed = sendFailedBeforeDelivery(e);
  const error = failed ? redact(String(e?.message || e)).slice(0, 300) : UNCERTAIN_SEND;
  run('UPDATE outbox SET status = ?, error = ?, done_at = ? WHERE id = ?', failed ? 'failed' : 'uncertain', error, now(), id);
  bus.change('outbox', id);
  return failed ? e : new SendUncertain();
}

const executors = {}; // kind -> async (payload) => result
const activeSends = new Set();
let stopping = false;
function trackSend(promise) {
  activeSends.add(promise);
  void promise.then(() => activeSends.delete(promise), () => activeSends.delete(promise));
  return promise;
}
export const registerSender = (kind, fn) => { executors[kind] = fn; };

export const sendKey = (channel, target, text, runId = null) => crypto.createHash('sha256')
  .update(`${channel}\n${target}\n${String(text || '').replace(/\s+/g, ' ').trim()}\n${runId ?? ''}`).digest('hex').slice(0, 32);

// Uncertain and in-flight sends do not expire. Expiring uncertainty would eventually permit a duplicate.
export function previousSend(key) {
  return get(`SELECT * FROM outbox WHERE key = ? AND (
    status IN ('pending','sending','uncertain') OR (status = 'sent' AND created_at > ?)
  ) ORDER BY status = 'uncertain' DESC, id DESC LIMIT 1`, key, Date.now() - DAY);
}

// Unconfirmed delivery is never silently turned into retryable failure.
export async function sendOnce({ kind, channel, target, text, runId = null, payload = {} }, fn) {
  if (stopping) throw new SendNotAttempted('Мейнфрейм останавливается');
  const key = sendKey(channel, target, text, runId);
  const prev = previousSend(key);
  if (prev?.status === 'uncertain') throw new SendUncertain();
  if (prev?.status === 'sent') {
    addLog('system', `Повтор отправки (${channel} → ${target}) за сутки не отправляю`);
    const saved = prev.result ? JSON.parse(prev.result) : {};
    // Preserve provider results while keeping the repeated flag for the caller.
    return saved && typeof saved === 'object' ? { ...saved, repeated: true } : { result: saved, repeated: true };
  }
  if (prev) throw new SendNotAttempted('Уже в очереди или отправляется');
  const id = Number(run('INSERT INTO outbox (key, kind, channel, target, payload, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    key, kind, channel, String(target || ''), JSON.stringify(payload), 'sending', now()).lastInsertRowid);
  return trackSend((async () => {
    try {
      const result = await fn();
      run("UPDATE outbox SET status = 'sent', result = ?, done_at = ? WHERE id = ?", JSON.stringify(result ?? {}), now(), id);
      bus.change('outbox', id);
      return result;
    } catch (e) {
      throw recordSendFailure(id, e);
    }
  })());
}

// ---------- the undo window ----------
const timers = new Map();
export function queueSend({ kind, channel, target, text, runId = null, payload, delaySec = config.sendUndoSec }) {
  if (stopping) throw new SendNotAttempted('Мейнфрейм останавливается');
  if (!executors[kind]) throw new SendNotAttempted(`Нет отправщика ${kind}`);
  const key = sendKey(channel, target, text, runId);
  const prev = previousSend(key);
  if (prev?.status === 'uncertain') throw new SendUncertain();
  if (prev) return { id: prev.id, dueAt: prev.due_at, repeated: true, status: prev.status };
  const dueAt = Date.now() + delaySec * 1000;
  const id = Number(run('INSERT INTO outbox (key, kind, channel, target, payload, status, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    key, kind, channel, String(target || ''), JSON.stringify(payload ?? {}), 'pending', dueAt, now()).lastInsertRowid);
  arm(id, dueAt);
  bus.change('outbox', id);
  return { id, dueAt, repeated: false };
}
export function attachMessage(id, chatId, messageId) {
  run('UPDATE outbox SET chat_id = ?, message_id = ? WHERE id = ?', String(chatId), messageId, id);
}

const listeners = new Set(); // fn(row) after a queued send finished (sent, failed, uncertain)
export const onSendDone = (fn) => listeners.add(fn);

function arm(id, dueAt) {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => trackSend(fire(id)).catch(logged('Отправка по расписанию', 'error')), Math.max(0, dueAt - Date.now())));
}
async function fire(id) {
  timers.delete(id);
  if (stopping) return;
  // Claim the row: a cancel or a second process can't send it twice.
  if (!run("UPDATE outbox SET status = 'sending' WHERE id = ? AND status = 'pending'", id).changes) return;
  const row = get('SELECT * FROM outbox WHERE id = ?', id);
  try {
    if (!executors[row.kind]) throw new SendNotAttempted('Подключение для отправки недоступно');
    let payload;
    try { payload = JSON.parse(row.payload || '{}'); } catch { throw new SendNotAttempted('Не удалось прочитать данные для отправки'); }
    const result = await executors[row.kind](payload, row);
    run("UPDATE outbox SET status = 'sent', result = ?, done_at = ? WHERE id = ?", JSON.stringify(result ?? {}), now(), id);
  } catch (e) {
    const safe = recordSendFailure(id, e);
    addLog('error', `Отправка (${row.channel} → ${row.target}): ${String(safe?.message || safe).slice(0, 200)}`);
  }
  sendChanged(id);
}

function sendChanged(id) {
  bus.change('outbox', id);
  const done = getSend(id);
  for (const fn of listeners) Promise.resolve().then(() => fn(done)).catch(logged('Отправка: подписчик'));
}

export function cancelSend(id) {
  const ok = run("UPDATE outbox SET status = 'cancelled', done_at = ? WHERE id = ? AND status = 'pending'", now(), Number(id)).changes;
  clearTimeout(timers.get(Number(id)));
  timers.delete(Number(id));
  bus.change('outbox', Number(id));
  return Boolean(ok);
}
export const getSend = (id) => get('SELECT * FROM outbox WHERE id = ?', Number(id));

// Resolution confirms an observed outcome only. It never calls a provider.
export function resolveUncertainSend(id, delivered) {
  if (typeof delivered !== 'boolean') throw new Error('Укажи, была ли отправка');
  const changed = run(`UPDATE outbox SET status = ?, error = NULL, done_at = ?
    WHERE id = ? AND status = 'uncertain'`, delivered ? 'sent' : 'failed', now(), Number(id)).changes;
  if (changed) sendChanged(Number(id));
  return Boolean(changed);
}

// After restart: sends still in their undo window never reached a provider. Sends in flight may have.
export function resumeOutbox() {
  if (stopping) return;
  const cut = all(`UPDATE outbox SET status = 'uncertain', error = ?, done_at = ?
    WHERE status = 'sending' OR (status = 'failed' AND error = 'Прервано перезапуском: проверь, ушло ли')
    RETURNING id`, UNCERTAIN_SEND, now());
  if (cut.length) addLog('error', `Отправка: у ${cut.length} сообщений доставка не подтверждена после перезапуска`);
  for (const { id } of cut) sendChanged(id);
  for (const r of all("SELECT id, due_at FROM outbox WHERE status = 'pending'")) arm(r.id, r.due_at || Date.now());
  run("DELETE FROM outbox WHERE status NOT IN ('pending','sending','uncertain') AND created_at < ?", Date.now() - 30 * DAY);
}

// Stop admitting new sends; persist pending/sending rows for the normal recovery path.
export async function stopOutbox() {
  stopping = true;
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  await Promise.allSettled([...activeSends]);
}
