// All reads and writes of the school's data. Times are milliseconds since the epoch.
import { transaction } from './db.js';

const DAY = 24 * 60 * 60 * 1000;

/** @param {import('node:sqlite').DatabaseSync} db */
export function createStore(db, now = () => Date.now()) {
  const q = (sql) => db.prepare(sql);

  // ── People ────────────────────────────────────────────
  function touchUser({ id, username, first_name }) {
    const t = now();
    q(`INSERT INTO users (tg_id, username, first_name, created_at, last_seen) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tg_id) DO UPDATE SET username = excluded.username, first_name = excluded.first_name,
       last_seen = excluded.last_seen`).run(id, username ?? null, first_name ?? null, t, t);
  }

  function userByUsername(username) {
    return q('SELECT * FROM users WHERE lower(username) = lower(?)').get(String(username).replace(/^@/, '')) ?? null;
  }

  // ── Access ────────────────────────────────────────────
  function subscription(tgId) {
    return q('SELECT * FROM subscriptions WHERE tg_id = ?').get(tgId) ?? null;
  }

  /** Paid time counts until it runs out, even after the person cancels renewal. */
  function hasAccess(tgId) {
    const sub = subscription(tgId);
    return Boolean(sub && Number(sub.expires_at) > now());
  }

  /**
   * @param {{ tgId: number, status: string, expiresAt: number, period?: string|null,
   *   price?: number|null, currency?: string|null, subscriptionId?: number|null, source: string }} s
   */
  function saveSubscription(s) {
    q(`INSERT INTO subscriptions (tg_id, status, expires_at, period, price, currency, subscription_id, source, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tg_id) DO UPDATE SET status = excluded.status, expires_at = excluded.expires_at,
       period = COALESCE(excluded.period, period), price = COALESCE(excluded.price, price),
       currency = COALESCE(excluded.currency, currency),
       subscription_id = COALESCE(excluded.subscription_id, subscription_id),
       source = excluded.source, reminded_at = NULL, updated_at = excluded.updated_at`)
      .run(s.tgId, s.status, s.expiresAt, s.period ?? null, s.price ?? null, s.currency ?? null,
        s.subscriptionId ?? null, s.source, now());
  }

  /** Manual access from the owner: adds days on top of what is left. */
  function grantDays(tgId, days) {
    const current = subscription(tgId);
    const base = Math.max(now(), Number(current?.expires_at ?? 0));
    const expiresAt = days > 0 ? base + days * DAY : now();
    saveSubscription({ tgId, status: days > 0 ? 'active' : 'revoked', expiresAt, source: 'owner' });
    return expiresAt;
  }

  function activeSubscriberIds() {
    return q('SELECT tg_id FROM subscriptions WHERE expires_at > ? ORDER BY tg_id').all(now()).map((r) => Number(r.tg_id));
  }

  /** Subscriptions that end within `withinMs` and won't renew, not yet reminded about. */
  function endingSoon(withinMs) {
    const t = now();
    return q(`SELECT * FROM subscriptions WHERE status = 'cancelled' AND source = 'tribute'
              AND expires_at > ? AND expires_at <= ? AND reminded_at IS NULL`).all(t, t + withinMs);
  }

  function markReminded(tgId) {
    q('UPDATE subscriptions SET reminded_at = ? WHERE tg_id = ?').run(now(), tgId);
  }

  /** @returns {boolean} false when this exact webhook body was already handled. */
  function recordEvent({ digest, name, tgId, body }) {
    const r = q(`INSERT INTO tribute_events (digest, name, tg_id, body, received_at) VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT(digest) DO NOTHING`).run(digest, name, tgId ?? null, body, now());
    return Number(r.changes) > 0;
  }

  // ── Content ───────────────────────────────────────────
  function upsertSection({ slug, title, emoji = '', description = '', position = 0 }) {
    q(`INSERT INTO sections (slug, title, emoji, description, position) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET title = excluded.title, emoji = excluded.emoji,
       description = excluded.description, position = excluded.position`).run(slug, title, emoji, description, position);
  }

  function sections() {
    return q('SELECT * FROM sections ORDER BY position, title').all();
  }

  /**
   * Insert or update a lesson by slug. Returns the lesson id.
   * @param {{ slug: string, section: string, title: string, summary?: string, html: string, text: string,
   *   mediaType?: string|null, mediaFileId?: string|null, free?: boolean, position?: number,
   *   source: string, digest?: string|null }} l
   */
  function upsertLesson(l) {
    const t = now();
    q(`INSERT INTO lessons (slug, section, title, summary, html, text, media_type, media_file_id, free, position,
         source, digest, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET section = excluded.section, title = excluded.title,
         summary = excluded.summary, html = excluded.html, text = excluded.text,
         media_type = excluded.media_type, media_file_id = excluded.media_file_id, free = excluded.free,
         position = excluded.position, source = excluded.source, digest = excluded.digest,
         updated_at = excluded.updated_at`)
      .run(l.slug, l.section, l.title, l.summary ?? '', l.html, l.text, l.mediaType ?? null, l.mediaFileId ?? null,
        l.free ? 1 : 0, l.position ?? 0, l.source, l.digest ?? null, t, t);
    return Number(q('SELECT id FROM lessons WHERE slug = ?').get(l.slug).id);
  }

  function lessonBySlug(slug) {
    return q('SELECT * FROM lessons WHERE slug = ?').get(slug) ?? null;
  }

  function lesson(id) {
    return q('SELECT * FROM lessons WHERE id = ?').get(id) ?? null;
  }

  function lessons() {
    return q(`SELECT l.* FROM lessons l JOIN sections s ON s.slug = l.section
              ORDER BY s.position, l.position, l.id`).all();
  }

  function deleteLesson(id) {
    return Number(q('DELETE FROM lessons WHERE id = ?').run(id).changes) > 0;
  }

  function nextLessonPosition(section) {
    return Number(q('SELECT COALESCE(MAX(position), 0) + 10 AS p FROM lessons WHERE section = ?').get(section).p);
  }

  /** Lessons and sections in reading order, with what this person has finished. */
  function catalog(tgId) {
    const done = new Set(q('SELECT lesson_id FROM progress WHERE tg_id = ?').all(tgId).map((r) => Number(r.lesson_id)));
    const bySection = new Map(sections().map((s) => [s.slug, { ...s, lessons: [] }]));
    for (const l of lessons()) {
      bySection.get(l.section)?.lessons.push({
        id: Number(l.id), title: l.title, summary: l.summary, free: Boolean(l.free),
        media: l.media_type || null, done: done.has(Number(l.id)),
      });
    }
    return [...bySection.values()];
  }

  /** Previous and next lesson in reading order, for the arrows under a lesson. */
  function neighbours(id) {
    const all = lessons();
    const i = all.findIndex((l) => Number(l.id) === id);
    if (i < 0) return { prev: null, next: null };
    const pick = (l) => (l ? { id: Number(l.id), title: l.title } : null);
    return { prev: pick(all[i - 1]), next: pick(all[i + 1]) };
  }

  function setDone(tgId, lessonId, done) {
    if (done) q('INSERT INTO progress (tg_id, lesson_id, done_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(tgId, lessonId, now());
    else q('DELETE FROM progress WHERE tg_id = ? AND lesson_id = ?').run(tgId, lessonId);
  }

  // ── News ──────────────────────────────────────────────
  function addNews({ html, text }) {
    return Number(q('INSERT INTO news (html, text, created_at) VALUES (?, ?, ?)').run(html, text, now()).lastInsertRowid);
  }

  function news(limit = 30) {
    return q('SELECT id, html, created_at FROM news ORDER BY id DESC LIMIT ?').all(limit);
  }

  function deleteNews(id) {
    return Number(q('DELETE FROM news WHERE id = ?').run(id).changes) > 0;
  }

  // ── Curator ───────────────────────────────────────────
  function curatorHistory(tgId, turns) {
    const rows = q('SELECT role, content FROM curator_messages WHERE tg_id = ? ORDER BY id DESC LIMIT ?').all(tgId, turns * 2);
    rows.reverse();
    // The API wants the conversation to start with the person.
    while (rows.length && rows[0].role !== 'user') rows.shift();
    return rows.map((r) => ({ role: String(r.role), content: String(r.content) }));
  }

  function saveCuratorTurn(tgId, question, answer) {
    transaction(db, () => {
      const t = now();
      q('INSERT INTO curator_messages (tg_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(tgId, 'user', question, t);
      q('INSERT INTO curator_messages (tg_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(tgId, 'assistant', answer, t);
    });
  }

  function clearCurator(tgId) {
    q('DELETE FROM curator_messages WHERE tg_id = ?').run(tgId);
  }

  function curatorQuestionsSince(tgId, since) {
    return Number(q("SELECT COUNT(*) AS n FROM curator_messages WHERE tg_id = ? AND role = 'user' AND created_at >= ?").get(tgId, since).n);
  }

  // ── Owner ─────────────────────────────────────────────
  function stats() {
    const t = now();
    const one = (sql, ...args) => Number(Object.values(q(sql).get(...args))[0]);
    return {
      users: one('SELECT COUNT(*) FROM users'),
      active: one('SELECT COUNT(*) FROM subscriptions WHERE expires_at > ?', t),
      cancelling: one("SELECT COUNT(*) FROM subscriptions WHERE expires_at > ? AND status = 'cancelled'", t),
      newWeek: one("SELECT COUNT(*) FROM tribute_events WHERE name = 'new_subscription' AND received_at > ?", t - 7 * DAY),
      lessons: one('SELECT COUNT(*) FROM lessons'),
      questionsToday: one("SELECT COUNT(*) FROM curator_messages WHERE role = 'user' AND created_at > ?", t - DAY),
    };
  }

  return {
    touchUser, userByUsername, subscription, hasAccess, saveSubscription, grantDays, activeSubscriberIds, endingSoon, markReminded, recordEvent,
    upsertSection, sections, upsertLesson, lessonBySlug, lesson, lessons, deleteLesson, nextLessonPosition,
    catalog, neighbours, setDone, addNews, news, deleteNews,
    curatorHistory, saveCuratorTurn, clearCurator, curatorQuestionsSince, stats,
  };
}

/** @typedef {ReturnType<typeof createStore>} Store */
