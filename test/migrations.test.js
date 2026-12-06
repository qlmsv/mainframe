import './_env.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrate, SCHEMA_VERSION, withTransaction } from '../src/migrations.js';

function open(t, file = ':memory:') {
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  return db;
}
const version = (db) => db.prepare('PRAGMA user_version').get().user_version;
const columns = (db, table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
const search = (db, query) => db.prepare('SELECT rowid FROM recall_fts WHERE recall_fts MATCH ?').all(query).map((r) => r.rowid);

// Representative old tables before ALTER TABLE statements were moved into migrations.
// Include only tables that need an upgrade, previously-created data, and an unrelated personal table.
function seedLegacy(db, { spent = false } = {}) {
  db.exec(`
    CREATE TABLE projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, cwd TEXT NOT NULL, session_id TEXT,
      description TEXT DEFAULT '', keywords TEXT DEFAULT '', is_default INTEGER DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      session_id TEXT, prompt TEXT, origin TEXT, status TEXT DEFAULT 'queued', result TEXT, cost REAL,
      inbox_id INTEGER, started_at INTEGER, finished_at INTEGER
    );
    CREATE TABLE expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'RUB', merchant TEXT, category TEXT, note TEXT, source TEXT,
      external_id TEXT UNIQUE, created_at INTEGER NOT NULL
    );
    CREATE TABLE mkt_video (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, hook TEXT DEFAULT '', points TEXT DEFAULT '',
      cta TEXT DEFAULT '', top_id INTEGER, author TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'новая',
      at INTEGER NOT NULL, updated_at INTEGER NOT NULL, format TEXT DEFAULT ''
    );
    CREATE TABLE recall_docs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, chat TEXT, who TEXT,
      at INTEGER, title TEXT, body TEXT NOT NULL
    );
    CREATE TABLE personal_fixture (note TEXT);
    INSERT INTO projects(id, name, cwd, is_default, created_at) VALUES (7, 'fixture', '/tmp/project', 1, 100);
    INSERT INTO runs(id, project_id, session_id, status, cost) VALUES
      (21, 7, 'same-session', 'done', 0.3), (22, 7, 'same-session', 'running', 0.52), (23, 7, 'same-session', 'queued', null);
    INSERT INTO expenses(id, at, amount, currency, created_at) VALUES (30, 1, 100, 'KZT', 1);
    INSERT INTO mkt_video(id, title, at, updated_at, format) VALUES (40, 'Video idea', 1, 1, 'Short');
    INSERT INTO recall_docs(id, ref, kind, title, body) VALUES (51, 'note:1', 'memory', 'Search fixture', 'blue pencil');
    INSERT INTO personal_fixture VALUES ('preserved');
  `);
  if (spent) {
    db.exec(`
      ALTER TABLE runs ADD COLUMN cost_total REAL;
      UPDATE runs SET cost = 0.11, cost_total = 0.5 WHERE id = 21;
      UPDATE runs SET cost = 0.22, cost_total = 0.72 WHERE id = 22;
      ALTER TABLE expenses ADD COLUMN direction TEXT DEFAULT 'out';
      UPDATE expenses SET direction = 'in' WHERE id = 30;
      ALTER TABLE mkt_video ADD COLUMN script TEXT DEFAULT '';
      UPDATE mkt_video SET script = 'saved script' WHERE id = 40;
      CREATE VIRTUAL TABLE recall_fts USING fts5(title, body, who, content='recall_docs', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
      INSERT INTO recall_fts(recall_fts) VALUES ('rebuild');
      CREATE TABLE recall_vec (doc_id INTEGER NOT NULL, chunk INTEGER NOT NULL, vec BLOB NOT NULL, PRIMARY KEY (doc_id, chunk));
      CREATE TABLE recall_vec_done (doc_id INTEGER PRIMARY KEY);
      INSERT INTO recall_vec VALUES (51, 0, X'3C0040');
      INSERT INTO recall_vec_done VALUES (51);
      CREATE TABLE bot_tokens (key TEXT PRIMARY KEY, value TEXT, at INTEGER);
      INSERT INTO bot_tokens VALUES ('persisted', '"callback"', 1);
      CREATE TABLE dashboard_sessions (
        id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, device TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
      );
      INSERT INTO dashboard_sessions VALUES ('fixture-session', 'fixture-hash', 'Browser', 1, 99);
    `);
  }
}

test('fresh migration provides every feature schema and keeps full-text and vector triggers working', (t) => {
  const db = open(t);
  migrate(db);
  assert.equal(version(db), SCHEMA_VERSION);
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map((r) => r.name);
  for (const table of [
    'projects', 'contacts', 'inbox', 'runs', 'run_events', 'tasks', 'log', 'kv',
    'bot_msgs', 'bot_tokens', 'dashboard_sessions', 'deferred_runs', 'work_log', 'outbox', 'inbox_rules',
    'expenses', 'balances', 'topics', 'mkt_tasks', 'mkt_reports', 'mkt_top', 'mkt_styles',
    'mkt_posts', 'mkt_video', 'recall_docs', 'recall_fts', 'recall_tg', 'recall_vec', 'recall_vec_done',
  ]) assert.ok(tables.includes(table), `Missing table: ${table}`);
  for (const c of ['external_id', 'meta', 'urgency', 'rule_id']) assert.ok(columns(db, 'inbox').includes(c), c);
  db.exec(`
    INSERT INTO recall_docs (id, ref, kind, title, body) VALUES (57, 'note:2', 'memory', 'Vector fixture', 'green marker');
    INSERT INTO recall_vec VALUES (57, 0, X'0001');
    INSERT INTO recall_vec_done VALUES (57);
  `);
  assert.deepEqual(search(db, 'green'), [57]);
  db.exec("UPDATE recall_docs SET title = 'Purple' WHERE id = 57");
  assert.deepEqual(search(db, 'purple'), [57]);
  assert.deepEqual(search(db, 'vector'), []);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recall_vec').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recall_vec_done').get().n, 0);
  db.exec('DELETE FROM recall_docs WHERE id = 57');
  assert.deepEqual(search(db, 'purple'), []);
  assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('partially migrated unversioned data gets only missing columns and cost conversion once', (t) => {
  const db = open(t);
  seedLegacy(db);
  migrate(db);
  migrate(db);
  assert.equal(version(db), SCHEMA_VERSION);
  assert.deepEqual(
    db.prepare('SELECT status, cost, cost_total FROM runs ORDER BY id').all().map(Object.values),
    [['done', 0.3, 0.3], ['running', 0.22, 0.52], ['queued', null, null]],
  );
  assert.equal(db.prepare('SELECT direction FROM expenses WHERE id = 30').get().direction, 'out');
  assert.deepEqual(Object.values(db.prepare('SELECT format, script FROM mkt_video WHERE id = 40').get()), ['Short', '']);
  assert.deepEqual(search(db, 'pencil'), [51]);
  assert.equal(db.prepare('SELECT note FROM personal_fixture').get().note, 'preserved');
});

test('adopting a deployed-style unversioned schema keeps spend, callback, vectors and extra rows across reopen', (t) => {
  const file = path.join(process.env.DATA_DIR, 'previous-release.db');
  const old = new DatabaseSync(file);
  try {
    seedLegacy(old, { spent: true });
    assert.equal(version(old), 0);
    migrate(old);
  } finally {
    old.close();
  }
  const db = open(t, file);
  migrate(db);
  assert.equal(version(db), SCHEMA_VERSION);
  assert.deepEqual(
    db.prepare('SELECT id, status, cost, cost_total FROM runs ORDER BY id').all().map(Object.values),
    [[21, 'done', 0.11, 0.5], [22, 'running', 0.22, 0.72], [23, 'queued', null, null]],
  );
  assert.equal(db.prepare('SELECT direction FROM expenses WHERE id = 30').get().direction, 'in');
  assert.equal(db.prepare('SELECT script FROM mkt_video WHERE id = 40').get().script, 'saved script');
  assert.equal(db.prepare('SELECT value FROM bot_tokens WHERE key = ?').get('persisted').value, '"callback"');
  assert.deepEqual([...db.prepare('SELECT vec FROM recall_vec WHERE doc_id = 51').get().vec], [60, 0, 64]);
  assert.deepEqual(Object.values(db.prepare('SELECT secret_hash, expires_at FROM dashboard_sessions').get()), ['fixture-hash', 99]);
  assert.deepEqual(search(db, 'pencil'), [51]);
  assert.equal(db.prepare('SELECT note FROM personal_fixture').get().note, 'preserved');
});

test('failure rolls back earlier migration DDL and version markers; retry works after the cause is fixed', (t) => {
  const db = open(t);
  db.exec('CREATE VIEW mkt_reports AS SELECT 1 AS at');
  assert.throws(() => migrate(db), /SQLite migration 2 \(migrateWorkflows\) failed/);
  assert.equal(version(db), 0);
  assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name = 'projects'").get(), undefined);
  assert.equal(db.prepare('SELECT * FROM mkt_reports').get().at, 1);
  db.exec('DROP VIEW mkt_reports');
  migrate(db);
  assert.equal(version(db), SCHEMA_VERSION);
});

test('future schema versions are not modified', (t) => {
  const db = open(t);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  assert.throws(() => migrate(db), /Unsupported SQLite schema version/);
  assert.equal(version(db), SCHEMA_VERSION + 1);
  assert.deepEqual(db.prepare('SELECT name FROM sqlite_schema').all(), []);
});

test('transaction throws on async work and rolls back failed multi-write changes', (t) => {
  const db = open(t);
  db.exec('CREATE TABLE example (id INTEGER PRIMARY KEY)');
  assert.throws(() => withTransaction(db, async () => {
    db.exec('INSERT INTO example VALUES (4)');
  }), /must be synchronous/);
  assert.throws(() => withTransaction(db, () => {
    db.exec('INSERT INTO example VALUES (1)');
    return Promise.reject(new Error('async by mistake'));
  }), /must be synchronous/);
  assert.throws(() => withTransaction(db, () => {
    db.exec('INSERT INTO example VALUES (1); INSERT INTO example VALUES (1);');
  }), /UNIQUE constraint failed/);
  assert.deepEqual(db.prepare('SELECT * FROM example').all(), []);
  assert.equal(withTransaction(db, () => {
    db.exec('INSERT INTO example VALUES (2)');
    return 2;
  }), 2);
  assert.equal(db.prepare('SELECT id FROM example').get().id, 2);
});

test('KV reads use a fallback for malformed legacy values, preserving valid JSON null and false', async () => {
  const { kvGet, kvSet, run, closeDb } = await import('../src/db.js');
  try {
    run('INSERT INTO kv (key, value) VALUES (?, ?), (?, ?)', 'malformed', '{not json', 'sql_null', null);
    assert.equal(kvGet('not_found', 7), 7);
    assert.equal(kvGet('sql_null', 7), 7);
    assert.equal(kvGet('malformed', 7), 7);
    kvSet('valid_null', null);
    kvSet('valid_boolean', false);
    assert.equal(kvGet('valid_null', 7), null);
    assert.equal(kvGet('valid_boolean', 7), false);
    assert.throws(() => kvSet('malformed', undefined), /JSON-serializable/);
    assert.equal(kvGet('malformed', 7), 7);
  } finally {
    closeDb();
  }
  assert.doesNotThrow(closeDb);
});

test('a database already at version 3 gets the columns added to migrateCore later', (t) => {
  const db = open(t);
  migrate(db);
  db.exec('DROP TABLE mkt_posts');
  db.exec(`CREATE TABLE mkt_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, network TEXT NOT NULL, style_id INTEGER, topic TEXT DEFAULT '', text TEXT NOT NULL,
    top_id INTEGER, author TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'черновик', url TEXT DEFAULT '', views INTEGER, reactions INTEGER, leads INTEGER, at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
  db.exec('PRAGMA user_version = 3');
  migrate(db);
  const cols = db.prepare("SELECT name FROM pragma_table_info('mkt_posts')").all().map((r) => r.name);
  assert.ok(cols.includes('published_at') && cols.includes('approved_at'));
  assert.equal(version(db), SCHEMA_VERSION);
});
