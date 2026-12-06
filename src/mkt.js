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
  return { dept: d, cols: COLS, depts: DEPTS, tasks, reports, ...(['head', 'content', 'product'].includes(d) ? { content: contentBoard() } : {}) };
}

// Для агента: открытые задачи коротким списком.
export function tasksText({ dept = 'head', owner = '' } = {}) {
  const rows = board({ dept }).tasks.filter((t) => t.status !== 'готово' && (!owner || t.owner.toLowerCase() === owner.toLowerCase()));
  return rows.map((t) => `#${t.id} [${t.status}] ${DEPTS[t.dept]}${t.owner ? `, ${t.owner}` : ''}: ${t.title}${t.note ? ` (${t.note})` : ''}`).join('\n') || 'Открытых задач нет';
}

// Контент-конвейер (Kai 6.12.2026): контент из конкурентов. 7:00 разведчик кладёт самые популярные посты
// конкурентов за сутки (mkt_top), 8:00 автор текстов пишет посты в Threads, LinkedIn и Telegram-канал
// (mkt_posts), стили идут по кругу (mkt_styles), SEO-автор пишет статью в блог. Из топа растёт банк идей
// для видео с набросками сценариев (mkt_video). 19:00 считается, какой стиль заходит лучше.
export const NETWORKS = ['threads', 'linkedin', 'telegram', 'blog', 'instagram', 'youtube'];
export const POST_ST = ['черновик', 'ждёт Кая', 'вышел', 'отказ'];
export const VIDEO_ST = ['новая', 'снять', 'снято', 'отказ'];
export const STYLE_KINDS = ['текст', 'статья', 'карусель', 'видео'];

db.exec(`CREATE TABLE IF NOT EXISTS mkt_top (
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
  top_id INTEGER, author TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'новая', at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`);
// Видео (6.12.2026, из конвейера 503da49): как снимать и черновик сценария 30–60 секунд по таймкодам.
for (const col of ['format', 'script']) {
  if (!all('PRAGMA table_info(mkt_video)').some((c) => c.name === col)) db.exec(`ALTER TABLE mkt_video ADD COLUMN ${col} TEXT DEFAULT ''`);
}

const pad = (n) => String(n).padStart(2, '0');
// День по часовому поясу владельца (процесс живёт в OWNER_TZ).
export const today = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const int = (v) => (v == null || v === '' ? null : Math.max(0, Math.round(Number(v)) || 0));
// lower() в SQLite не знает кириллицу: сравниваем в JS.
const low = (v) => String(v || '').trim().toLowerCase();
const oneOf = (v, list, what) => { if (list.includes(v)) return v; throw new Error(`${what}: ${list.join(', ')}`); };

export function addTop({ source, title, url = '', views = 0, forwards = 0, reactions = 0, why = '', day = today() }) {
  if (!String(source || '').trim() || !String(title || '').trim()) throw new Error('Нужны source и title');
  const dup = url && get('SELECT id FROM mkt_top WHERE url = ? AND day = ?', url, day);
  if (dup) return { id: dup.id, dup: true };
  const r = run('INSERT INTO mkt_top (day, source, url, title, views, forwards, reactions, why, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    day, clip(source, 80), clip(url, 300), clip(title, 400), int(views) || 0, int(forwards) || 0, int(reactions) || 0, clip(why, 600), now());
  bus.change('mkt');
  return { id: Number(r.lastInsertRowid) };
}
export const topOf = (day = today()) => all('SELECT * FROM mkt_top WHERE day = ? ORDER BY views DESC, forwards DESC', day);

// Отбор постов конкурентов для топа (из конвейера 503da49). «Популярный» значит просмотры выше среднего
// своего канала (хит маленького канала тоже считается); молодой пост ещё набирает просмотры, его цифра
// пересчитывается на сутки (не больше ×3). Реклама, короткие посты, уже взятые в топ и одна новость
// в нескольких каналах отсеиваются. channels: [{ source, base, posts: [{ id, at, text, views, forwards, reactions }] }]
// за последнюю неделю. Без базы и Telegram: проверяется в test/mkt.test.js.
export const AD_RE = /erid|#реклама|реклама\b|партн[её]рский материал|розыгрыш|giveaway|промокод/i;
const words = (t) => new Set(String(t).toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, ' ').split(/\s+/).filter((w) => w.length > 4));
export const similar = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };
export function rankRivals(channels, { at = Date.now(), windowH = 36, minAgeH = 3, minLen = 200, limit = 5, usedUrls = [] } = {}) {
  const used = new Set(usedUrls);
  const cands = [];
  const skipped = { ads: 0, short: 0, used: 0, same: 0 };
  for (const c of channels) {
    const posts = (c.posts || []).filter((p) => p.views > 0);
    const old = posts.filter((p) => at - p.at > 86400000);
    const pool = old.length >= 3 ? old : posts;
    const avg = pool.length ? pool.reduce((s, p) => s + p.views, 0) / pool.length : 0;
    if (!avg) continue;
    for (const p of posts) {
      const age = at - p.at;
      if (age < minAgeH * 3600000 || age > windowH * 3600000) continue;
      if (AD_RE.test(p.text || '')) { skipped.ads++; continue; }
      if (String(p.text || '').length < minLen) { skipped.short++; continue; }
      const url = c.base ? `${c.base}/${p.id}` : '';
      if (url && used.has(url)) { skipped.used++; continue; }
      const views = age < 86400000 ? p.views * Math.min(3, 86400000 / Math.max(age, 3600000)) : p.views;
      const ratio = views / avg;
      if (ratio < 1) continue;
      cands.push({ source: c.source, url, text: String(p.text), views: p.views, forwards: p.forwards || 0, reactions: p.reactions || 0, ratio: Math.round(ratio * 10) / 10, hours: Math.round(age / 3600000) });
    }
  }
  cands.sort((a, b) => b.ratio - a.ratio || b.forwards - a.forwards || b.reactions - a.reactions);
  const picked = [];
  for (const c of cands) {
    if (picked.length >= limit) break;
    if (picked.some((x) => similar(x.text, c.text) > 0.35)) { skipped.same++; continue; }
    picked.push(c);
  }
  return { picked, candidates: cands.length, skipped };
}
// Ссылки постов, уже взятых в топ за последние 14 дней: второй раз не берутся.
export const usedTopUrls = () => all(`SELECT url FROM mkt_top WHERE url != '' AND at > ?`, Date.now() - 14 * 86400000).map((r) => r.url);

export function addStyle({ kind, name, how = '', author = '' }) {
  if (!String(name || '').trim()) throw new Error('Нужно название стиля');
  const k = oneOf(kind, STYLE_KINDS, 'Виды стилей');
  if (all('SELECT name FROM mkt_styles WHERE kind = ?', k).some((r) => low(r.name) === low(name))) throw new Error('Такой стиль уже есть');
  if (get('SELECT COUNT(*) c FROM mkt_styles WHERE kind = ?', k).c >= 10) throw new Error(`У вида «${k}» уже 10 стилей`);
  const r = run('INSERT INTO mkt_styles (kind, name, how, author, at) VALUES (?, ?, ?, ?, ?)', k, clip(name, 80), clip(how, 800), clip(author, 60), now());
  bus.change('mkt');
  return { id: Number(r.lastInsertRowid) };
}

// Стили с итогами: сколько постов, средние просмотры и реакции у вышедших, заявки. next: стиль, который
// дольше всех не использовался в этой сети (по кругу).
export function styles({ kind = 'текст', network = '' } = {}) {
  const rows = all(`SELECT s.*, COUNT(p.id) posts, SUM(p.status = 'вышел') out, AVG(CASE WHEN p.status = 'вышел' THEN p.views END) views,
      AVG(CASE WHEN p.status = 'вышел' THEN p.reactions END) reactions, SUM(COALESCE(p.leads, 0)) leads,
      MAX(CASE WHEN ? = '' OR p.network = ? THEN p.at END) last
    FROM mkt_styles s LEFT JOIN mkt_posts p ON p.style_id = s.id WHERE s.kind = ? GROUP BY s.id ORDER BY s.id`, network, network, kind);
  // В один день у каждой сети свой стиль (из конвейера 503da49): стиль, уже взятый сегодня другой сетью, идёт в конец.
  const taken = new Set(network ? all('SELECT DISTINCT style_id FROM mkt_posts WHERE day = ? AND network != ? AND style_id IS NOT NULL', today(), network).map((r) => r.style_id) : []);
  const next = [...rows].sort((a, b) => taken.has(a.id) - taken.has(b.id) || (a.last || 0) - (b.last || 0) || a.id - b.id)[0] || null;
  return { kind, network, rows, next };
}
export function stylesText(a = {}) {
  const s = styles(a);
  if (!s.rows.length) return `Стилей вида «${s.kind}» ещё нет: придумай 10 очень разных и сохрани через mkt_style_add.`;
  const r1 = (v) => (v == null ? '–' : Math.round(v));
  return `${s.rows.map((r) => `#${r.id} ${r.name}: постов ${r.posts}, вышло ${r.out || 0}, просмотры ${r1(r.views)}, реакции ${r1(r.reactions)}, заявки ${r.leads || 0}${r.how ? `. Как: ${r.how}` : ''}`).join('\n')}
${s.rows.length < 10 ? `Стилей ${s.rows.length} из 10: добавь недостающие через mkt_style_add.\n` : ''}Следующий по кругу${s.network ? ` для ${s.network}` : ''}: #${s.next.id} ${s.next.name}`;
}

export function addPost({ network, text, style_id = null, topic = '', top_id = null, author = '', day = today() }) {
  if (!String(text || '').trim()) throw new Error('Пустой пост');
  const nw = oneOf(String(network || '').toLowerCase(), NETWORKS, 'Сети');
  if (style_id != null && !get('SELECT id FROM mkt_styles WHERE id = ?', Number(style_id))) throw new Error('Нет такого стиля');
  const t = now();
  const r = run('INSERT INTO mkt_posts (day, network, style_id, topic, text, top_id, author, status, at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    day, nw, style_id == null ? null : Number(style_id), clip(topic, 200), clip(text, 12000), top_id == null ? null : Number(top_id), clip(author, 60), 'черновик', t, t);
  bus.change('mkt');
  return get('SELECT * FROM mkt_posts WHERE id = ?', Number(r.lastInsertRowid));
}
export function updatePost(id, { status, text, url, views, reactions, leads } = {}) {
  const row = get('SELECT * FROM mkt_posts WHERE id = ?', Number(id));
  if (!row) throw new Error('Нет такого поста');
  if (status != null) oneOf(status, POST_ST, 'Статусы');
  run('UPDATE mkt_posts SET status = ?, text = ?, url = ?, views = ?, reactions = ?, leads = ?, updated_at = ? WHERE id = ?',
    status ?? row.status, text ? clip(text, 12000) : row.text, url != null ? clip(url, 300) : row.url,
    views != null ? int(views) : row.views, reactions != null ? int(reactions) : row.reactions, leads != null ? int(leads) : row.leads, now(), row.id);
  bus.change('mkt');
  return get('SELECT * FROM mkt_posts WHERE id = ?', row.id);
}
export const postsOf = ({ day = '', status = '', days = 3 } = {}) => all(`SELECT p.*, s.name style FROM mkt_posts p LEFT JOIN mkt_styles s ON s.id = p.style_id
  WHERE ${day ? 'p.day = ?' : 'p.at > ?'} ${status ? 'AND p.status = ?' : ''} ORDER BY p.at DESC LIMIT 100`, ...[day || Date.now() - days * 86400000, ...(status ? [status] : [])]);

export function addVideo({ title, hook = '', points = '', cta = '', format = '', script = '', top_id = null, author = '' }) {
  if (!String(title || '').trim()) throw new Error('Нужна тема видео');
  if (all(`SELECT title FROM mkt_video WHERE status != 'отказ'`).some((r) => low(r.title) === low(title))) throw new Error('Такая идея уже есть в банке');
  const t = now();
  const r = run('INSERT INTO mkt_video (title, hook, points, cta, format, script, top_id, author, status, at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    clip(title, 200), clip(hook, 400), clip(points, 2000), clip(cta, 300), clip(format, 200), clip(script, 3000), top_id == null ? null : Number(top_id), clip(author, 60), 'новая', t, t);
  bus.change('mkt');
  return { id: Number(r.lastInsertRowid) };
}
export function updateVideo(id, { status } = {}) {
  const row = get('SELECT * FROM mkt_video WHERE id = ?', Number(id));
  if (!row) throw new Error('Нет такой идеи');
  run('UPDATE mkt_video SET status = ?, updated_at = ? WHERE id = ?', oneOf(status, VIDEO_ST, 'Статусы'), now(), row.id);
  bus.change('mkt');
  return get('SELECT * FROM mkt_video WHERE id = ?', row.id);
}
// Банк: новые и отобранные «снять»; снятые и отказы держатся 14 дней.
export const videos = () => all(`SELECT * FROM mkt_video WHERE status IN ('новая', 'снять') OR updated_at > ? ORDER BY status = 'снять' DESC, at DESC LIMIT 200`, Date.now() - 14 * 86400000);

// Всё для страницы Контента в пульте.
export function contentBoard() {
  const d = today();
  let top = topOf(d), topDay = d;
  if (!top.length) { const last = get('SELECT MAX(day) d FROM mkt_top'); if (last?.d) { topDay = last.d; top = topOf(last.d); } }
  return { topDay, top, posts: postsOf({ days: 3 }), videos: videos(), styles: styles({ kind: 'текст' }).rows };
}
