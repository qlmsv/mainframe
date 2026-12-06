import crypto from 'node:crypto';
import { db, get, all, run } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS dashboard_sessions (
  id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, device TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
)`);
const lifetime = 30 * 86400000;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const digest = (s, version) => sha(version + '\n' + s);
export function createSession(device, version, now = Date.now()) {
  const id = crypto.randomBytes(15).toString('base64url');
  const key = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM dashboard_sessions WHERE expires_at <= ?', now);
  run('INSERT INTO dashboard_sessions VALUES (?, ?, ?, ?, ?)', id, digest(key, version), String(device).slice(0, 100), now, now + lifetime);
  return { cookie: id + '.' + key, maxAge: lifetime / 1000 };
}
export function readSession(cookie, version, now = Date.now()) {
  const parts = /^([\w-]{20})\.([\w-]{43})$/.exec(String(cookie || ''));
  if (!parts) return null;
  const row = get('SELECT * FROM dashboard_sessions WHERE id = ? AND expires_at > ?', parts[1], now);
  if (!row) return null;
  return crypto.timingSafeEqual(Buffer.from(row.secret_hash), Buffer.from(digest(parts[2], version))) ? row.id : null;
}
export const listSessions = (current, now = Date.now()) => all('SELECT id, device, created_at, expires_at FROM dashboard_sessions WHERE expires_at > ? ORDER BY created_at DESC', now)
  .map((s) => ({ ...s, current: s.id === current }));
export const revokeSession = (id) => Boolean(run('DELETE FROM dashboard_sessions WHERE id = ?', id).changes);
