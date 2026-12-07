// Отдел маркетинга (Kai 6.12.2026): Глеб утром ставит задачи, сотрудники двигают их по колонкам и пишут
// отчёты (утро, день, вечер), Глеб приносит Каю решения с вариантами. Пульт показывает на странице отдела
// цель, план, канбан задач и живой отчёт. Задачи владельца («Дела») удалены 5.12, это отдельная доска отдела.
import { all, get, run, now } from './db.js';
import { bus } from './bus.js';

export const DEPTS = { head: 'Руководитель маркетинга', product: 'Продуктовый маркетинг', growth: 'Привлечение', content: 'Контент и бренд', crm: 'CRM-маркетинг', analytics: 'Аналитика' };
export const COLS = ['сделать', 'в работе', 'ждёт Кая', 'готово'];
export const KINDS = ['утро', 'день', 'вечер', 'отчёт', 'решение'];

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
  return { overview: marketingOverview(), pulse: pulse(), dept: d, cols: COLS, depts: DEPTS, tasks, reports, content: contentBoard() };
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
// черновик → ждёт Кая → одобрен (Кай сказал «да», можно публиковать) → вышел; или отказ.
export const POST_ST = ['черновик', 'ждёт Кая', 'одобрен', 'вышел', 'отказ'];
export const VIDEO_ST = ['новая', 'снять', 'снято', 'отказ'];
export const STYLE_KINDS = ['текст', 'статья', 'карусель', 'видео'];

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

export function addPost({ network, text, style_id = null, topic = '', top_id = null, idea_id = null, author = '', day = today() }) {
  if (!String(text || '').trim()) throw new Error('Пустой пост');
  const nw = oneOf(String(network || '').toLowerCase(), NETWORKS, 'Сети');
  if (style_id != null && !get('SELECT id FROM mkt_styles WHERE id = ?', Number(style_id))) throw new Error('Нет такого стиля');
  const t = now();
  const idea = idea_id == null ? null : get('SELECT id, top_id FROM mkt_video WHERE id = ?', Number(idea_id));
  if (idea_id != null && !idea) throw new Error('Нет такой идеи');
  const r = run('INSERT INTO mkt_posts (day, network, style_id, topic, text, top_id, idea_id, author, status, at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    day, nw, style_id == null ? null : Number(style_id), clip(topic, 200), clip(text, 12000), top_id == null ? idea?.top_id ?? null : Number(top_id), idea?.id ?? null, clip(author, 60), 'черновик', t, t);
  bus.change('mkt');
  return get('SELECT * FROM mkt_posts WHERE id = ?', Number(r.lastInsertRowid));
}
// Время выхода: число (мс), строка даты или «сейчас» при переходе в «вышел».
const when = (v) => { if (v == null || v === '') return null; const t = typeof v === 'number' ? v : Date.parse(String(v)); if (!Number.isFinite(t) || t <= 0) throw new Error('Не понял время выхода'); return t; };
export const postById = (id) => get('SELECT * FROM mkt_posts WHERE id = ?', Number(id));
export function updatePost(id, { status, text, url, views, reactions, leads, published_at } = {}) {
  const row = get('SELECT * FROM mkt_posts WHERE id = ?', Number(id));
  if (!row) throw new Error('Нет такого поста');
  if (status != null) oneOf(status, POST_ST, 'Статусы');
  const st = status ?? row.status, t = now();
  const approved = st === 'одобрен' && row.status !== 'одобрен' ? t : row.approved_at;
  const published = when(published_at) ?? (st === 'вышел' ? row.published_at || t : row.published_at);
  run('UPDATE mkt_posts SET status = ?, text = ?, url = ?, views = ?, reactions = ?, leads = ?, approved_at = ?, published_at = ?, updated_at = ? WHERE id = ?',
    st, text ? clip(text, 12000) : row.text, url != null ? clip(url, 300) : row.url,
    views != null ? int(views) : row.views, reactions != null ? int(reactions) : row.reactions, leads != null ? int(leads) : row.leads,
    approved ?? null, published ?? null, t, row.id);
  // Пост встал на одобрение: GPT проверяет текст и рисует обложку (src/mkt-gpt.js).
  bus.change('mkt', row.id, st === 'ждёт Кая' && row.status !== 'ждёт Кая' ? { toWait: true } : {});
  return get('SELECT * FROM mkt_posts WHERE id = ?', row.id);
}
export const postsOf = ({ day = '', status = '', days = 3, limit = 100 } = {}) => all(`SELECT p.*, s.name style FROM mkt_posts p LEFT JOIN mkt_styles s ON s.id = p.style_id
  WHERE ${day ? 'p.day = ?' : 'p.at > ?'} ${status ? 'AND p.status = ?' : ''} ORDER BY p.at DESC LIMIT ${Math.min(500, Math.max(1, Number(limit) || 100))}`, ...[day || Date.now() - days * 86400000, ...(status ? [status] : [])]);

export function addVideo({ title, hook = '', points = '', cta = '', format = '', script = '', top_id = null, author = '' }) {
  if (!String(title || '').trim()) throw new Error('Нужна тема видео');
  if (all(`SELECT title FROM mkt_video WHERE status != 'отказ'`).some((r) => low(r.title) === low(title))) throw new Error('Такая идея уже есть в банке');
  const t = now();
  const r = run('INSERT INTO mkt_video (title, hook, points, cta, format, script, top_id, author, status, at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    clip(title, 200), clip(hook, 400), clip(points, 2000), clip(cta, 300), clip(format, 200), clip(script, 3000), top_id == null ? null : Number(top_id), clip(author, 60), 'новая', t, t);
  bus.change('mkt');
  return { id: Number(r.lastInsertRowid) };
}
export function updateVideo(id, { status, script, format, hook, points, cta } = {}) {
  const row = get('SELECT * FROM mkt_video WHERE id = ?', Number(id));
  if (!row) throw new Error('Нет такой идеи');
  const v = (x, old, n) => (x == null ? old : clip(x, n));
  run('UPDATE mkt_video SET status = ?, script = ?, format = ?, hook = ?, points = ?, cta = ?, updated_at = ? WHERE id = ?',
    status == null ? row.status : oneOf(status, VIDEO_ST, 'Статусы'), v(script, row.script, 3000), v(format, row.format, 200), v(hook, row.hook, 400), v(points, row.points, 2000), v(cta, row.cta, 300), now(), row.id);
  bus.change('mkt');
  return get('SELECT * FROM mkt_video WHERE id = ?', row.id);
}
// Идея из топа конкурентов (кнопка «В банк идей»): тема и чем цепляет берутся из топа. Уже взятая
// возвращается как есть, вторая копия не появляется.
export function ideaFromTop(topId, author = '') {
  const t = get('SELECT * FROM mkt_top WHERE id = ?', Number(topId));
  if (!t) throw new Error('Нет такого поста в топе');
  const had = get("SELECT * FROM mkt_video WHERE top_id = ? AND status != 'отказ'", t.id);
  if (had) return had;
  const { id } = addVideo({ title: t.title, hook: t.why || '', top_id: t.id, author });
  return get('SELECT * FROM mkt_video WHERE id = ?', id);
}
// Кай попросил пост или сценарий по идее: отметка, чтобы пульт показал «пишется».
export function markAsked(id, kind, network = '') {
  const row = get('SELECT * FROM mkt_video WHERE id = ?', Number(id));
  if (!row) throw new Error('Нет такой идеи');
  if (kind === 'post') run('UPDATE mkt_video SET post_at = ?, post_net = ?, updated_at = ? WHERE id = ?', now(), oneOf(network, NETWORKS, 'Сети'), now(), row.id);
  else run('UPDATE mkt_video SET script_at = ?, updated_at = ? WHERE id = ?', now(), now(), row.id);
  bus.change('mkt');
  return get('SELECT * FROM mkt_video WHERE id = ?', row.id);
}
// Топ конкурентов за неделю: страница «Конкуренты» показывает его целиком, по дням.
export const topRecent = (days = 7) => all('SELECT * FROM mkt_top WHERE at > ? ORDER BY day DESC, views DESC, forwards DESC LIMIT 200', Date.now() - days * 86400000);
// Банк: новые и отобранные «снять»; снятые и отказы держатся 14 дней.
export const videos = () => all(`SELECT * FROM mkt_video WHERE status IN ('новая', 'снять') OR updated_at > ? ORDER BY status = 'снять' DESC, at DESC LIMIT 200`, Date.now() - 14 * 86400000);

// Всё для страницы Контента в пульте.
export function contentBoard() {
  const d = today();
  let top = topOf(d), topDay = d;
  if (!top.length) { const last = get('SELECT MAX(day) d FROM mkt_top'); if (last?.d) { topDay = last.d; top = topOf(last.d); } }
  // Посты на одобрение видны все, сколько бы ни ждали: иначе старые выпадают из трёхдневной таблицы.
  return { topDay, top, topWeek: topRecent(7), posts: postsOf({ days: 14, limit: 300 }), ideaPosts: all('SELECT id, idea_id, network, status FROM mkt_posts WHERE idea_id IS NOT NULL AND at > ?', Date.now() - 30 * 86400000), waiting: postsOf({ status: 'ждёт Кая', days: 60 }), videos: videos(), styles: styles({ kind: 'текст' }).rows };
}

// Full-period expense aggregation, independent of the finance feed's display limit.
// Only an explicit category is attributed; generic personal expenses are excluded.
export function marketingOverview(at = Date.now()) {
  const d = new Date(at), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const to = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime();
  const groups = all("SELECT currency, SUM(amount) amount, COUNT(*) n FROM expenses WHERE at >= ? AND at < ? AND COALESCE(direction, 'out') = 'out' AND category = 'маркетинг' GROUP BY currency", from, to);
  const launches = all("SELECT id, day, network, text, status FROM mkt_posts WHERE day >= ? AND day < ? AND status IN ('черновик', 'ждёт Кая', 'одобрен') ORDER BY day, id", today(at), today(end));
  return { from, to, period: today(from).slice(0, 7), groups, launches, at };
}

// Пульс отдела (Kai 6.12.2026): воронка контента неделя к неделе, что застряло, лучшие посты и лучшее
// время. Видят Кай (пульт) и агенты (mkt_pulse): Глеб начинает с этого утреннее собрание.
const DAY = 86400000;
const outAt = 'COALESCE(published_at, updated_at)'; // посты, вышедшие до 6.12, без времени выхода
function funnelOf(from, to) {
  const one = (sql, ...a) => get(sql, ...a)?.n || 0;
  const pub = get(`SELECT COUNT(*) n, COUNT(views) measured, SUM(views) views, SUM(reactions) reactions, SUM(leads) leads FROM mkt_posts WHERE status = 'вышел' AND ${outAt} >= ? AND ${outAt} < ?`, from, to) || {};
  return {
    ideas: one('SELECT COUNT(*) n FROM mkt_top WHERE at >= ? AND at < ?', from, to),
    drafted: one('SELECT COUNT(*) n FROM mkt_posts WHERE at >= ? AND at < ?', from, to),
    approved: one('SELECT COUNT(*) n FROM mkt_posts WHERE approved_at >= ? AND approved_at < ?', from, to),
    published: pub.n || 0, measured: pub.measured || 0, views: pub.views || 0, reactions: pub.reactions || 0, leads: pub.leads || 0,
    rejected: one("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'отказ' AND updated_at >= ? AND updated_at < ?", from, to),
    videos: one('SELECT COUNT(*) n FROM mkt_video WHERE at >= ? AND at < ?', from, to),
    shot: one("SELECT COUNT(*) n FROM mkt_video WHERE status = 'снято' AND updated_at >= ? AND updated_at < ?", from, to),
  };
}
export function funnel({ days = 7, at = Date.now() } = {}) {
  const span = days * DAY;
  const n = (st) => get('SELECT COUNT(*) n FROM mkt_posts WHERE status = ?', st)?.n || 0;
  return { days, cur: funnelOf(at - span, at + 1), prev: funnelOf(at - 2 * span, at - span), waiting: n('ждёт Кая'), queue: n('одобрен') };
}

// Лучшие вышедшие посты: сначала заявки, потом реакции, потом просмотры. Доля реакций (er, %) для сравнения
// маленьких и больших охватов, но не для порядка: иначе пост на 20 просмотров обгонял бы хит.
export function bestPosts({ days = 30, limit = 5, at = Date.now() } = {}) {
  return all(`SELECT p.id, p.day, p.network, p.text, p.url, p.views, p.reactions, p.leads, s.name style FROM mkt_posts p LEFT JOIN mkt_styles s ON s.id = p.style_id
      WHERE p.status = 'вышел' AND p.views > 0 AND COALESCE(p.published_at, p.updated_at) > ?`, at - days * DAY)
    .map((p) => ({ ...p, er: Math.round(((p.reactions || 0) / p.views) * 1000) / 10 }))
    .sort((a, b) => (b.leads || 0) - (a.leads || 0) || (b.reactions || 0) - (a.reactions || 0) || b.views - a.views)
    .slice(0, limit);
}

// Лучший час выхода по каждой сети: средние просмотры по часу публикации (время владельца). Считается,
// когда в сети есть хотя бы 4 поста с цифрами и в лучшем часе хотя бы 2, иначе это случайность.
export function bestTimes({ days = 90, at = Date.now() } = {}) {
  const rows = all("SELECT network, published_at, views FROM mkt_posts WHERE status = 'вышел' AND published_at > ? AND views IS NOT NULL", at - days * DAY);
  const by = new Map();
  for (const r of rows) {
    const h = new Date(r.published_at).getHours();
    const net = by.get(r.network) || { n: 0, hours: new Map() };
    const x = net.hours.get(h) || { n: 0, sum: 0 };
    x.n++; x.sum += r.views; net.n++;
    net.hours.set(h, x); by.set(r.network, net);
  }
  const out = [];
  for (const [network, net] of by) {
    if (net.n < 4) continue;
    const hours = [...net.hours].filter(([, x]) => x.n >= 2).map(([hour, x]) => ({ hour, posts: x.n, views: Math.round(x.sum / x.n) })).sort((a, b) => b.views - a.views);
    if (hours.length) out.push({ network, posts: net.n, best: hours[0], hours });
  }
  return out.sort((a, b) => b.posts - a.posts);
}

// Сети за 30 дней (Kai 7.12.2026, «что работает»): сколько вышло, средние просмотры, доля реакций, заявки.
// Средние только по постам с цифрами, иначе посты без замеров тянули бы среднее вниз.
export function byNetwork({ days = 30, at = Date.now() } = {}) {
  return all(`SELECT network, COUNT(*) posts, COUNT(views) measured, AVG(views) views, SUM(reactions) reactions, SUM(views) vsum, SUM(leads) leads
      FROM mkt_posts WHERE status = 'вышел' AND ${outAt} > ? GROUP BY network`, at - days * DAY)
    .map((r) => ({ network: r.network, posts: r.posts, measured: r.measured, views: r.views == null ? null : Math.round(r.views),
      er: r.vsum ? Math.round(((r.reactions || 0) / r.vsum) * 1000) / 10 : null, leads: r.leads || 0 }))
    .sort((a, b) => b.leads - a.leads || (b.views || 0) - (a.views || 0));
}

// Что застряло. dept: чей это вопрос (head: решение Кая). Пороги мягкие: тревога только когда конвейер
// уже работал на этой неделе, иначе пустой отдел засыпал бы предупреждениями.
export function alerts(at = Date.now()) {
  const out = [], add = (dept, text) => out.push({ dept, text });
  const cnt = (sql, ...a) => get(sql, ...a)?.n || 0;
  const h = new Date(at).getHours(), d = today(at), week = at - 7 * DAY;
  const sg = (n) => n % 10 === 1 && n % 100 !== 11; // «1 пост ждёт», «21 пост ждёт», но «11 постов ждут»
  const posts = (n) => `${n} ${sg(n) ? 'пост' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'поста' : 'постов'}`;
  if (h >= 9 && cnt('SELECT COUNT(*) n FROM mkt_top WHERE at > ?', week) && !cnt('SELECT COUNT(*) n FROM mkt_top WHERE day = ?', d)) add('content', 'Топа конкурентов за сегодня нет, обычно он готов к 7:00.');
  if (h >= 10 && cnt('SELECT COUNT(*) n FROM mkt_posts WHERE at > ?', week) && !cnt('SELECT COUNT(*) n FROM mkt_posts WHERE day = ?', d)) add('content', 'Сегодня ещё нет постов, обычно они готовы к 8:00.');
  const wait = cnt("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'ждёт Кая' AND updated_at < ?", at - DAY);
  if (wait) add('head', `${posts(wait)} ${sg(wait) ? 'ждёт' : 'ждут'} твоего «да» больше суток.`);
  const queue = cnt("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'одобрен' AND COALESCE(approved_at, updated_at) < ?", at - DAY);
  if (queue) add('content', `${posts(queue)} ${sg(queue) ? 'одобрен, но не вышел' : 'одобрены, но не вышли'} больше суток.`);
  const stale = cnt("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'черновик' AND day < ?", today(at - 2 * DAY));
  if (stale) add('content', `${posts(stale)} ${sg(stale) ? 'лежит черновиком' : 'лежат черновиками'} дольше двух дней: отправить на одобрение или убрать.`);
  const blind = cnt(`SELECT COUNT(*) n FROM mkt_posts WHERE status = 'вышел' AND views IS NULL AND ${outAt} < ? AND ${outAt} > ?`, at - 2 * DAY, at - 14 * DAY);
  if (blind) add('analytics', `Вышли больше двух суток назад и до сих пор без цифр: ${posts(blind)}. Подтянуть просмотры и реакции (Telegram-канал сам, остальные сети у Кая).`);
  for (const r of all("SELECT dept, COUNT(*) n FROM mkt_tasks WHERE status = 'в работе' AND updated_at < ? GROUP BY dept", at - 3 * DAY)) add(r.dept, `«В работе» без движения больше трёх дней: ${r.n}.`);
  const ask = cnt("SELECT COUNT(*) n FROM mkt_tasks WHERE status = 'ждёт Кая' AND updated_at < ?", at - 2 * DAY);
  if (ask) add('head', `Задачи ждут твоего ответа больше двух дней: ${ask}.`);
  const film = cnt("SELECT COUNT(*) n FROM mkt_video WHERE status = 'снять' AND updated_at < ?", at - 7 * DAY);
  if (film) add('content', `Отобраны к съёмке больше недели назад и не сняты: ${film} видео.`);
  if (cnt('SELECT COUNT(*) n FROM mkt_reports WHERE at > ?', week) && !cnt('SELECT COUNT(*) n FROM mkt_reports WHERE at > ?', at - 26 * 3600000)) add('head', 'Отдел молчит больше суток: ни одного отчёта.');
  const f = funnel({ at });
  if (f.prev.published >= 4 && f.cur.published <= f.prev.published / 2) add('analytics', `Постов выходит вдвое меньше: ${f.cur.published} за неделю против ${f.prev.published} неделей раньше.`);
  return out;
}

export const pulse = (at = Date.now()) => ({ funnel: funnel({ at }), best: bestPosts({ at }), times: bestTimes({ at }), networks: byNetwork({ at }), alerts: alerts(at) });

// Для агентов: коротко и с цифрами, чтобы решения опирались на факт, а не на ощущение.
export function pulseText(at = Date.now()) {
  const { funnel: f, best, times, alerts: al } = pulse(at);
  const delta = (k) => { const a = f.cur[k], b = f.prev[k]; return `${a}${b !== a ? ` (неделей раньше ${b})` : ''}`; };
  const rate = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
  const lines = [
    `Воронка за 7 дней: идеи из топа ${delta('ideas')} → черновики ${delta('drafted')} → одобрено ${delta('approved')} → вышло ${delta('published')} → с цифрами ${delta('measured')}.`,
    `Отказы ${delta('rejected')}. Видео: идей ${delta('videos')}, снято ${delta('shot')}. Сейчас ждут Кая ${f.waiting}, одобрены и ждут выхода ${f.queue}.`,
    `Итог вышедших: просмотры ${delta('views')}, реакции ${delta('reactions')}, заявки ${delta('leads')}. Доля черновиков, дошедших до выхода: ${rate(f.cur.published, f.cur.drafted)}.`,
  ];
  lines.push(al.length ? `Застряло:\n${al.map((a) => `- [${DEPTS[a.dept] || a.dept}] ${a.text}`).join('\n')}` : 'Застрявшего нет.');
  if (best.length) lines.push(`Лучшие посты за 30 дней:\n${best.map((p) => `- #${p.id} ${p.network}, стиль «${p.style || '–'}»: просмотры ${p.views}, реакции ${p.reactions || 0} (${p.er}%), заявки ${p.leads || 0}. ${clip(String(p.text).replace(/\s+/g, ' '), 90)}`).join('\n')}`);
  lines.push(times.length ? `Лучшее время выхода: ${times.map((t) => `${t.network} в ${t.best.hour}:00 (в среднем ${t.best.views} просмотров, постов ${t.best.posts})`).join('; ')}.` : 'Лучшее время пока не посчитать: нужно хотя бы 4 вышедших поста с цифрами и временем выхода в одной сети.');
  return lines.join('\n');
}
