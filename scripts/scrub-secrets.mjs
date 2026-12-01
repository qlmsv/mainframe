#!/usr/bin/env node
// Masks keys and tokens that already got into stored history, with the same rules the mainframe uses
// on the way in (src/secrets.js). Values are never printed, only counts.
//   node scripts/scrub-secrets.mjs [--dry] [--db file.db ...] [--files path ...]
//   --db: sqlite files (every text column of every table; FTS follows through its triggers, then VACUUM)
//   --files: text files or folders (.jsonl line by line as JSON, other text as is; binary files skipped)
// Without arguments: data/mainframe.db, data/backups/*.db, data/logs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { collectLiterals, makeRedactor } from '../src/secrets.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const envText = read(path.join(ROOT, '.env'));
const mcpFile = (process.env.MCP_CONFIG || 'mcp.json').replace(/^~/, os.homedir());
const literals = collectLiterals({ envText, mcpText: read(path.resolve(ROOT, mcpFile)) });
const redact = makeRedactor(literals);

// The values to count separately (by name in .env), never shown.
const WATCH = {};
for (const line of envText.split('\n')) {
  const m = /^\s*(COMPOSIO_API_KEY|YANDEX_METRIKA_TOKEN|TELEGRAM_SESSION_STRING|BOT_TOKEN)\s*=\s*["']?(.+?)["']?\s*$/.exec(line);
  if (m && m[2].length >= 12) WATCH[m[1]] = m[2];
}
const count = (s, v) => (s && v ? String(s).split(v).length - 1 : 0);
const watchCounts = (s) => Object.fromEntries(Object.entries(WATCH).map(([k, v]) => [k, count(s, v)]));
const add = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = (a[k] || 0) + v; };

// JSON keeps being valid JSON: strings inside are masked one by one.
function deep(v) {
  if (typeof v === 'string') return redact(v);
  if (Array.isArray(v)) return v.map(deep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)]));
  return v;
}
function scrubText(s) {
  const out = redact(s);
  if (out === s) return s;
  const t = s.trimStart();
  if (t.startsWith('{') || t.startsWith('[')) {
    try { return JSON.stringify(deep(JSON.parse(s))); } catch { /* not JSON */ }
  }
  return out;
}

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const pick = (flag) => { const out = []; let on = false; for (const a of args) { if (a.startsWith('--')) { on = a === flag; continue; } if (on) out.push(a); } return out; };
let dbs = pick('--db');
let files = pick('--files');
if (!dbs.length && !files.length) {
  const data = path.join(ROOT, 'data');
  dbs = [path.join(data, 'mainframe.db'), ...fs.readdirSync(path.join(data, 'backups')).filter((f) => f.endsWith('.db')).map((f) => path.join(data, 'backups', f))];
  files = [path.join(data, 'logs')];
}

const total = { before: {}, after: {}, changed: 0 };

function scrubDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 15000');
  const before = {}; const after = {}; let changed = 0;
  const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
    .filter((t) => !/VIRTUAL TABLE/i.test(t.sql || '') && !/_(data|idx|docsize|config|content)$/.test(t.name) || t.name === 'recall_docs');
  for (const { name, sql } of tables) {
    if (/WITHOUT ROWID/i.test(sql || '')) continue;
    const cols = db.prepare(`PRAGMA table_info("${name}")`).all().filter((c) => !c.type || /TEXT|CHAR|CLOB|JSON/i.test(c.type)).map((c) => c.name);
    for (const col of cols) {
      const rows = db.prepare(`SELECT rowid AS rid, "${col}" AS v FROM "${name}" WHERE typeof("${col}") = 'text'`).all();
      const upd = db.prepare(`UPDATE "${name}" SET "${col}" = ? WHERE rowid = ?`);
      db.exec('BEGIN');
      for (const { rid, v } of rows) {
        add(before, watchCounts(v));
        const nv = scrubText(v);
        add(after, watchCounts(nv));
        if (nv !== v) { changed++; if (!dry) upd.run(nv, rid); }
      }
      db.exec('COMMIT');
    }
  }
  if (!dry && changed) {
    try { db.exec("INSERT INTO recall_fts(recall_fts) VALUES ('rebuild')"); } catch { /* no FTS here */ }
    db.exec('VACUUM');
  }
  db.close();
  return { before, after, changed };
}

const isText = (buf) => !buf.subarray(0, 4096).includes(0);
function scrubFile(file) {
  const buf = fs.readFileSync(file);
  if (!isText(buf)) return null;
  const s = buf.toString('utf8');
  const before = watchCounts(s);
  let out;
  if (file.endsWith('.jsonl')) out = s.split('\n').map((l) => (l.trim() ? scrubText(l) : l)).join('\n');
  else out = scrubText(s);
  const after = watchCounts(out);
  const changed = out !== s;
  if (changed && !dry) {
    const st = fs.statSync(file);
    const tmp = `${file}.scrub-${process.pid}`;
    fs.writeFileSync(tmp, out, { mode: st.mode & 0o777 });
    fs.renameSync(tmp, file);
  }
  return { before, after, changed: changed ? 1 : 0 };
}
function* walk(p) {
  let st; try { st = fs.lstatSync(p); } catch { return; }
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) { for (const f of fs.readdirSync(p)) yield* walk(path.join(p, f)); return; }
  if (st.isFile() && st.size < 200 * 1024 * 1024 && !/\.(db|db-wal|db-shm|sqlite|png|jpe?g|gif|webp|mp4|mov|mp3|m4a|ogg|wav|zip|gz|tgz|bundle|pdf)$/i.test(p)) yield p;
}

const report = [];
for (const f of dbs) {
  if (!fs.existsSync(f)) continue;
  const r = scrubDb(f);
  add(total.before, r.before); add(total.after, r.after); total.changed += r.changed;
  report.push({ target: path.basename(f), changed: r.changed, before: r.before, after: r.after });
}
let fileCount = 0; const fb = {}; const fa = {}; let fchanged = 0;
for (const root of files) {
  for (const f of walk(root)) {
    let r; try { r = scrubFile(f); } catch { continue; }
    if (!r) continue;
    fileCount++; add(fb, r.before); add(fa, r.after); fchanged += r.changed;
  }
}
if (files.length) {
  add(total.before, fb); add(total.after, fa); total.changed += fchanged;
  report.push({ target: `files (${fileCount})`, changed: fchanged, before: fb, after: fa });
}
console.log(JSON.stringify({ dry, report, total }, null, 1));
