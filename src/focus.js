// Focus for an owner who loses the thread easily (ADHD-friendly):
//   «Что сейчас» (/now): one deed the owner does himself, a first step for two minutes and a rough length,
//     buttons «Сделал», «Другое», «Позже» (hidden for 3 hours);
//   «Ждёт тебя» (/wait): everything that waits for the owner's word in one short list, deals and money first.
// Sources: the owner's todos (table todos, if the install has it), questions the sessions asked with buttons
// (the same list as «Ждёт тебя» on the dashboard home), marketing tasks and posts waiting for the owner,
// open inbox cards, and optional modules (personal/…/index.js: focus: { now, done, wait, isDeal }).
// Nothing here sends anything to anyone: «Да/Нет» only use actions that already exist (approve a post,
// a session's own answer buttons), everything else opens the item.
import { config } from './config.js';
import { all, get, run, kvGet, kvSet, addLog } from './db.js';
import { modules } from './modules.js';
import { stripPhotos, photosOf } from './photos.js';
import * as mkt from './mkt.js';

const HOUR = 3600000;
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const safe = (name, fn, fallback) => { try { return fn(); } catch (e) { addLog('error', `Фокус, ${name}: ${String(e.message).slice(0, 160)}`); return fallback; } };
const focusMods = () => modules.filter((m) => m.focus);

// ---------- «Позже»: hidden for a while, both lists share it ----------
const SNOOZE_KEY = 'focus_snooze';
export function snoozed() {
  const map = kvGet(SNOOZE_KEY, {}) || {};
  const live = Object.fromEntries(Object.entries(map).filter(([, until]) => until > Date.now()));
  if (Object.keys(live).length !== Object.keys(map).length) kvSet(SNOOZE_KEY, live);
  return live;
}
export function snooze(key, hours = 3) {
  kvSet(SNOOZE_KEY, { ...snoozed(), [key]: Date.now() + hours * HOUR });
}

// ---------- questions the sessions asked (the dashboard home «Ждёт тебя» reads the same list) ----------
// Answers that ended with buttons and got no reply in that project afterwards (24 hours).
export function askedRuns() {
  return all(`SELECT r.id, r.result, r.finished_at, p.name project, p.id project_id FROM runs r JOIN projects p ON p.id = r.project_id
    WHERE r.status = 'done' AND r.finished_at > ? AND r.result LIKE '%[[кнопки:%' ORDER BY r.id DESC LIMIT 20`, Date.now() - 86400000)
    .filter((r) => !get("SELECT id FROM runs WHERE project_id = ? AND id > ? AND origin IN ('bot', 'ui') LIMIT 1", r.project_id, r.id))
    .map((r) => {
      const body = stripPhotos(String(r.result || '')).split('\n').filter((l) => l.trim() && !/^\[\[/.test(l.trim()));
      const choices = (/\[\[кнопки:\s*(.+?)\]\]/.exec(r.result || '')?.[1] || '').split('|').map((x) => x.trim()).filter(Boolean).slice(0, 4);
      const full = stripPhotos(String(r.result || '')).split('\n').filter((l) => !/^\s*\[\[/.test(l)).join('\n').trim().slice(0, 6000);
      return { id: r.id, project: r.project, project_id: r.project_id, at: r.finished_at, title: (body[0] || '').replace(/[*_#`=]/g, '').slice(0, 140), question: (body[body.length - 1] || '').replace(/[*_#`=]/g, '').slice(0, 160), choices, text: full, photos: photosOf(r.result).length };
    });
}

// =====================================================================================================
// 1. «Что сейчас»
// =====================================================================================================
const hasTodos = () => !!get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'todos'");
// «Мои задачи» (src/todos.js) keep only title and done_at; older installs also have status, who and due.
const todoCols = () => new Set(all('PRAGMA table_info(todos)').map((c) => c.name));
const todayStr = () => new Date().toLocaleDateString('sv');
const dueMs = (d) => { if (!d) return null; const t = Date.parse(String(d).length <= 10 ? `${d}T23:59:00` : d); return Number.isNaN(t) ? null : t; };

// The owner's deeds, best first: «Сегодня» (or due today and earlier), then the nearest due date.
// An item: { key, title, note, due (ms|null), today, src }.
export function nowList() {
  const items = [];
  if (hasTodos()) {
    const cols = todoCols();
    const where = ['done_at IS NULL'];
    if (cols.has('status')) where.push("status NOT IN ('done', 'waiting')");
    if (cols.has('who')) where.push("who = 'owner'");
    for (const t of all(`SELECT * FROM todos WHERE ${where.join(' AND ')}`)) {
      const due = dueMs(t.due);
      items.push({ key: `t${t.id}`, title: t.title, note: t.notes || '', due, today: t.status === 'today' || (t.due && String(t.due).slice(0, 10) <= todayStr()), src: 'todo', id: t.id });
    }
  }
  for (const m of focusMods()) {
    if (!m.focus.now) continue;
    for (const x of safe(m.name, () => m.focus.now(), []) || []) {
      if (!x?.id || !x.title) continue;
      items.push({ key: `${m.name}-${x.id}`, title: String(x.title), note: String(x.note || ''), due: x.due ?? null, today: !!x.today, src: m.name, id: x.id });
    }
  }
  const off = snoozed();
  return items.filter((x) => !off[x.key])
    .sort((a, b) => (b.today - a.today) || ((a.due ?? Infinity) - (b.due ?? Infinity)) || a.key.localeCompare(b.key));
}

// The deed to show: the first one, or the one after `after` (the «Другое» button), wrapping round.
export function pickNow(after = null) {
  const list = nowList();
  if (!list.length) return { item: null, total: 0 };
  const i = after ? list.findIndex((x) => x.key === after) : -1;
  return { item: list[(i + 1) % list.length], total: list.length };
}

// «Сделал»: a todo is closed; a module's deed goes to its own done().
export function doneNow(key) {
  const t = /^t(\d+)$/.exec(key);
  if (t) {
    const row = hasTodos() && get('SELECT id, title FROM todos WHERE id = ?', Number(t[1]));
    if (!row) throw new Error('Этого дела уже нет');
    run(todoCols().has('status') ? "UPDATE todos SET status = 'done', done_at = ? WHERE id = ?" : 'UPDATE todos SET done_at = ? WHERE id = ?', Date.now(), row.id);
    return row.title;
  }
  const [name, ...rest] = key.split('-');
  const m = focusMods().find((x) => x.name === name);
  if (!m?.focus.done) throw new Error('Это дело отсюда не закрыть');
  return m.focus.done(rest.join('-')) || 'Готово';
}

// The first small step and the rough length. A rule gives them at once; the model (askStep) gives a better
// step a few seconds later, and the card is edited in place.
// Checked against the title only, in this order: the verb of the deed decides.
const RULES = [
  [/итог|отметить|записать/i, 'Открой карточку и запиши итог одной строкой', 5],
  [/^созвон|встреча/i, 'Открой ссылку на встречу и проверь звук', 30],
  [/позвонить|позвони\s|звонит в|набрать|звонок/i, 'Открой контакт и нажми «позвонить»', 10],
  [/написать|напиши|ответ|сообщени|спросить|уточнить|предложить|напомн|списаться|связаться|перенос/i, 'Открой чат и напиши первую фразу', 10],
  [/оплат|сч[её]т|реквизит|перевод|плат[её]ж/i, 'Открой банк или чат и найди нужную сумму', 10],
  [/пост|текст|статью|сценари|видео|снять/i, 'Открой черновик и напиши первое предложение', 30],
  [/проверить|посмотреть|прочитать|разобрать/i, 'Открой это и прочитай первый абзац', 15],
];
export function ruleStep(item) {
  for (const [re, step, mins] of RULES) if (re.test(item.title)) return { step, mins, by: 'rule' };
  return { step: 'Запиши одной строкой, с чего начнёшь, и начни', mins: 25, by: 'rule' };
}
const steps = new Map(); // item key + title → { step, mins } from the model
export const cachedStep = (item) => steps.get(`${item.key}|${item.title}`) || null;
export async function askStep(item, { timeoutMs = 45000 } = {}) {
  const hit = cachedStep(item);
  if (hit) return hit;
  const { structured } = await import('./agent.js');
  const out = await Promise.race([
    structured({
      prompt: `Дело: ${item.title}${item.note ? `\nЗаметки: ${clip(item.note, 600)}` : ''}`,
      system: `Это дело самого человека${config.owner?.name && config.owner.name !== 'владелец' ? ` (его зовут ${config.owner.name})` : ''}, ты говоришь с ним на «ты». С СДВГ ему трудно начать. Дай один первый физический шаг на 2 минуты: глагол в повелительном наклонении на «ты» (открой, напиши, найди), конкретно что открыть, кому написать, что нажать; до 70 символов, по-русски, простыми словами, без длинных тире. И оцени, сколько минут займёт всё дело (5–240).`,
      schema: { type: 'object', properties: { step: { type: 'string' }, minutes: { type: 'number' } }, required: ['step', 'minutes'] },
      tools: [], maxTurns: 2,
    }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('модель не ответила вовремя')), timeoutMs).unref?.()),
  ]);
  const step = clip(String(out?.step || '').replace(/[—–]/g, ','), 90);
  const mins = Math.max(5, Math.min(240, Math.round(Number(out?.minutes) || 0)));
  if (!step || !mins) throw new Error('пустой ответ модели');
  const r = { step, mins, by: 'model' };
  if (steps.size > 300) steps.delete(steps.keys().next().value);
  steps.set(`${item.key}|${item.title}`, r);
  return r;
}

const roundMins = (m) => (m < 60 ? `~${m} мин` : `~${Math.round(m / 30) / 2} ч`.replace('.', ','));
const dueLabel = (item) => {
  if (!item.due) return item.today ? 'сегодня' : '';
  const d = new Date(item.due), today = new Date();
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(today).setHours(0, 0, 0, 0)) / 86400000);
  if (days < 0) return 'просрочено';
  if (days === 0) return 'сегодня';
  if (days === 1) return 'завтра';
  return `до ${d.toLocaleDateString('ru', { day: 'numeric', month: 'short' })}`;
};

// The card: { text, rows } (rows: Telegram inline_keyboard).
export function nowCard(item, step, total = 1) {
  if (!item) {
    return { text: '⚡ <b>Твоих дел сейчас нет.</b>\nМожно выдохнуть или посмотреть, что ждёт твоего решения.', rows: [[{ text: '🟡 Ждёт тебя', callback_data: 'fw:r' }]] };
  }
  const s = step || cachedStep(item) || ruleStep(item);
  const due = dueLabel(item);
  const text = [
    `⚡ <b>${esc(clip(item.title, 120))}</b>`,
    '',
    `👉 ${esc(s.step)}`,
    `⏱ ${roundMins(s.mins)}${due ? ` · ${due}` : ''}${total > 1 ? ` · дел ${total}` : ''}`,
  ].join('\n');
  const rows = [[
    { text: '✅ Сделал', callback_data: `fn:d:${item.key}` },
    { text: '🔀 Другое', callback_data: `fn:o:${item.key}` },
    { text: '⏸ Позже', callback_data: `fn:l:${item.key}` },
  ]];
  return { text, rows };
}

// =====================================================================================================
// 4. «Ждёт тебя»
// =====================================================================================================
// An item: { key, kind, icon, rank, at, line, yes?, no?, open?, inbox? }. rank: lower is more important.
const MONEY_RE = /оплат|деньг|сч[её]т|реквизит|плат[её]ж|бонус|долг|сделк|договор|\$|₽|usd|руб|тенге/i;
const YES_RE = /^(да|ок|окей|давай|согла|одобр|публику|выклад|отправ|подтверж|берём|берем)/i;
const NO_RE = /^(нет|не\s|отмен|отказ|отклон|стоп|пропуст|позже|не надо)/i;
const MAX_LINES = 7;
const NET = { threads: 'Threads', linkedin: 'LinkedIn', telegram: 'Telegram', blog: 'блог', instagram: 'Instagram', youtube: 'YouTube' };

const parseDecision = (raw) => { try { return raw ? JSON.parse(raw) : {}; } catch { return {}; } };

function inboxItems() {
  const rows = all("SELECT * FROM inbox WHERE status IN ('new','routed','error','send_uncertain') ORDER BY id DESC LIMIT 200");
  const out = [];
  const seen = new Map(); // one line per person: the newest card, «+N» for the rest
  for (const r of rows) {
    const who = `${r.source}|${r.chat_id || r.username || r.name}`;
    if (seen.has(who)) { seen.get(who).more++; continue; }
    const d = parseDecision(r.decision);
    const what = d.need || d.summary || r.text;
    const isDeal = !!d.module || focusMods().some((m) => m.focus.isDeal && safe(m.name, () => m.focus.isDeal(r), false));
    const money = MONEY_RE.test(`${d.need || ''} ${d.summary || ''}`);
    const urgent = r.urgency === 'срочно';
    const rank = (isDeal || money) ? (urgent ? 0 : 1) : urgent ? 3 : r.urgency === 'подождёт' ? 6 : 5;
    const it = { key: `i${r.id}`, kind: 'inbox', icon: isDeal || money ? '💰' : '💬', rank, at: r.updated_at || r.created_at || 0, name: r.name || r.username || 'кто-то', what, inbox: r.id, more: 0 };
    seen.set(who, it);
    out.push(it);
  }
  return out.map((x) => ({ ...x, line: `${x.name}: ${x.what}${x.more ? ` (+${x.more})` : ''}` }));
}

function askItems() {
  return askedRuns().map((a) => {
    const yes = a.choices.find((c) => YES_RE.test(c));
    const no = a.choices.find((c) => NO_RE.test(c) && c !== yes);
    const money = MONEY_RE.test(a.text);
    return { key: `a${a.id}`, kind: 'ask', icon: money ? '💰' : '❓', rank: money ? 1 : 2, at: a.at || 0, line: `${a.project}: ${a.question || a.title}`,
      project_id: a.project_id, ...(yes && no ? { yes, no } : {}), open: `${a.question || a.title}` };
  });
}

function mktItems() {
  const tasks = all(`SELECT * FROM mkt_tasks WHERE status = ? ORDER BY updated_at DESC LIMIT 50`, mkt.COLS[2]);
  const posts = mkt.postsOf({ status: mkt.POST_ST[1], days: 60 });
  return [
    ...tasks.map((t) => ({ key: `k${t.id}`, kind: 'mkt', icon: '📋', rank: 2, at: t.updated_at || 0, line: `${mkt.DEPTS[t.dept] || 'Отдел'}: ${t.title}`,
      open: `Вопрос отдела «${mkt.DEPTS[t.dept] || t.dept}» (задача маркетинга #${t.id}): ${t.title}${t.note ? `\n${t.note}` : ''}` })),
    ...posts.map((p) => ({ key: `p${p.id}`, kind: 'post', icon: '📝', rank: 4, at: p.updated_at || p.at || 0, line: `Пост ${NET[p.network] || p.network}: ${p.topic || String(p.text || '').split('\n')[0]}`,
      yes: 'одобрить', no: 'отклонить' })),
  ];
}

function moduleItems() {
  const out = [];
  for (const m of focusMods()) {
    if (!m.focus.wait) continue;
    for (const x of safe(m.name, () => m.focus.wait(), []) || []) {
      if (!x?.id || !x.line) continue;
      out.push({ key: `${m.name}-${x.id}`, kind: 'mod', icon: x.icon || (x.deal ? '💰' : '🔸'), rank: x.deal ? 1 : 3, at: x.at || 0, line: String(x.line), open: String(x.open || x.line) });
    }
  }
  return out;
}

export function waitList() {
  const off = snoozed();
  return [...inboxItems(), ...askItems(), ...safe('маркетинг', mktItems, []), ...moduleItems()]
    .filter((x) => !off[x.key])
    .sort((a, b) => (a.rank - b.rank) || (b.at - a.at));
}

// One message: up to 7 one-line items, the most important first, «ещё N» for the rest.
// One short line: no list marks or markdown, no «Решить:» (everything here is a decision).
const tidy = (s) => String(s).replace(/[*_`#]/g, '').replace(/:\s*[-•]\s+/, ': ').replace(/(^|:\s*)(?:нужно\s+)?решить[,:]?\s*/i, '$1').replace(/:\s*(\S)/, (m, c) => `: ${c.toUpperCase()}`);
export function waitCard(list = waitList()) {
  if (!list.length) return { text: '🟡 <b>Ничего не ждёт тебя.</b> Всё решено.', rows: [] };
  const top = list.slice(0, MAX_LINES);
  const lines = top.map((x, i) => `${i + 1}. ${x.icon} ${esc(clip(tidy(x.line), 64))}`);
  const rest = list.length - top.length;
  const text = [`🟡 <b>Ждёт тебя: ${list.length}</b>`, '', ...lines, ...(rest > 0 ? ['', `<i>ещё ${rest}</i>`] : [])].join('\n');
  const rows = top.map((x, i) => (x.yes && x.no
    ? [{ text: `${i + 1} Да`, callback_data: `fw:y:${x.key}` }, { text: `${i + 1} Нет`, callback_data: `fw:n:${x.key}` }, { text: `${i + 1} Позже`, callback_data: `fw:l:${x.key}` }]
    : [{ text: `${i + 1} Открыть`, callback_data: `fw:o:${x.key}` }, { text: `${i + 1} Позже`, callback_data: `fw:l:${x.key}` }]));
  rows.push([{ text: '↻ Обновить', callback_data: 'fw:r' }]);
  return { text, rows };
}

// «Открыть» on a question a session asked: the bot shows that answer again, with its own buttons.
export const askRun = (key) => get("SELECT r.*, p.name project FROM runs r JOIN projects p ON p.id = r.project_id WHERE r.id = ?", Number(String(key).slice(1))) || null;
export const findWait = (key) => waitList().find((x) => x.key === key) || null;

// «Да»/«Нет» on an item that has them. Returns { toast, answer? }: answer = { projectId, text } when the
// session's own answer button should be pressed (the bot starts that run).
export function decideWait(key, yes) {
  const x = findWait(key);
  if (!x) return { toast: 'Этого уже нет в списке' };
  if (!x.yes || !x.no) return { toast: 'Тут нет «да» или «нет», открой пункт' };
  if (x.kind === 'post') {
    mkt.updatePost(Number(key.slice(1)), { status: yes ? mkt.POST_ST[2] : mkt.POST_ST[4] });
    return { toast: yes ? 'Пост одобрен' : 'Пост отклонён' };
  }
  if (x.kind === 'ask') return { toast: `Ответ: ${yes ? x.yes : x.no}`.slice(0, 180), answer: { projectId: x.project_id, text: yes ? x.yes : x.no, runId: Number(key.slice(1)) } };
  return { toast: 'Не получилось' };
}
