// Отдел маркетинга (Kai 6.12.2026): Глеб утром ставит задачи, сотрудники двигают их по колонкам и пишут
// отчёты (утро, день, вечер), Глеб приносит Каю решения с вариантами. Пульт показывает на странице отдела
// цель, план, канбан задач и живой отчёт. Задачи владельца («Дела») удалены 5.12, это отдельная доска отдела.
import { db, all, get, run, now } from './db.js';
import { bus } from './bus.js';

export const DEPTS = { head: 'Руководитель маркетинга', product: 'Продуктовый маркетинг', growth: 'Привлечение', content: 'Контент и бренд', crm: 'CRM-маркетинг', analytics: 'Аналитика' };
export const COLS = ['сделать', 'в работе', 'ждёт Кая', 'готово'];
export const KINDS = ['утро', 'день', 'вечер', 'отчёт', 'решение'];

db.exec(`CREATE TABLE IF NOT EXISTS mkt_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, owner TEXT DEFAULT '', title TEXT NOT NULL, note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'сделать', created_by TEXT DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mkt_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, author TEXT DEFAULT '', kind TEXT NOT NULL DEFAULT 'отчёт',
  text TEXT NOT NULL, run_id INTEGER, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_mkt_reports_at ON mkt_reports(at);`);

const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const deptOf = (d) => { if (DEPTS[d]) return d; throw new Error(`Нет такого отдела: ${d}. Есть: ${Object.keys(DEPTS).join(', ')}`); };

export function addTask({ dept, title, owner = '', note = '', status = 'сделать', by = '' }) {
  if (!String(title || '').trim()) throw new Error('Нужно название задачи');
  const st = COLS.includes(status) ? status : 'сделать';
  const t = now();
  const r = run('INSERT INTO mkt_tasks (dept, owner, title, note, status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    deptOf(dept), clip(owner, 60), clip(title, 200), clip(note, 1000), st, clip(by, 60), t, t);
  bus.change('mkt');
  return get('SELECT * FROM mkt_tasks WHERE id = ?', Number(r.lastInsertRowid));
}

export function updateTask(id, { status, title, owner, note, dept } = {}) {
  const row = get('SELECT * FROM mkt_tasks WHERE id = ?', Number(id));
  if (!row) throw new Error('Нет такой задачи');
  if (status != null && !COLS.includes(status)) throw new Error(`Колонки: ${COLS.join(', ')}`);
  run('UPDATE mkt_tasks SET status = ?, title = ?, owner = ?, note = ?, dept = ?, updated_at = ? WHERE id = ?',
    status ?? row.status, title ? clip(title, 200) : row.title, owner != null ? clip(owner, 60) : row.owner,
    note != null ? clip(note, 1000) : row.note, dept ? deptOf(dept) : row.dept, now(), row.id);
  bus.change('mkt');
  return get('SELECT * FROM mkt_tasks WHERE id = ?', row.id);
}

export function addReport({ dept, text, kind = 'отчёт', author = '', run_id = null }) {
  if (!String(text || '').trim()) throw new Error('Пустой отчёт');
  const r = run('INSERT INTO mkt_reports (dept, author, kind, text, run_id, at) VALUES (?, ?, ?, ?, ?, ?)',
    deptOf(dept), clip(author, 60), KINDS.includes(kind) ? kind : 'отчёт', clip(text, 4000), run_id, now());
  bus.change('mkt');
  return { id: Number(r.lastInsertRowid) };
}

// Доска отдела. head видит все отделы. Готовые задачи держатся 7 дней, отчёты за 3 дня.
export function board({ dept = 'head', days = 3 } = {}) {
  const d = deptOf(dept), all_ = d === 'head';
  const where = all_ ? '' : 'dept = ? AND ';
  const args = all_ ? [] : [d];
  const tasks = all(`SELECT * FROM mkt_tasks WHERE ${where}(status != 'готово' OR updated_at > ?) ORDER BY updated_at DESC LIMIT 300`, ...args, Date.now() - 7 * 86400000);
  const reports = all(`SELECT * FROM mkt_reports WHERE ${where}at > ? ORDER BY at DESC LIMIT 100`, ...args, Date.now() - days * 86400000);
  return { dept: d, cols: COLS, depts: DEPTS, tasks, reports };
}

// Для агента: открытые задачи коротким списком.
export function tasksText({ dept = 'head', owner = '' } = {}) {
  const rows = board({ dept }).tasks.filter((t) => t.status !== 'готово' && (!owner || t.owner.toLowerCase() === owner.toLowerCase()));
  return rows.map((t) => `#${t.id} [${t.status}] ${DEPTS[t.dept]}${t.owner ? `, ${t.owner}` : ''}: ${t.title}${t.note ? ` (${t.note})` : ''}`).join('\n') || 'Открытых задач нет';
}
