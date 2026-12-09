// @ts-check
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR, config, SECRET_LITERALS } from './config.js';
import { bus } from './bus.js';
import { makeRedactor } from './secrets.js';
import { migrate, withTransaction } from './migrations.js';

export const db = new DatabaseSync(path.join(DATA_DIR, 'mainframe.db'));
// A helper script or backup holding the file must make writes wait, not crash the mainframe.
db.exec('PRAGMA busy_timeout = 8000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
migrate(db);

export const now = () => Date.now();

// Keys and tokens never get stored: chats with BotFather, pasted configs and tool output are
// copied into the history, so they are masked on the way in (src/secrets.js).
export const redact = makeRedactor(SECRET_LITERALS);

// Prepared statements are reused: the same few hundred SQL strings run thousands of times a day.
const statements = new Map();
const MAX_STATEMENTS = 500;
function stmt(sql) {
  let s = statements.get(sql);
  if (!s) {
    if (statements.size >= MAX_STATEMENTS) statements.delete(statements.keys().next().value);
    s = db.prepare(sql);
    statements.set(sql, s);
  }
  return s;
}
/** @typedef {import('node:sqlite').SQLInputValue} SqlArg */
/** @type {(sql: string, ...args: SqlArg[]) => Record<string, any>[]} */
export const all = (sql, ...args) => stmt(sql).all(...args);
/** @type {(sql: string, ...args: SqlArg[]) => Record<string, any> | undefined} */
export const get = (sql, ...args) => stmt(sql).get(...args);
/** @type {(sql: string, ...args: SqlArg[]) => import('node:sqlite').StatementResultingChanges} */
export const run = (sql, ...args) => stmt(sql).run(...args);
export const transaction = (fn) => withTransaction(db, fn);

/**
 * Reads a JSON value from kv (keys: src/kv-keys.js).
 * @template T
 * @param {string} key
 * @param {T} [fallback]
 * @returns {any}
 */
export function kvGet(key, fallback = null) {
  const row = get('SELECT value FROM kv WHERE key = ?', key);
  if (typeof row?.value !== 'string') return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}
/**
 * @param {string} key one of src/kv-keys.js
 * @param {unknown} value stored as JSON
 */
export function kvSet(key, value) {
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new TypeError('KV values must be JSON-serializable');
  run('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, encoded);
  bus.change('kv', key);
}

/**
 * One journal line; secrets are masked, never throws.
 * @param {string} kind error | warn | system | run | ...
 * @param {unknown} message
 * @param {number | null} [runId]
 */
export function addLog(kind, message, runId = null) {
  const text = redact(String(message)).slice(0, 2000);
  // The journal must never take the process down (it is called from the crash handlers too).
  try { run('INSERT INTO log (kind, message, run_id, created_at) VALUES (?, ?, ?, ?)', kind, text, runId, now()); } catch (e) { console.error(`log: ${e.message}`); return; }
  bus.change('log');
}

export function defaultProject() {
  let p = get('SELECT * FROM projects WHERE is_default = 1');
  if (!p) {
    run('INSERT INTO projects (name, cwd, description, is_default, created_at) VALUES (?, ?, ?, 1, ?)',
      'Мейнфрейм', config.workspaceDir, 'Общие задачи, команды из бота, cron без проекта', now());
    p = get('SELECT * FROM projects WHERE is_default = 1');
  }
  return p;
}
defaultProject();

// Keep the database small: 30 days of journal and session details are enough.
export function pruneOld() {
  const cutoff = now() - 30 * 86400000;
  run('DELETE FROM log WHERE created_at < ?', cutoff);
  run('DELETE FROM run_events WHERE created_at < ?', cutoff);
  run('DELETE FROM todos WHERE done_at < ?', cutoff); // Мои задачи: сделанное больше месяца назад
}
pruneOld();
const pruneTimer = setInterval(pruneOld, 86400000).unref();
let closed = false;
export function closeDb() {
  if (closed) return;
  clearInterval(pruneTimer);
  db.close();
  closed = true;
}

// Queued work has not performed actions. Retain the original IDs and references on restart.
// Running work may already have produced side effects; report its interruption, never replay it.
export const INTERRUPTED_RESULT = 'Задача прервалась при перезапуске. Не запускаю её повторно: часть действий могла уже выполниться. Проверь результат перед повтором.';
export function recoverInterrupted() {
  return transaction(() => {
    const stopped = all(`UPDATE runs
      SET status = 'stopped', finished_at = ?,
          result = CASE WHEN coalesce(result, '') = '' THEN ? ELSE result || char(10) || char(10) || ? END
      WHERE status = 'running' RETURNING id`, now(), INTERRUPTED_RESULT, INTERRUPTED_RESULT);
    // Return only the cards linked to interrupted work, not queued cards or other stopped runs.
    const returnCard = db.prepare("UPDATE inbox SET status = 'routed', updated_at = ? WHERE status = 'forwarded' AND run_id = ?");
    for (const { id } of stopped) returnCard.run(now(), id);
    return stopped.length;
  });
}
