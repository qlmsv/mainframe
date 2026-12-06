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

  // ── Content: posts in rubrics, newest first ───────────
  function upsertRubric({ slug, title, emoji = '', description = '', position = 0 }) {
    q(`INSERT INTO rubrics (slug, title, emoji, description, position) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET title = excluded.title, emoji = excluded.emoji,
       description = excluded.description, position = excluded.position`).run(slug, title, emoji, description, position);
  }

  /** Rubrics in their order, each with how many posts it has. */
  function rubrics() {
    return q(`SELECT r.*, (SELECT COUNT(*) FROM posts p WHERE p.rubric = r.slug) AS count
              FROM rubrics r ORDER BY r.position, r.title`).all()
      .map((r) => ({ slug: String(r.slug), title: String(r.title), emoji: String(r.emoji), description: String(r.description), count: Number(r.count) }));
  }

  /**
   * Insert or update a post by slug; the publication date stays from the first insert unless
   * `createdAt` is given. Returns the post id.
   * @param {{ slug: string, rubric: string, title: string, summary?: string, html: string, text: string,
   *   mediaType?: string|null, mediaFileId?: string|null, free?: boolean, pinned?: boolean, source: string,
   *   digest?: string|null, createdAt?: number|null }} p
   */
  function upsertPost(p) {
    const t = now();
    const created = p.createdAt ?? null;
    q(`INSERT INTO posts (slug, rubric, title, summary, html, text, media_type, media_file_id, free, pinned, source, digest,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET rubric = excluded.rubric, title = excluded.title,
         summary = excluded.summary, html = excluded.html, text = excluded.text,
         media_type = excluded.media_type, media_file_id = excluded.media_file_id, free = excluded.free,
         pinned = excluded.pinned, source = excluded.source, digest = excluded.digest,
         created_at = COALESCE(?, created_at), updated_at = excluded.updated_at`)
      .run(p.slug, p.rubric, p.title, p.summary ?? '', p.html, p.text, p.mediaType ?? null, p.mediaFileId ?? null,
        p.free ? 1 : 0, p.pinned ? 1 : 0, p.source, p.digest ?? null, created ?? t, t, created);
    return Number(q('SELECT id FROM posts WHERE slug = ?').get(p.slug).id);
  }

  function setFree(id, free) {
    return Number(q('UPDATE posts SET free = ? WHERE id = ?').run(free ? 1 : 0, id).changes) > 0;
  }

  function postBySlug(slug) {
    return q('SELECT * FROM posts WHERE slug = ?').get(slug) ?? null;
  }

  function post(id) {
    return q('SELECT * FROM posts WHERE id = ?').get(id) ?? null;
  }

  /** Every post, newest first. */
  function posts() {
    return q('SELECT * FROM posts ORDER BY created_at DESC, id DESC').all();
  }

  /**
   * One page of the feed, newest first, optionally one rubric.
   * @param {{ rubric?: string|null, limit?: number, before?: { createdAt: number, id: number }|null }} [o]
   */
  function feed({ rubric = null, limit = 20, before = null } = {}) {
    return q(`SELECT * FROM posts WHERE (?1 IS NULL OR rubric = ?1)
              AND (?2 IS NULL OR created_at < ?2 OR (created_at = ?2 AND id < ?3))
              ORDER BY created_at DESC, id DESC LIMIT ?4`)
      .all(rubric, before?.createdAt ?? null, before?.id ?? 0, limit);
  }

  /** Pinned posts are the "start here" shelf on the home screen. */
  function setPinned(id, pinned) {
    return Number(q('UPDATE posts SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id).changes) > 0;
  }

  function pinned() {
    return q('SELECT * FROM posts WHERE pinned = 1 ORDER BY created_at ASC, id ASC').all();
  }

  // ── A member's own: what they opened, what they saved ──
  function markViewed(tgId, postId) {
    q(`INSERT INTO views (tg_id, post_id, viewed_at) VALUES (?, ?, ?)
       ON CONFLICT DO UPDATE SET viewed_at = excluded.viewed_at`).run(tgId, postId, now());
  }

  function recentlyViewed(tgId, limit = 5) {
    return q(`SELECT p.* FROM views v JOIN posts p ON p.id = v.post_id WHERE v.tg_id = ?
              ORDER BY v.viewed_at DESC LIMIT ?`).all(tgId, limit);
  }

  function setBookmark(tgId, postId, on) {
    if (on) q('INSERT INTO bookmarks (tg_id, post_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(tgId, postId, now());
    else q('DELETE FROM bookmarks WHERE tg_id = ? AND post_id = ?').run(tgId, postId);
  }

  function isBookmarked(tgId, postId) {
    return Boolean(q('SELECT 1 FROM bookmarks WHERE tg_id = ? AND post_id = ?').get(tgId, postId));
  }

  function bookmarks(tgId) {
    return q(`SELECT p.* FROM bookmarks b JOIN posts p ON p.id = b.post_id WHERE b.tg_id = ?
              ORDER BY b.created_at DESC`).all(tgId);
  }

  function deletePost(id) {
    return Number(q('DELETE FROM posts WHERE id = ?').run(id).changes) > 0;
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
      posts: one('SELECT COUNT(*) FROM posts'),
      questionsToday: one("SELECT COUNT(*) FROM curator_messages WHERE role = 'user' AND created_at > ?", t - DAY),
    };
  }

  return {
    touchUser, userByUsername, subscription, hasAccess, saveSubscription, grantDays, activeSubscriberIds, endingSoon, markReminded, recordEvent,
    upsertRubric, rubrics, upsertPost, setFree, setPinned, pinned, postBySlug, post, posts, feed, deletePost,
    markViewed, recentlyViewed, setBookmark, isBookmarked, bookmarks,
    curatorHistory, saveCuratorTurn, clearCurator, curatorQuestionsSince, stats,
  };
}

/** @typedef {ReturnType<typeof createStore>} Store */
