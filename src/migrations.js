// @ts-check
// SQLite schema history. The two unversioned releases (8ab6f70 and 51d2a27)
// built their schema incrementally on import. Adopt those databases in place:
// only add missing objects or columns and keep the old binaries able to read them.
// Append new migrations at the end; never edit a migration that has shipped.

// Do not hold a writer lock across an await. Nesting is not supported.
export function withTransaction(db, fn) {
  if (typeof fn !== 'function' || Object.prototype.toString.call(fn) === '[object AsyncFunction]') {
    throw new TypeError('SQLite transaction callback must be synchronous');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    if (typeof result?.then === 'function') {
      // Report the invalid callback through the synchronous error, not an
      // unhandled rejection if the caller accidentally returned a rejected Promise.
      if (result instanceof Promise) result.catch(() => {});
      throw new TypeError('SQLite transaction callback must be synchronous');
    }
    db.exec('COMMIT');
    return result;
  } catch (error) {
    // Some SQLite errors automatically roll back, so preserve the original error.
    try { db.exec('ROLLBACK'); } catch { /* transaction already ended */ }
    throw error;
  }
}

const columnNames = (db, table) => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
// Identifiers and declarations below are constants from this module, not input.
function addColumns(db, table, columns, existing = columnNames(db, table)) {
  for (const [name, type] of Object.entries(columns)) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}

function migrateCore(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  cwd TEXT NOT NULL,
  session_id TEXT,
  description TEXT DEFAULT '',
  keywords TEXT DEFAULT '',
  is_default INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS contacts (
  chat_id TEXT PRIMARY KEY,
  name TEXT,
  username TEXT,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  mode TEXT DEFAULT 'ask',
  updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  chat_id TEXT,
  name TEXT,
  username TEXT,
  text TEXT,
  last_message_id INTEGER,
  status TEXT DEFAULT 'new',
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  decision TEXT,
  draft TEXT,
  run_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  session_id TEXT,
  prompt TEXT,
  origin TEXT,
  status TEXT DEFAULT 'queued',
  result TEXT,
  cost REAL,
  inbox_id INTEGER,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE TABLE IF NOT EXISTS run_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES runs(id) ON DELETE CASCADE,
  kind TEXT,
  content TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  cron TEXT NOT NULL,
  prompt TEXT NOT NULL,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  enabled INTEGER DEFAULT 1,
  last_run_at INTEGER,
  last_status TEXT
);
CREATE TABLE IF NOT EXISTS log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT,
  message TEXT,
  run_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS bot_msgs (
  message_id INTEGER PRIMARY KEY,
  inbox_id INTEGER,
  project_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_run ON run_events(run_id);
CREATE INDEX IF NOT EXISTS idx_runs_project ON runs(project_id);
CREATE TABLE IF NOT EXISTS deferred_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER,
  project_id INTEGER,
  origin TEXT,
  inbox_id INTEGER,
  prompt TEXT,
  reason TEXT,
  due_at INTEGER NOT NULL,
  status TEXT DEFAULT 'waiting',
  new_run_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS work_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  project TEXT,
  title TEXT NOT NULL,
  location TEXT,
  status TEXT DEFAULT 'сделано',
  run_id INTEGER,
  source TEXT,
  updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT,
  kind TEXT NOT NULL,
  channel TEXT,
  target TEXT,
  payload TEXT,
  status TEXT DEFAULT 'pending',
  due_at INTEGER,
  result TEXT,
  error TEXT,
  chat_id TEXT,
  message_id INTEGER,
  created_at INTEGER NOT NULL,
  done_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_outbox_key ON outbox(key);
CREATE INDEX IF NOT EXISTS idx_runs_started ON runs(started_at);
`);
  const runCols = columnNames(db, 'runs');
  addColumns(db, 'runs', {
    model: 'TEXT',
    cost_total: 'REAL',
    tokens_in: 'INTEGER',
    tokens_out: 'INTEGER',
    tokens_cache_read: 'INTEGER',
    tokens_cache_write: 'INTEGER',
    usage_total: 'TEXT',
    ctx_tokens: 'INTEGER',
    parent_run_id: 'INTEGER',
  }, runCols);
  // Before 14.11.2026 cost was cumulative. Never change spend on databases
  // that already have cost_total, including 8ab6f70 and 51d2a27.
  if (!runCols.has('cost_total')) backfillRunCosts(db);
  addColumns(db, 'inbox', { external_id: 'TEXT', meta: 'TEXT' });
  db.exec('CREATE INDEX IF NOT EXISTS idx_inbox_ext ON inbox(source, external_id)');
}

function backfillRunCosts(db) {
  db.exec('UPDATE runs SET cost_total = cost WHERE cost IS NOT NULL');
  const rows = db.prepare('SELECT id, project_id, session_id, cost_total FROM runs WHERE cost_total IS NOT NULL ORDER BY id').all();
  const lastBySession = new Map();
  const lastByProject = new Map(); // the project's main conversation, for runs in a copy of it
  const forkIds = new Set(db.prepare("SELECT DISTINCT run_id FROM run_events WHERE kind = 'system' AND content LIKE 'Сессия занята%'").all().map((x) => x.run_id));
  const upd = db.prepare('UPDATE runs SET cost = ? WHERE id = ?');
  for (const r of rows) {
    let base = lastBySession.get(r.session_id);
    // A copy starts from the main conversation's total at the moment it was copied: the largest
    // earlier total of that project not above its own.
    if (base == null && forkIds.has(r.id)) base = Math.max(-1, ...(lastByProject.get(r.project_id) || []).filter((x) => x <= r.cost_total));
    if (base === -1) base = null;
    const own = base != null && r.cost_total >= base ? r.cost_total - base : r.cost_total;
    upd.run(Math.round(own * 10000) / 10000, r.id);
    lastBySession.set(r.session_id, r.cost_total);
    if (!forkIds.has(r.id)) lastByProject.set(r.project_id, [...(lastByProject.get(r.project_id) || []).slice(-50), r.cost_total]);
  }
}

function migrateWorkflows(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'RUB',
  merchant TEXT,
  category TEXT,
  note TEXT,
  source TEXT,
  external_id TEXT UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS balances (
  account TEXT PRIMARY KEY,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  note TEXT,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS inbox_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  description TEXT NOT NULL,
  source TEXT,
  chat_id TEXT,
  sender TEXT,
  keywords TEXT,
  action TEXT NOT NULL,
  except_keywords TEXT,
  except_text TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  hits INTEGER DEFAULT 0,
  last_hit_at INTEGER,
  enabled INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS topics (
  chat_id TEXT NOT NULL,
  thread_id INTEGER NOT NULL,
  title TEXT,
  project_id INTEGER,
  role TEXT,
  match TEXT,
  PRIMARY KEY (chat_id, thread_id)
);
CREATE TABLE IF NOT EXISTS mkt_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, owner TEXT DEFAULT '', title TEXT NOT NULL, note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'сделать', created_by TEXT DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mkt_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, author TEXT DEFAULT '', kind TEXT NOT NULL DEFAULT 'отчёт',
  text TEXT NOT NULL, run_id INTEGER, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_mkt_reports_at ON mkt_reports(at);
CREATE TABLE IF NOT EXISTS mkt_top (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, source TEXT NOT NULL, url TEXT DEFAULT '', title TEXT NOT NULL,
  views INTEGER DEFAULT 0, forwards INTEGER DEFAULT 0, reactions INTEGER DEFAULT 0, why TEXT DEFAULT '', at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_mkt_top_day ON mkt_top(day);
CREATE TABLE IF NOT EXISTS mkt_styles (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, how TEXT DEFAULT '', author TEXT DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mkt_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, network TEXT NOT NULL, style_id INTEGER, topic TEXT DEFAULT '', text TEXT NOT NULL,
  top_id INTEGER, author TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'черновик', url TEXT DEFAULT '',
  views INTEGER, reactions INTEGER, leads INTEGER, at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_mkt_posts_day ON mkt_posts(day);
CREATE TABLE IF NOT EXISTS mkt_video (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, hook TEXT DEFAULT '', points TEXT DEFAULT '', cta TEXT DEFAULT '',
  top_id INTEGER, author TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'новая', at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bot_tokens (key TEXT PRIMARY KEY, value TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS dashboard_sessions (
  id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, device TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
`);
  addColumns(db, 'inbox', { urgency: 'TEXT', rule_id: 'INTEGER' });
  addColumns(db, 'expenses', { direction: "TEXT DEFAULT 'out'" });
  addColumns(db, 'mkt_video', { format: "TEXT DEFAULT ''", script: "TEXT DEFAULT ''" });
  // Kai 6.12.2026: когда пост одобрен и когда вышел (воронка, лучшее время).
  addColumns(db, 'mkt_posts', { approved_at: 'INTEGER', published_at: 'INTEGER' });
}

function migrateRecall(db) {
  const hadFts = db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'recall_fts' AND type = 'table'").get();
  db.exec(`
CREATE TABLE IF NOT EXISTS recall_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, chat TEXT, who TEXT,
  at INTEGER, title TEXT, body TEXT NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS recall_fts USING fts5(title, body, who, content='recall_docs', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS recall_ai AFTER INSERT ON recall_docs BEGIN
  INSERT INTO recall_fts(rowid, title, body, who) VALUES (new.id, new.title, new.body, new.who); END;
CREATE TRIGGER IF NOT EXISTS recall_ad AFTER DELETE ON recall_docs BEGIN
  INSERT INTO recall_fts(recall_fts, rowid, title, body, who) VALUES ('delete', old.id, old.title, old.body, old.who); END;
CREATE TRIGGER IF NOT EXISTS recall_au AFTER UPDATE ON recall_docs BEGIN
  INSERT INTO recall_fts(recall_fts, rowid, title, body, who) VALUES ('delete', old.id, old.title, old.body, old.who);
  INSERT INTO recall_fts(rowid, title, body, who) VALUES (new.id, new.title, new.body, new.who); END;
CREATE TABLE IF NOT EXISTS recall_tg (chat TEXT NOT NULL, msg_id INTEGER NOT NULL, at INTEGER, who TEXT, text TEXT, PRIMARY KEY (chat, msg_id));
CREATE TABLE IF NOT EXISTS recall_vec (doc_id INTEGER NOT NULL, chunk INTEGER NOT NULL, vec BLOB NOT NULL, PRIMARY KEY (doc_id, chunk));
CREATE TABLE IF NOT EXISTS recall_vec_done (doc_id INTEGER PRIMARY KEY);
-- A changed or deleted document loses its vectors and is embedded again on the next pass.
CREATE TRIGGER IF NOT EXISTS recall_vec_au AFTER UPDATE ON recall_docs WHEN old.body IS NOT new.body OR old.title IS NOT new.title BEGIN
    DELETE FROM recall_vec WHERE doc_id = old.id; DELETE FROM recall_vec_done WHERE doc_id = old.id; END;
CREATE TRIGGER IF NOT EXISTS recall_vec_ad AFTER DELETE ON recall_docs BEGIN
    DELETE FROM recall_vec WHERE doc_id = old.id; DELETE FROM recall_vec_done WHERE doc_id = old.id; END;
`);
  // Rare partial legacy setup: documents exist, but the external-content index
  // was never created. Index those rows once without touching an existing index.
  if (!hadFts && db.prepare('SELECT 1 FROM recall_docs LIMIT 1').get()) {
    db.exec("INSERT INTO recall_fts(recall_fts) VALUES ('rebuild')");
  }
}

// Columns appended to migrateCore after a database had passed version 1 never reached it
// (prod 6.12.2026: «no such column: published_at» broke the marketing page). Each one is added here
// again for such databases; addColumns skips what exists, so a fresh database is unaffected.
function migrateLateColumns(db) {
  addColumns(db, 'inbox', { urgency: 'TEXT', rule_id: 'INTEGER' });
  addColumns(db, 'expenses', { direction: "TEXT DEFAULT 'out'" });
  addColumns(db, 'mkt_video', { format: "TEXT DEFAULT ''", script: "TEXT DEFAULT ''" });
  addColumns(db, 'mkt_posts', { approved_at: 'INTEGER', published_at: 'INTEGER' });
}

// Входящие: what the owner has opened (7.12.2026). Everything before counts as read, so the first
// start after the update does not light up the whole history.
function migrateInboxRead(db) {
  addColumns(db, 'inbox', { read_at: 'INTEGER' });
  db.exec('UPDATE inbox SET read_at = created_at WHERE read_at IS NULL');
}

// GPT по подписке (7.12.2026): обложка и проверка поста, вопросы к GPT из чата с агентами.
function migrateGpt(db) {
  addColumns(db, 'mkt_posts', { image: 'TEXT', image_prompt: "TEXT DEFAULT ''", image_state: "TEXT DEFAULT ''", image_error: "TEXT DEFAULT ''",
    review: 'TEXT', review_state: "TEXT DEFAULT ''", review_at: 'INTEGER' });
  db.exec(`CREATE TABLE IF NOT EXISTS gpt_asks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER, prompt TEXT NOT NULL, answer TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'running',
  error TEXT DEFAULT '', at INTEGER NOT NULL, done_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_gpt_asks_project ON gpt_asks(project_id, at);`);
}

// Собрание руководителей отделов по кнопке в пульте (7.12.2026, src/meeting.js).
function migrateMeetings(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL, extra TEXT DEFAULT '', agenda TEXT DEFAULT '[]', parts TEXT DEFAULT '[]',
  run_id INTEGER, summary TEXT DEFAULT '', asks TEXT DEFAULT '[]', tasks TEXT DEFAULT '[]', error TEXT DEFAULT '',
  since INTEGER, started_at INTEGER NOT NULL, finished_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status, id);`);
}

// Собрания отделов: кто ведёт и какой отдел ('' общее собрание).
function migrateDeptMeetings(db) {
  addColumns(db, 'meetings', { place: "TEXT DEFAULT ''", chair_id: 'INTEGER' });
}

// Собрание общим чатом (Kai 7.12.2026): реплики по очереди, очередь говорящих, цифры на всё собрание.
function migrateMeetingChat(db) {
  addColumns(db, 'meetings', { queue: "TEXT DEFAULT '[]'", turn: 'TEXT', facts: "TEXT DEFAULT ''", chair_name: "TEXT DEFAULT ''" });
  db.exec(`CREATE TABLE IF NOT EXISTS meeting_msgs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id INTEGER NOT NULL, author TEXT NOT NULL, project_id INTEGER, text TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_meeting_msgs ON meeting_msgs(meeting_id, id);
UPDATE meetings SET status = 'ошибка', error = 'Прервано обновлением', finished_at = COALESCE(finished_at, started_at) WHERE status IN ('собираю', 'итог');`);
}

// The second copy of one payment (bank notification and merchant receipt), see src/finance.js.
function migrateExpenseTwins(db) {
  addColumns(db, 'expenses', { twin_id: 'TEXT' });
}

// Банк идей (Kai 7.12.2026): идея из топа конкурентов, по кнопке агент пишет пост или сценарий.
// post_at/script_at: когда Кай попросил (пульт показывает «пишется»), idea_id у поста: из какой идеи он.
function migrateIdeaBank(db) {
  addColumns(db, 'mkt_video', { post_at: 'INTEGER', post_net: "TEXT DEFAULT ''", script_at: 'INTEGER' });
  addColumns(db, 'mkt_posts', { idea_id: 'INTEGER' });
}

// Конвейер Идеи → Контент → Реклама → Клиенты (Kai 7.12.2026, src/pipeline.js): кампании рекламы как единицы
// конвейера и ходы конвейера (какой этап кого разбудил и чем кончилось).
function migratePipeline(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mkt_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, network TEXT DEFAULT '', post_id INTEGER, text TEXT DEFAULT '', audience TEXT DEFAULT '',
  budget REAL, currency TEXT DEFAULT '', status TEXT NOT NULL, spend REAL, clicks INTEGER, leads INTEGER, url TEXT DEFAULT '', note TEXT DEFAULT '',
  author TEXT DEFAULT '', at INTEGER NOT NULL, updated_at INTEGER NOT NULL, approved_at INTEGER, started_at INTEGER, stopped_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_mkt_campaigns_status ON mkt_campaigns(status, updated_at);
CREATE TABLE IF NOT EXISTS pipeline_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, stage TEXT NOT NULL, project_id INTEGER, agent TEXT DEFAULT '', run_id INTEGER, reason TEXT DEFAULT '',
  status TEXT NOT NULL, result TEXT DEFAULT '', at INTEGER NOT NULL, done_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_pipeline_moves ON pipeline_moves(stage, at);
CREATE INDEX IF NOT EXISTS idx_pipeline_moves_run ON pipeline_moves(run_id);`);
}

// Мои задачи владельца прямо в пульте (Kai 9.12.2026, src/todos.js) вместо Напоминаний Apple через Мак.
function migrateTodos(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, created_at INTEGER NOT NULL, done_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_todos_done ON todos(done_at);`);
}

// Поздравления с днём рождения (Kai 11.12.2026, src/birthdays.js): собранные даты и что уже отправлено.
function migrateBirthdays(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS birthday_people (
  user_id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '', username TEXT DEFAULT '', month INTEGER, day INTEGER, year INTEGER,
  bot INTEGER NOT NULL DEFAULT 0, mutual INTEGER NOT NULL DEFAULT 0, dialog INTEGER NOT NULL DEFAULT 0, auto_excl TEXT, checked_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_birthday_people_day ON birthday_people(month, day);
CREATE TABLE IF NOT EXISTS birthday_greetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, year INTEGER NOT NULL, status TEXT NOT NULL, text TEXT NOT NULL DEFAULT '',
  note TEXT DEFAULT '', created_at INTEGER NOT NULL, sent_at INTEGER, UNIQUE(user_id, year));`);
}

const MIGRATIONS = [migrateCore, migrateWorkflows, migrateRecall, migrateLateColumns, migrateInboxRead, migrateGpt, migrateMeetings, migrateDeptMeetings, migrateMeetingChat, migrateExpenseTwins, migrateIdeaBank, migratePipeline, migrateTodos, migrateBirthdays, migrateTaskSchedule];

function migrateTaskSchedule(db) {
  // Historical last_run_at may refer to a different schedule or a manual run.
  addColumns(db, 'tasks', { scheduled_at: 'INTEGER' });
}
export const SCHEMA_VERSION = MIGRATIONS.length;

export function migrate(db) {
  const version = () => {
    const current = db.prepare('PRAGMA user_version').get().user_version;
    if (current < 0 || current > SCHEMA_VERSION) {
      throw new Error(`Unsupported SQLite schema version ${current} (supported: 0–${SCHEMA_VERSION})`);
    }
    return current;
  };
  // On normal starts no schema write or migration lock is needed.
  if (version() === SCHEMA_VERSION) return;
  withTransaction(db, () => {
    // Another process may have migrated while we waited for the write lock.
    for (let current = version(); current < SCHEMA_VERSION; current++) {
      const step = MIGRATIONS[current];
      try {
        step(db);
        db.exec(`PRAGMA user_version = ${current + 1}`);
      } catch (cause) {
        throw new Error(`SQLite migration ${current + 1} (${step.name}) failed: ${cause.message}`, { cause });
      }
    }
  });
}
