// The paid Telegram school (school/ in this repo) runs as its own service with its own SQLite file.
// The pult reads that file read-only: subscribers, payments, posts and the curator's questions.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DAY = 86_400_000;
export const schoolDir = (env = process.env) => {
  const dir = env.SCHOOL_DIR || path.join(os.homedir(), 'ai-school', 'school');
  return dir.startsWith('~') ? path.join(os.homedir(), dir.slice(1)) : dir;
};

// Only these keys are read from the school's .env; its tokens and keys stay where they are.
const PUBLIC_KEYS = ['SCHOOL_NAME', 'PUBLIC_URL', 'PRICE_TEXT', 'TRIBUTE_PAY_URL'];
export function schoolSettings(dir) {
  const out = {};
  let raw = '';
  try { raw = fs.readFileSync(path.join(dir, '.env'), 'utf8'); } catch { return out; }
  for (const line of raw.split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && PUBLIC_KEYS.includes(m[1])) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

// A Tribute event body is the webhook JSON: { name, payload: { amount|price (cents), currency, ... } }.
function payment(row) {
  let p = {};
  try { p = JSON.parse(row.body)?.payload || {}; } catch { /* stored as received */ }
  const cents = Number(p.amount ?? p.price);
  return {
    at: Number(row.received_at), event: String(row.name), tgId: row.tg_id == null ? null : Number(row.tg_id),
    amount: Number.isFinite(cents) ? cents / 100 : null, currency: String(p.currency || '').toUpperCase() || null,
    who: row.username ? `@${row.username}` : row.first_name || (row.tg_id == null ? '' : `id ${row.tg_id}`),
  };
}
const PAID = new Set(['new_subscription', 'renewed_subscription']);

/** @param {{ dir?: string, now?: number }} [o] */
export function schoolSummary({ dir = schoolDir(), now = Date.now() } = {}) {
  const settings = schoolSettings(dir);
  const base = {
    name: settings.SCHOOL_NAME || 'Школа', url: settings.PUBLIC_URL || '', price: settings.PRICE_TEXT || '', payUrl: settings.TRIBUTE_PAY_URL || '',
  };
  const file = path.join(dir, 'data', 'school.db');
  if (!fs.existsSync(file)) return { ...base, connected: false };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    const many = (sql, ...a) => db.prepare(sql).all(...a);
    const who = 'LEFT JOIN users u ON u.tg_id = x.tg_id';
    const subscribers = many(`SELECT x.tg_id, x.status, x.expires_at, x.source, x.updated_at, u.username, u.first_name
      FROM subscriptions x ${who} WHERE x.expires_at > ? ORDER BY x.updated_at DESC LIMIT 200`, now)
      .map((r) => ({ tgId: Number(r.tg_id), status: String(r.status), until: Number(r.expires_at), source: String(r.source),
        who: r.username ? `@${r.username}` : r.first_name || `id ${r.tg_id}` }));
    const events = many(`SELECT x.*, u.username, u.first_name FROM tribute_events x ${who} ORDER BY x.received_at DESC, x.id DESC LIMIT 50`).map(payment);
    const month = events.filter((e) => PAID.has(e.event) && e.at > now - 30 * DAY && e.amount != null);
    const revenue = {};
    for (const e of month) revenue[e.currency || '?'] = (revenue[e.currency || '?'] || 0) + e.amount;
    const rubrics = many(`SELECT r.slug, r.title, r.emoji, COUNT(p.id) n FROM rubrics r LEFT JOIN posts p ON p.rubric = r.slug
      GROUP BY r.slug ORDER BY r.position, r.title`).map((r) => ({ slug: String(r.slug), title: String(r.title), emoji: String(r.emoji), n: Number(r.n) }));
    const posts = many(`SELECT p.id, p.title, p.rubric, p.free, p.created_at, (SELECT COUNT(*) FROM views v WHERE v.post_id = p.id) views
      FROM posts p ORDER BY p.created_at DESC, p.id DESC LIMIT 20`)
      .map((p) => ({ id: Number(p.id), title: String(p.title), rubric: String(p.rubric), free: Boolean(p.free), at: Number(p.created_at), views: Number(p.views) }));
    const questions = many(`SELECT x.id, x.tg_id, x.content, x.created_at, u.username, u.first_name FROM curator_messages x ${who}
      WHERE x.role = 'user' ORDER BY x.id DESC LIMIT 30`)
      .map((q) => ({ id: Number(q.id), at: Number(q.created_at), text: String(q.content).slice(0, 400), who: q.username ? `@${q.username}` : q.first_name || `id ${q.tg_id}` }));
    return {
      ...base, connected: true,
      totals: {
        subscribers: subscribers.length,
        paying: subscribers.filter((s) => s.source === 'tribute').length,
        newMonth: events.filter((e) => e.event === 'new_subscription' && e.at > now - 30 * DAY).length,
        cancelled: subscribers.filter((s) => s.status === 'cancelled').length,
        users: Number(one('SELECT COUNT(*) n FROM users').n),
        posts: rubrics.reduce((a, r) => a + r.n, 0),
        questionsWeek: Number(one("SELECT COUNT(*) n FROM curator_messages WHERE role = 'user' AND created_at > ?", now - 7 * DAY).n),
      },
      revenue, subscribers, payments: events, rubrics, posts, questions,
    };
  } finally {
    db.close();
  }
}
