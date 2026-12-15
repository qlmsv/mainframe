// SQLite storage: one file, node:sqlite, migrations by user_version.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS = [
  `CREATE TABLE users (
     tg_id INTEGER PRIMARY KEY,
     username TEXT,
     first_name TEXT,
     created_at INTEGER NOT NULL,
     last_seen INTEGER NOT NULL
   );
   CREATE TABLE subscriptions (
     tg_id INTEGER PRIMARY KEY,
     status TEXT NOT NULL,
     expires_at INTEGER NOT NULL,
     period TEXT,
     price INTEGER,
     currency TEXT,
     subscription_id INTEGER,
     source TEXT NOT NULL,
     reminded_at INTEGER,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE tribute_events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     digest TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     tg_id INTEGER,
     body TEXT NOT NULL,
     received_at INTEGER NOT NULL
   );
   CREATE TABLE rubrics (
     slug TEXT PRIMARY KEY,
     title TEXT NOT NULL,
     emoji TEXT NOT NULL DEFAULT '',
     description TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE posts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     slug TEXT NOT NULL UNIQUE,
     rubric TEXT NOT NULL REFERENCES rubrics(slug) ON UPDATE CASCADE,
     title TEXT NOT NULL,
     summary TEXT NOT NULL DEFAULT '',
     html TEXT NOT NULL,
     text TEXT NOT NULL,
     media_type TEXT,
     media_file_id TEXT,
     free INTEGER NOT NULL DEFAULT 0,
     pinned INTEGER NOT NULL DEFAULT 0,
     source TEXT NOT NULL,
     digest TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX posts_feed ON posts(created_at DESC, id DESC);
   CREATE INDEX posts_rubric ON posts(rubric, created_at DESC);
   CREATE TABLE bookmarks (
     tg_id INTEGER NOT NULL,
     post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (tg_id, post_id)
   );
   CREATE TABLE views (
     tg_id INTEGER NOT NULL,
     post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
     viewed_at INTEGER NOT NULL,
     PRIMARY KEY (tg_id, post_id)
   );
   CREATE INDEX views_recent ON views(tg_id, viewed_at DESC);
   CREATE TABLE curator_messages (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     tg_id INTEGER NOT NULL,
     role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
     content TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX curator_messages_user ON curator_messages(tg_id, id);`,
];

/** @param {string} file ':memory:' in tests */
export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  const version = Number(db.prepare('PRAGMA user_version').get().user_version);
  for (let v = version; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return db;
}

/**
 * @template T
 * @param {DatabaseSync} db
 * @param {() => T} fn
 * @returns {T}
 */
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
