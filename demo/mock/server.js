// Demo pult: a pretend mainframe inside the browser. Every /api call lands here; the data lives in
// localStorage, nothing leaves the page. Writes change the stored copy and send a live event, the same
// way the real server tells the pult to refresh.
import { ASSISTANT, OWNER, WAIT, seed } from './seed.js';
import { reply } from './replies.js';

const KEY = 'demo_db_v1';
let db = load();
const listeners = new Set();

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) return s; } catch { /* broken copy: start again */ }
  const d = seed(); save(d); return d;
}
function save(d = db) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode: lives in memory */ } }
export function resetDemo() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } db = seed(); save(); }
export function onLive(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(...types) { save(); for (const type of types) for (const fn of listeners) fn({ type }); }
const id = () => ++db.seq;
const now = () => Date.now();
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

/* ---------------- Derived views ---------------- */
function projectsView() {
  return db.projects.map((p) => ({ ...p, running: Boolean(db.home.running.find((r) => r.project_id === p.id && r.status === 'running')) }));
}
function homeView() {
  return { ...db.home, inboxOpen: db.inboxAll.filter((i) => i.status === 'routed').length, pendingMemory: db.memory.pending.map((n) => ({ name: n.name, title: n.title })) };
}
function stateView() {
  return { ...db.state, running: db.home.running.map((r) => r.id), counts: { inbox: db.inboxAll.filter((i) => i.status === 'routed').length, projects: db.projects.length, tasks: db.tasks.length } };
}
function inboxList(all) {
  const l = [...db.inboxAll].sort((a, b) => b.created_at - a.created_at);
  return all ? l : l.filter((i) => ['routed', 'new', 'error'].includes(i.status));
}
function financeView() {
  const f = db.finance, monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(), day0 = new Date().setHours(0, 0, 0, 0);
  const outs = (since) => f.items.filter((x) => x.direction === 'out' && x.at >= since);
  const tot = (rows) => rows.length ? [{ currency: 'RUB', total: rows.reduce((a, x) => a + x.amount, 0), n: rows.length }] : [];
  const cats = {}; for (const x of outs(monthStart)) { (cats[x.category] ||= { category: x.category, currency: 'RUB', total: 0, n: 0 }); cats[x.category].total += x.amount; cats[x.category].n++; }
  return { ...f, today: tot(outs(day0)), week: tot(outs(now() - 7 * 864e5)), month: tot(outs(monthStart)), incomeMonth: tot(f.items.filter((x) => x.direction === 'in' && x.at >= monthStart)),
    clientsMonth: tot(f.items.filter((x) => x.direction === 'in' && x.at >= monthStart && !/касса/i.test(x.merchant))),
    categories: Object.values(cats).sort((a, b) => b.total - a.total), items: [...f.items].sort((a, b) => b.at - a.at) };
}
function mktView() {
  const m = db.mkt; m.content.waiting = m.content.posts.filter((p) => p.status === WAIT);
  m.pulse.funnel.waiting = m.content.waiting.length;
  return m;
}
function todosView() { return { open: db.todos.open, done: [...db.todos.done].sort((a, b) => (b.done_at || 0) - (a.done_at || 0)) }; }

/* ---------------- Agent chat: a run that answers after a short pause ---------------- */
function startRun(projectId, prompt, origin = 'ui') {
  const p = db.projects.find((x) => x.id === Number(projectId)); if (!p) throw new HttpError(404, 'Нет такого сотрудника');
  const run = { id: id(), project_id: p.id, prompt, origin, status: 'running', result: null, started_at: now(), finished_at: null, events: [] };
  (db.timelines[p.id] ||= []).push(run);
  db.home.running.push({ id: run.id, status: 'running', prompt, origin, started_at: run.started_at, project: p.name, project_id: p.id, progress: { steps: 1, text: origin === 'gpt' ? 'GPT думает' : 'Думает над задачей' } });
  p.last = { id: run.id, status: 'running', prompt, result: null, finished_at: null, started_at: run.started_at };
  emit('run');
  const ms = 1800 + Math.min(2500, prompt.length * 15);
  setTimeout(() => finishRun(run.id, reply(p, prompt, origin, db)), ms);
  return { ok: true, id: run.id };
}
function finishRun(runId, text, status = 'done') {
  for (const list of Object.values(db.timelines)) {
    const r = list.find((x) => x.id === runId); if (!r || r.status !== 'running') continue;
    r.status = status; r.result = text; r.finished_at = now();
    db.home.running = db.home.running.filter((x) => x.id !== runId);
    const p = db.projects.find((x) => x.id === r.project_id);
    if (p) p.last = { id: r.id, status, prompt: r.prompt, result: text, finished_at: r.finished_at, started_at: r.started_at };
    db.home.recent.unshift({ id: r.id, status, prompt: r.prompt, started_at: r.started_at, finished_at: r.finished_at, project: p?.name, project_id: r.project_id, progress: {} });
    db.home.recent = db.home.recent.slice(0, 10);
    db.log.unshift({ id: id(), kind: 'run', message: `${p?.name || 'Сотрудник'} закончил: ${r.prompt.slice(0, 60)}`, run_id: r.id, created_at: now() });
    db.notif.items.unshift({ id: `n${id()}`, kind: 'done', title: `${p?.name || 'Сотрудник'} закончил`, body: text.split('\n')[0].slice(0, 90), url: `/#team?proj=${r.project_id}`, tag: `p${r.project_id}`, at: now() });
    emit('run', 'notif', 'log');
    return;
  }
}
// The running cover from the seed finishes a little after the demo opens: the pult looks alive.
setTimeout(() => finishRun(900, 'Обложка готова: тёплая чашка рафа на деревянной стойке, за окном снег. Приложил к посту про зимние напитки.'), 12000);

/* ---------------- Meeting: participants speak one by one ---------------- */
function startMeeting(place, extra) {
  const base = place ? db.meet.places[place] : db.meet; if (!base) throw new HttpError(404, 'Нет такого отдела');
  const m = { id: id(), place: place || '', status: 'идёт', extra: extra || '', summary: '', asks: [], tasks: [], error: '', started_at: now(), finished_at: null, msgs: [], speaking: null };
  const say = (author, project_id, text) => m.msgs.push({ id: id(), author, project_id, text, at: now() });
  say(ASSISTANT, null, `Собрание №${m.id} началось`);
  if (extra) say(OWNER, null, extra);
  base.current = m; emit('meeting');
  const lines = [
    'Вчера 3 заявки, 2 с рекламы. Цена заявки 410 ₽, в плане до 800 ₽.',
    'На созвоны записаны двое, одна оплата курса бариста.',
    'Расходы на маркетинг в плане, перерасхода нет.',
  ];
  base.people.slice(0, 3).forEach((who, i) => setTimeout(() => {
    if (base.current !== m) return;
    m.speaking = { kind: 'say', name: who.name }; say(who.name, who.id, lines[i % lines.length]); emit('meeting');
  }, 2500 * (i + 1)));
  setTimeout(() => closeMeeting(base, m), 2500 * (Math.min(3, base.people.length) + 2));
  return { ok: true, id: m.id };
}
function closeMeeting(base, m) {
  if (base.current !== m) return;
  m.status = 'готово'; m.finished_at = now(); m.speaking = null;
  m.summary = 'Заявки идут по плану, реклама окупается.\nФокус недели: подарочные наборы и офисы.';
  m.asks = ['Одобрить посты на завтра'];
  m.tasks = [{ owner: base.people[0]?.name || ASSISTANT, title: 'Подготовить посты на завтра', due: '', mkt_id: 0, sent: true }];
  m.msgs.push({ id: id(), author: ASSISTANT, project_id: 1, text: 'Итог собрания отправил в Telegram.', at: now() });
  base.recent.unshift(m); base.current = null; emit('meeting');
}

/* ---------------- Router ---------------- */
const R = [];
const route = (method, path, fn) => R.push([method, new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn]);
const find = (list, key, v) => { const x = list.find((y) => String(y[key]) === String(v)); if (!x) throw new HttpError(404, 'Не нашёл'); return x; };

// Reads
route('GET', '/api/state', () => stateView());
route('GET', '/api/home', () => homeView());
route('GET', '/api/projects', () => projectsView());
route('GET', '/api/team', () => db.team);
route('GET', '/api/crm', () => db.crm);
route('GET', '/api/crm/posts', () => db.crmPosts);
route('GET', '/api/finance', () => financeView());
route('GET', '/api/worklog', () => db.worklog);
route('GET', '/api/tasks', () => db.tasks);
route('GET', '/api/trading', () => db.trading);
route('GET', '/api/memory', () => db.memory);
route('GET', '/api/inbox', ({ q }) => inboxList(q.get('filter') === 'all'));
route('GET', '/api/whatsapp/status', () => db.wa);
route('GET', '/api/zalo/status', () => db.zalo);
route('GET', '/api/webchats/status', () => db.web);
route('GET', '/api/push/feed', () => db.notif);
route('GET', '/api/contacts', () => db.contacts);
route('GET', '/api/chats', () => db.chats);
route('GET', '/api/log', () => db.log);
route('GET', '/api/agenda', () => ({ events: [], reminders: [] }));
route('GET', '/api/mkt', () => mktView());
route('GET', '/api/meetings', () => db.meet);
route('GET', '/api/social', () => db.social);
for (const n of ['instagram', 'threads', 'telegram', 'youtube', 'ads']) route('GET', `/api/social/${n}`, () => db[`sn_${n}`]);
route('GET', '/api/todos', () => todosView());
route('GET', '/api/birthdays', () => ({ on: false, mode: 'approve', time: '10:00', upcoming: [], exclude: [], known: 0, lastCollect: null }));
route('GET', '/api/pipeline', () => db.pipeline);
route('GET', '/api/sessions', () => db.sessions);
route('GET', '/api/outbox/replies', () => []);
route('GET', '/api/outbox/uncertain', () => db.outbox);
route('GET', '/api/push/status', () => ({ key: '', on: false, prefs: { ask: true, done: true, urgent: true, inbox: true, lead: true, post: false },
  kinds: { ask: 'Вопросы сотрудников', done: 'Готовые задачи', urgent: 'Срочные сообщения', inbox: 'Входящие', lead: 'Новые заявки', post: 'Посты' }, devices: 0, list: [] }));
route('GET', '/api/projects/:id/timeline', ({ p }) => db.timelines[p.id] || []);
route('GET', '/api/projects/:id/past', () => ({ total: 0, items: [] }));
route('GET', '/api/inbox/:id', ({ p }) => find(db.inboxAll, 'id', p.id));
route('GET', '/api/inbox/:id/history', ({ p }) => db.history[p.id] || []);
route('GET', '/api/recall', ({ q }) => {
  const s = String(q.get('q') || '').toLowerCase().trim();
  const words = s.split(/\s+/).filter(Boolean);
  const hit = (t) => words.some((w) => t.toLowerCase().includes(w.slice(0, Math.max(3, w.length - 2))));
  const out = [];
  for (const n of db.memory.notes) if (hit(`${n.title} ${n.body}`)) out.push({ ref: `mem:${n.name}`, kind: 'memory', chat: '', who: '', at: n.mtime, title: n.title, snip: n.body.slice(0, 140), score: 1, kindName: 'память', via: 'слова', sem: 0.8 });
  for (const i of db.inboxAll) if (hit(`${i.name} ${i.text}`)) out.push({ ref: `inbox:${i.id}`, kind: i.source === 'mail' ? 'mail' : 'telegram', chat: i.name, who: i.name, at: i.created_at, title: i.name, snip: i.text.slice(0, 140), score: 0.8, kindName: i.source === 'mail' ? 'почта' : 'Telegram', via: 'слова', sem: 0.6 });
  for (const c of db.crm.clients) if (hit(`${c.name} ${c.company} ${c.next_step}`)) out.push({ ref: `crm:${c.id}`, kind: 'session', chat: '', who: '', at: c.updated_at, title: `Сделка: ${c.name}`, snip: `${c.company || ''} ${c.next_step}`.trim(), score: 0.7, kindName: 'сессии', via: 'смысл', sem: 0.5 });
  return out.slice(0, 20);
});
route('GET', '/api/recall/open', ({ q }) => {
  const [kind, key] = String(q.get('ref') || '').split(':');
  if (kind === 'mem') { const n = find(db.memory.notes, 'name', key); return { ref: q.get('ref'), title: n.title, text: n.body, at: n.mtime }; }
  if (kind === 'inbox') { const i = find(db.inboxAll, 'id', key); return { ref: q.get('ref'), title: i.name, text: (db.history[i.id] || []).map((h) => `${h.out ? OWNER : i.name}: ${h.text}`).join('\n'), at: i.created_at }; }
  if (kind === 'crm') { const c = find(db.crm.clients, 'id', key); return { ref: q.get('ref'), title: c.name, text: c.notes.map((n) => n.text).join('\n'), at: c.updated_at }; }
  throw new HttpError(404, 'Не нашёл');
});

// Chat with employees
route('POST', '/api/projects/:id/message', ({ p, b }) => startRun(p.id, String(b.prompt || '').slice(0, 8000)));
route('POST', '/api/projects/:id/gpt', ({ p, b }) => startRun(p.id, String(b.prompt || 'Второе мнение по последнему ответу'), 'gpt'));
route('POST', '/api/runs/:id/stop', ({ p }) => { finishRun(Number(p.id), 'Остановлено по твоей команде.', 'stopped'); return { ok: true }; });
route('POST', '/api/stop-all', () => { for (const r of [...db.home.running]) finishRun(r.id, 'Остановлено по твоей команде.', 'stopped'); db.state.paused = true; emit('kv'); return { ok: true }; });
route('POST', '/api/resume', () => { db.state.paused = false; emit('kv'); return { ok: true }; });

// Employees and projects
route('POST', '/api/projects', ({ b }) => {
  const p = { id: id(), name: String(b.name || 'Новый сотрудник'), cwd: '/home/alex/business', session_id: '', description: String(b.description || ''), keywords: '', is_default: 0, created_at: now(), running: false, last: null };
  db.projects.push(p); db.timelines[p.id] = []; emit('project'); return { ok: true, id: p.id };
});
route('PATCH', '/api/projects/:id', ({ p, b }) => { const x = find(db.projects, 'id', p.id); for (const k of ['name', 'description', 'cwd']) if (b[k] != null) x[k] = String(b[k]); emit('project'); return { ok: true }; });
route('DELETE', '/api/projects/:id', ({ p }) => { db.projects = db.projects.filter((x) => String(x.id) !== String(p.id)); emit('project'); return { ok: true }; });
route('POST', '/api/team/:id', ({ p, b }) => { db.team[p.id] = { ...(db.team[p.id] || {}), ...b }; emit('project'); return { ok: true }; });

// Schedule
route('POST', '/api/tasks/validate', ({ b }) => { const ok = String(b.cron || '').trim().split(/\s+/).length === 5; if (!ok) throw new HttpError(400, 'Расписание не понял: нужно 5 полей, например «0 9 * * *»'); return { ok: true, next: now() + 864e5 }; });
route('POST', '/api/tasks', ({ b }) => { const t = { id: id(), name: String(b.name || 'Задача'), cron: String(b.cron || '0 9 * * *'), prompt: String(b.prompt || ''), project_id: Number(b.project_id) || 1, enabled: 1, last_run_at: null, last_status: null, next_run: now() + 864e5 }; db.tasks.push(t); emit('task'); return { ok: true, id: t.id }; });
route('PATCH', '/api/tasks/:id', ({ p, b }) => { const t = find(db.tasks, 'id', p.id); Object.assign(t, b); if ('enabled' in b) t.next_run = b.enabled ? now() + 864e5 : null; emit('task'); return { ok: true }; });
route('DELETE', '/api/tasks/:id', ({ p }) => { db.tasks = db.tasks.filter((t) => String(t.id) !== String(p.id)); emit('task'); return { ok: true }; });
route('POST', '/api/tasks/:id/run', ({ p }) => { const t = find(db.tasks, 'id', p.id); t.last_run_at = now(); startRun(t.project_id, `⏰ ${t.name}`, 'cron'); emit('task'); return { ok: true }; });

// CRM
route('POST', '/api/crm', ({ b }) => {
  const c = { id: id(), name: String(b.name || 'Новый клиент'), company: String(b.company || ''), contact: String(b.contact || ''), stage: b.stage || 'new', amount: b.amount === '' || b.amount == null ? null : Number(b.amount),
    currency: b.currency || 'RUB', source: String(b.source || ''), next_step: String(b.next_step || ''), next_at: b.next_at ? Number(b.next_at) || Date.parse(b.next_at) : null, created_at: now(), updated_at: now(), post_id: null, post: null, notes: [] };
  db.crm.clients.unshift(c); emit('crm'); return { ok: true, id: c.id };
});
route('POST', '/api/crm/stages', ({ b }) => {
  const s = { id: `s${id()}`, name: String(b.name || 'Этап'), kind: b.kind || 'open', system: false };
  const i = db.crm.stageList.findIndex((x) => x.id === b.after); db.crm.stageList.splice(i < 0 ? db.crm.stageList.length - 2 : i + 1, 0, s);
  db.crm.stages[s.id] = s.name; emit('crm'); return { ok: true, id: s.id };
});
route('PATCH', '/api/crm/stages/:id', ({ p, b }) => { const s = find(db.crm.stageList, 'id', decodeURIComponent(p.id)); Object.assign(s, b); db.crm.stages[s.id] = s.name; emit('crm'); return { ok: true }; });
route('DELETE', '/api/crm/stages/:id', ({ p }) => {
  const sid = decodeURIComponent(p.id); db.crm.stageList = db.crm.stageList.filter((s) => s.id !== sid); delete db.crm.stages[sid];
  for (const c of db.crm.clients) if (c.stage === sid) c.stage = 'new'; emit('crm'); return { ok: true };
});
route('POST', '/api/crm/:id/note', ({ p, b }) => { const c = find(db.crm.clients, 'id', p.id); c.notes.push({ id: id(), client_id: c.id, text: String(b.text || ''), at: now() }); c.updated_at = now(); emit('crm'); return { ok: true }; });
route('POST', '/api/crm/:id', ({ p, b }) => {
  const c = find(db.crm.clients, 'id', p.id);
  for (const k of ['name', 'company', 'contact', 'stage', 'currency', 'source', 'next_step']) if (b[k] != null) c[k] = String(b[k]);
  if ('amount' in b) c.amount = b.amount == null || b.amount === '' ? null : Number(b.amount);
  if ('next_at' in b) c.next_at = b.next_at ? (Number(b.next_at) || Date.parse(b.next_at) || null) : null;
  if (b.note) c.notes.push({ id: id(), client_id: c.id, text: String(b.note), at: now() });
  c.updated_at = now(); emit('crm'); return { ok: true };
});
route('DELETE', '/api/crm/:id', ({ p }) => { db.crm.clients = db.crm.clients.filter((c) => String(c.id) !== String(p.id)); emit('crm'); return { ok: true }; });

// Inbox
route('POST', '/api/inbox/read', ({ b }) => { for (const i of db.inboxAll) if (b.all || (b.ids || []).map(String).includes(String(i.id))) i.read_at ||= now(); save(); return { ok: true }; });
route('POST', '/api/inbox/:id/reply', ({ p, b }) => {
  const i = find(db.inboxAll, 'id', p.id); i.status = 'replied'; i.read_at ||= now(); i.updated_at = now();
  (db.history[i.id] ||= []).push({ id: id(), out: true, date: now(), text: String(b.text || '') }); emit('inbox'); return { ok: true };
});
route('POST', '/api/inbox/:id/ignore', ({ p }) => { const i = find(db.inboxAll, 'id', p.id); i.status = 'ignored'; i.read_at ||= now(); emit('inbox'); return { ok: true }; });
route('POST', '/api/inbox/:id/suggest', ({ p }) => { const i = find(db.inboxAll, 'id', p.id); const text = i.decision?.reply_draft || `Здравствуйте, ${i.name.split(' ')[0]}! Спасибо, что написали. Отвечу подробно сегодня до вечера.`; i.draft = text; save(); return { ok: true, text, draft: text }; });
route('POST', '/api/inbox/:id/reconcile', () => ({ ok: true }));
route('POST', '/api/outbox/:id/reconcile', () => ({ ok: true }));
route('POST', '/api/chats/ignore', ({ b }) => {
  const all = [...db.chats.recent, ...db.chats.ignored], c = all.find((x) => String(x.chat_id) === String(b.chat_id));
  if (c) { c.ignored = Boolean(b.on); db.chats.recent = all.filter((x) => !x.ignored); db.chats.ignored = all.filter((x) => x.ignored); }
  if (b.on) for (const i of db.inboxAll) if (String(i.chat_id) === String(b.chat_id)) i.status = 'ignored';
  emit('inbox'); return { ok: true };
});
for (const n of ['whatsapp', 'zalo']) {
  route('POST', `/api/${n}/link`, () => { const s = db[n === 'whatsapp' ? 'wa' : 'zalo']; s.linked = true; s.state = 'open'; s.me = n === 'whatsapp' ? 'WhatsApp кофейни' : 'Zalo кофейни'; emit(n); return { ok: true }; });
  route('POST', `/api/${n}/unlink`, () => { const s = db[n === 'whatsapp' ? 'wa' : 'zalo']; s.linked = false; s.state = 'close'; s.me = ''; emit(n); return { ok: true }; });
}

// Memory
route('POST', '/api/memory/pending/:id/approve', ({ p }) => {
  const n = find(db.memory.pending, 'name', decodeURIComponent(p.id)); db.memory.pending = db.memory.pending.filter((x) => x !== n);
  db.memory.notes.unshift({ ...n, name: `${n.name}-ok`, unverified: false, mtime: now() }); emit('memory'); return { ok: true };
});
route('DELETE', '/api/memory/pending/:id', ({ p }) => { db.memory.pending = db.memory.pending.filter((x) => x.name !== decodeURIComponent(p.id)); emit('memory'); return { ok: true }; });
route('DELETE', '/api/memory/:name', ({ p }) => { db.memory.notes = db.memory.notes.filter((x) => x.name !== decodeURIComponent(p.name)); emit('memory'); return { ok: true }; });

// My tasks
route('POST', '/api/todos', ({ b }) => { db.todos.open.unshift({ id: id(), title: String(b.title || '').slice(0, 300), created_at: now() }); emit('todo'); return { ok: true }; });
route('PATCH', '/api/todos/:id', ({ p, b }) => {
  const all = [...db.todos.open, ...db.todos.done], t = find(all, 'id', p.id);
  if (b.done) { t.done_at = now(); db.todos.open = db.todos.open.filter((x) => x !== t); db.todos.done.unshift(t); }
  else { delete t.done_at; db.todos.done = db.todos.done.filter((x) => x !== t); db.todos.open.unshift(t); }
  emit('todo'); return { ok: true };
});
route('DELETE', '/api/todos/:id', ({ p }) => { db.todos.open = db.todos.open.filter((x) => String(x.id) !== String(p.id)); db.todos.done = db.todos.done.filter((x) => String(x.id) !== String(p.id)); emit('todo'); return { ok: true }; });

// Meetings
route('POST', '/api/meetings', ({ b }) => startMeeting(String(b.place || ''), String(b.extra || '')));
route('POST', '/api/meetings/:id/say', ({ p, b }) => {
  const base = [db.meet, ...Object.values(db.meet.places)].find((x) => String(x.current?.id) === String(p.id)); if (!base) throw new HttpError(404, 'Собрание уже закончилось');
  base.current.msgs.push({ id: id(), author: OWNER, project_id: null, text: String(b.text || ''), at: now() }); emit('meeting'); return { ok: true };
});
route('POST', '/api/meetings/:id/close', ({ p }) => { const base = [db.meet, ...Object.values(db.meet.places)].find((x) => String(x.current?.id) === String(p.id)); if (base) closeMeeting(base, base.current); return { ok: true }; });

// Marketing
const mpost = (pid) => find(db.mkt.content.posts, 'id', pid);
route('PATCH', '/api/mkt/posts/:id', ({ p, b }) => {
  const x = mpost(p.id);
  for (const k of ['text', 'status', 'url']) if (b[k] != null) x[k] = b[k];
  for (const k of ['views', 'reactions', 'leads']) if (b[k] != null) x[k] = b[k];
  if (b.status === 'одобрен') x.approved_at = now();
  if (b.status === 'вышел') x.published_at = now();
  x.updated_at = now(); emit('mkt'); return { ok: true };
});
route('POST', '/api/mkt/posts/:id/review', ({ p }) => { const x = mpost(p.id); x.review_state = 'busy'; emit('mkt');
  setTimeout(() => { x.review_state = ''; x.review = 'GPT: текст живой, ошибок нет. Можно короче первую фразу.'; x.review_at = now(); emit('mkt'); }, 2500); return { ok: true }; });
route('POST', '/api/mkt/posts/:id/cover', ({ p, b }) => { const x = mpost(p.id); x.image_state = 'busy'; x.image_prompt = String(b.prompt || ''); emit('mkt');
  setTimeout(() => { x.image_state = ''; x.image = `demo-cover-${x.id}`; emit('mkt'); }, 3000); return { ok: true }; });
route('DELETE', '/api/mkt/posts/:id/cover', ({ p }) => { const x = mpost(p.id); x.image = null; emit('mkt'); return { ok: true }; });
route('POST', '/api/mkt/top/:id/idea', ({ p }) => {
  const t = find(db.mkt.content.topWeek, 'id', p.id);
  db.mkt.content.videos.unshift({ id: id(), title: t.title, hook: t.why, points: '', cta: '', top_id: t.id, author: 'Разведчик', status: 'новая', at: now(), updated_at: now(), format: '', script: '', post_net: '', script_at: null, post_at: null });
  emit('mkt'); return { ok: true };
});
route('POST', '/api/mkt/video', ({ b }) => { db.mkt.content.videos.unshift({ id: id(), title: String(b.title || 'Идея'), hook: String(b.hook || ''), points: '', cta: '', top_id: null, author: OWNER, status: 'новая', at: now(), updated_at: now(), format: '', script: '', post_net: '', script_at: null, post_at: null }); emit('mkt'); return { ok: true }; });
route('PATCH', '/api/mkt/video/:id', ({ p, b }) => { const v = find(db.mkt.content.videos, 'id', p.id); Object.assign(v, b, { updated_at: now() }); emit('mkt'); return { ok: true }; });
route('POST', '/api/mkt/video/:id/script', ({ p }) => { const v = find(db.mkt.content.videos, 'id', p.id); v.script_at = now(); emit('mkt');
  setTimeout(() => { v.script = `1. Крючок: ${v.hook || v.title}\n2. Показываем процесс за стойкой.\n3. Итог в одной фразе.\n4. Призыв: заходи в кофейню.`; v.updated_at = now(); emit('mkt'); }, 3000); return { ok: true }; });
route('POST', '/api/mkt/video/:id/post', ({ p, b }) => {
  const v = find(db.mkt.content.videos, 'id', p.id); const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  setTimeout(() => {
    db.mkt.content.posts.unshift({ id: id(), day, network: b.network || 'threads', style_id: 1, topic: v.title, text: `${v.title}. ${v.hook || ''} Заходите попробовать, ${OWNER} и команда «Зерно и пар».`.trim(), top_id: v.top_id, author: 'Автор текстов', status: WAIT, url: '', views: null, reactions: null, leads: null,
      at: now(), updated_at: now(), approved_at: null, published_at: null, image: null, image_prompt: '', image_state: '', image_error: '', review: null, review_state: '', review_at: null, idea_id: v.id, style: 'История из кофейни' });
    emit('mkt');
  }, 2500);
  return { ok: true };
});
route('POST', '/api/mkt/tasks', ({ b }) => { db.mkt.tasks.push({ id: id(), dept: b.dept || 'head', owner: String(b.owner || ''), title: String(b.title || ''), note: '', status: 'сделать', created_by: OWNER, created_at: now(), updated_at: now() }); emit('mkt'); return { ok: true }; });
route('PATCH', '/api/mkt/tasks/:id', ({ p, b }) => { const t = find(db.mkt.tasks, 'id', p.id); Object.assign(t, b, { updated_at: now() }); emit('mkt'); return { ok: true }; });
route('PUT', '/api/mkt/plan', ({ b }) => { db.state.dashboard.marketingPlan = { ...db.state.dashboard.marketingPlan, ...b }; emit('mkt', 'kv'); return { ok: true }; });
route('PATCH', '/api/mkt/campaigns/:id', ({ p, b }) => {
  const c = find(db.pipeline.campaigns, 'id', p.id); c.status = b.status; c.updated_at = now();
  if (b.status === 'одобрена') c.approved_at = now(); if (b.status === 'идёт') c.started_at = now(); if (b.status === 'стоп') c.stopped_at = now();
  emit('pipeline'); return { ok: true };
});
route('PUT', '/api/pipeline', ({ b }) => { db.pipeline.on = Boolean(b.on); emit('pipeline'); return { ok: true }; });
route('POST', '/api/pipeline/:stage/run', ({ p }) => {
  const s = find(db.pipeline.stages, 'key', p.stage); s.busy = [{ id: id(), name: s.agent.name }]; emit('pipeline');
  setTimeout(() => { s.busy = []; s.today += 1; s.last = { at: now(), status: 'готово', reason: 'запуск из пульта', result: 'Готово', run_id: id() };
    db.pipeline.moves.unshift({ id: id(), stage: s.key, agent: s.agent.name, reason: 'запуск из пульта', status: 'готово', result: 'Сделано', run_id: s.last.run_id, at: now() }); emit('pipeline'); }, 4000);
  return { ok: true };
});
route('POST', '/api/content/posts/:id/publish', () => ({ ok: true }));
route('POST', '/api/content/posts/:id/schedule', () => ({ ok: true }));

// System
route('POST', '/api/gpt/login', () => { db.state.gpt = { ...db.state.gpt, connected: true, login: null }; emit('gpt'); return { ok: true }; });
route('POST', '/api/gpt/logout', () => { db.state.gpt = { ...db.state.gpt, connected: false }; emit('gpt'); return { ok: true }; });
route('POST', '/api/adhd', ({ b }) => { db.state.adhd.on = Boolean(b.on); emit('kv'); return { ok: true }; });
route('DELETE', '/api/sessions/:id', ({ p }) => { db.sessions.sessions = db.sessions.sessions.filter((s) => s.id !== decodeURIComponent(p.id)); save(); return { ok: true }; });
route('POST', '/api/push/test', () => { throw new HttpError(400, 'В демо уведомления не приходят'); });
route('POST', '/api/push/subscribe', () => { throw new HttpError(400, 'В демо уведомления не подключаются'); });
route('POST', '/api/push/unsubscribe', () => ({ ok: true }));
route('POST', '/api/push/remove', () => ({ ok: true }));
route('POST', '/api/login-request', () => { throw new HttpError(400, 'В демо вход не нужен'); });

export function handle(method, url, body) {
  const u = new URL(url, location.origin);
  for (const [m, re, fn] of R) {
    if (m !== method) continue;
    const hit = re.exec(u.pathname); if (!hit) continue;
    try { return { status: 200, json: fn({ p: hit.groups || {}, q: u.searchParams, b: body || {} }) ?? { ok: true } }; }
    catch (e) { return { status: e.status || 500, json: { error: e.message || 'Не получилось' } }; }
  }
  return { status: 404, json: { error: 'В демо этого запроса нет' } };
}
