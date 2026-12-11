// Поздравления контактов с днём рождения (Kai 11.12.2026).
// Раз в сутки утром мейнфрейм собирает дни рождения из профилей Telegram (поле birthday: у части людей скрыто),
// находит именинников и в назначенное время либо присылает владельцу тексты на одобрение, либо отправляет сам.
// Движок общий. Личное (стиль текста, кого не поздравлять) приходит из модуля: поле `birthdays`
// в personal/<модуль>/index.js, см. src/modules.js. Выключено по умолчанию.
import { all, get, run, now, kvGet, kvSet, addLog } from './db.js';
import { bus } from './bus.js';
import { config } from './config.js';
import { modules } from './modules.js';

export const DEFAULTS = { on: false, mode: 'approve', time: '10:00', exclude: [] };
export const BATCH = 12; // профилей подряд, потом длинная пауза
export const DAILY_LIMIT = 150; // профилей за один сбор: остальные доберутся завтра
const KNOWN_TTL = 30 * 864e5; // дата известна: перечитываем раз в месяц
const HIDDEN_TTL = 7 * 864e5; // дата скрыта: смотрим раз в неделю, вдруг открыли
const SERVICE_NAME = /^(telegram|spambot|botfather)$/i;
const SERVICE_USER = /support|noreply|no_reply|notification|service|bot$/i;
const GREETED = /с\s+(?:днём|днем|днюхой|др\b)|с\s+днём\s+рождения|happy\s+birthday|поздравля\w+\s+с\s+(?:днём|днем)/i;

const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms).unref?.());
const data = (x) => (typeof x?.result === 'string' ? JSON.parse(x.result) : x);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Что даёт модуль владельца: стиль, исключения. Всё необязательно. */
export const moduleConfig = () => modules.map((m) => m.birthdays).filter(Boolean);

// ---------- настройки ----------
export function settings() {
  const s = { ...DEFAULTS, ...(kvGet('birthdays', {}) || {}) };
  s.mode = s.mode === 'auto' ? 'auto' : 'approve';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.time))) s.time = DEFAULTS.time;
  s.exclude = Array.isArray(s.exclude) ? [...s.exclude] : []; // копия: DEFAULTS.exclude менять нельзя
  return s;
}

const minutes = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

export function saveSettings(patch = {}) {
  const s = settings();
  if (patch.on !== undefined) s.on = patch.on === true;
  if (patch.mode !== undefined) {
    if (!['approve', 'auto'].includes(patch.mode)) throw new Error('Режим: на одобрение или сам');
    s.mode = patch.mode;
  }
  if (patch.time !== undefined) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(patch.time))) throw new Error('Время вида 10:00');
    s.time = String(patch.time);
  }
  const wasOn = settings().on;
  kvSet('birthdays', s);
  // Включили после времени отправки: сегодняшних не трогаем, начнём с завтрашнего дня.
  if (s.on && !wasOn) {
    const d = new Date();
    if (d.getHours() * 60 + d.getMinutes() >= minutes(s.time)) kvSet('birthdays_run', { ...runState(), sendDay: dayKey(d) });
  }
  bus.change('birthday');
  return s;
}

const runState = () => kvGet('birthdays_run', {}) || {};
const setRun = (patch) => kvSet('birthdays_run', { ...runState(), ...patch });

// ---------- исключения ----------
const sameUser = (e, p) => (e.id && Number(e.id) === p.user_id)
  || (e.username && p.username && e.username.replace(/^@/, '').toLowerCase() === p.username.toLowerCase());

/** Почему человека не поздравляем: текст для пульта или null. */
export function excludedWhy(p, s = settings()) {
  if (s.exclude.some((e) => sameUser(e, p))) return 'вы исключили';
  return p.auto_excl || null;
}

export function addExclusion(query) {
  const q = String(query || '').trim().replace(/^@/, '').toLowerCase();
  if (!q) throw new Error('Напишите имя или @ник');
  const hit = all('SELECT * FROM birthday_people').filter((p) => p.username?.toLowerCase() === q || p.name.toLowerCase() === q)
    .concat(all('SELECT * FROM birthday_people').filter((p) => p.name.toLowerCase().includes(q)));
  const p = hit[0];
  if (!p) throw new Error('Не нашёл такого контакта среди собранных');
  const s = settings();
  if (!s.exclude.some((e) => sameUser(e, p))) s.exclude.push({ id: p.user_id, name: p.name, username: p.username || '' });
  kvSet('birthdays', s);
  bus.change('birthday');
  return { name: p.name };
}

export function removeExclusion(id) {
  const s = settings();
  s.exclude = s.exclude.filter((e) => Number(e.id) !== Number(id));
  kvSet('birthdays', s);
  bus.change('birthday');
  return s;
}

// ---------- сбор дат ----------
export function parseBirthday(v) {
  const m = /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const month = Number(m[2]), day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year: m[1] && m[1] !== '0000' ? Number(m[1]) : null, month, day };
}

const throttled = (e) => /flood|wait of \d+|too many requests|slowmode/i.test(String(e?.message || e));

/** Из чьих групп исключаем: { match, label } от модулей. Возвращает Map id → причина. */
async function groupExclusions(tg) {
  const rules = moduleConfig().flatMap((b) => b.excludeChats || []).map((r) => (typeof r === 'string' ? { match: r, label: r } : r));
  const out = new Map();
  if (!rules.length) return out;
  const chats = data(await tg('list_chats', { limit: 300 }))?.results || [];
  for (const r of rules) {
    const re = new RegExp(r.match, 'i');
    for (const c of chats.filter((x) => x.title && re.test(x.title))) {
      try {
        const members = data(await tg('get_participants', { chat_id: c.chat_id, limit: 500 }));
        for (const u of members?.results || members?.participants || []) if (u.id) out.set(Number(u.id), r.label || c.title);
      } catch (e) { addLog('error', `Дни рождения: участники «${clip(c.title, 40)}»: ${clip(e.message, 120)}`); }
    }
  }
  return out;
}

/** Люди, которых нельзя трогать по правилам модуля: [{ username, name, reason }]. */
function moduleExclusions() {
  return moduleConfig().flatMap((b) => { try { return b.exclude?.() || []; } catch { return []; } });
}

/**
 * Собрать дни рождения. Только взаимные контакты и те, с кем есть личная переписка.
 * Пачками с паузами (лимиты Telegram). Возвращает счётчики.
 * deps: { tg, sleep, pauseMs, batchPauseMs, limit, only } для тестов и живой проверки.
 */
export async function collectBirthdays(deps = {}) {
  const tg = deps.tg || (await import('./telegram-mcp.js')).tgCall;
  const sleep = deps.sleep || sleepReal;
  const pauseMs = deps.pauseMs ?? 1500, batchPauseMs = deps.batchPauseMs ?? 20000;
  const limit = deps.limit ?? DAILY_LIMIT;
  const res = { checked: 0, found: 0, hidden: 0, stopped: false, total: 0 };

  const me = await tg('get_me', {}).catch(() => null);
  const contacts = data(await tg('list_contacts', {}))?.results || [];
  const chats = data(await tg('list_chats', { chat_type: 'user', limit: 300 }))?.results || [];
  const cand = new Map();
  for (const c of contacts) cand.set(Number(c.id), { id: Number(c.id), name: c.name || '', username: c.username || '', dialog: 0 });
  for (const c of chats.filter((x) => x.type === 'User')) {
    const id = Number(c.chat_id), prev = cand.get(id);
    cand.set(id, { id, name: prev?.name || c.name || '', username: prev?.username || c.username || '', dialog: 1 });
  }
  if (me?.id) cand.delete(Number(me.id));
  cand.delete(777000);
  res.total = cand.size;

  const groups = await groupExclusions(tg).catch((e) => { addLog('error', `Дни рождения: группы: ${clip(e.message, 120)}`); return new Map(); });
  const byRule = moduleExclusions();

  // Сначала те, кого ещё не смотрели, потом самые давние.
  const known = new Map(all('SELECT user_id, checked_at, month FROM birthday_people').map((r) => [r.user_id, r]));
  const due = [...cand.values()].filter((c) => {
    const k = known.get(c.id);
    if (!k) return true;
    return now() - k.checked_at > (k.month ? KNOWN_TTL : HIDDEN_TTL);
  }).sort((a, b) => (known.get(a.id)?.checked_at || 0) - (known.get(b.id)?.checked_at || 0));
  const queue = deps.only ? due.filter((c) => deps.only.includes(c.id) || deps.only.includes(c.username)) : due;

  for (const c of queue.slice(0, limit)) {
    if (res.checked && res.checked % BATCH === 0) await sleep(batchPauseMs); else if (res.checked) await sleep(pauseMs);
    let u;
    try { u = data(await tg('get_full_user', { username: c.id })); } catch (e) {
      if (throttled(e)) { res.stopped = true; addLog('telegram', 'Дни рождения: Telegram просит подождать, продолжу завтра'); break; }
      res.checked++;
      continue;
    }
    res.checked++;
    const b = parseBirthday(u?.birthday);
    const name = c.name || [u?.first_name, u?.last_name].filter((x) => x && x !== '[empty]').join(' ');
    const username = u?.username || c.username || '';
    const mutual = u?.relationship?.mutual_contact ? 1 : 0;
    if (b) res.found++; else res.hidden++;
    upsertPerson({ id: c.id, name, username, b, bot: u?.bot === true, mutual, dialog: c.dialog });
  }
  // Правила исключений применяем ко всем известным, не только к свежим.
  for (const p of all('SELECT * FROM birthday_people')) {
    let why = p.bot ? 'бот' : null;
    if (!why && (SERVICE_NAME.test(p.name) || (p.username && SERVICE_USER.test(p.username)))) why = 'сервисный адрес';
    if (!why && groups.has(p.user_id)) why = groups.get(p.user_id);
    if (!why) {
      const r = byRule.find((x) => sameUser({ id: x.id, username: x.username }, p) || (x.name && x.name.toLowerCase() === p.name.toLowerCase()));
      if (r) why = r.reason || 'вы исключили';
    }
    if ((p.auto_excl || null) !== why) run('UPDATE birthday_people SET auto_excl = ? WHERE user_id = ?', why, p.user_id);
  }
  setRun({ lastCollect: now(), lastCollectNote: res.stopped ? 'остановлен лимитом Telegram' : '' });
  bus.change('birthday');
  return res;
}

function upsertPerson({ id, name, username, b, bot, mutual, dialog }) {
  run(`INSERT INTO birthday_people (user_id, name, username, month, day, year, bot, mutual, dialog, checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET name = excluded.name, username = excluded.username, month = excluded.month, day = excluded.day,
         year = excluded.year, bot = excluded.bot, mutual = excluded.mutual, dialog = excluded.dialog, checked_at = excluded.checked_at`,
  id, name, username, b?.month ?? null, b?.day ?? null, b?.year ?? null, bot ? 1 : 0, mutual, dialog, now());
}

// ---------- кто и когда ----------
/** День рождения в этом (или будущем) году; 29 февраля в невисокосный год празднуем 28-го. */
function occurrence(p, from) {
  const y = from.getFullYear();
  const at = (yr) => {
    const leap = new Date(yr, 1, 29).getMonth() === 1;
    return new Date(yr, p.month - 1, p.month === 2 && p.day === 29 && !leap ? 28 : p.day);
  };
  const base = new Date(y, from.getMonth(), from.getDate());
  const d = at(y);
  return d >= base ? d : at(y + 1);
}

const eligible = (p, s) => p.month && !p.bot && (p.mutual || p.dialog) && !excludedWhy(p, s);
const greeting = (userId, year) => get('SELECT * FROM birthday_greetings WHERE user_id = ? AND year = ?', userId, year);

/** Ближайшие дни рождения для пульта: { name, username, date, days, status }. */
export function upcoming(days = 14, from = new Date()) {
  const s = settings();
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const rows = [];
  for (const p of all('SELECT * FROM birthday_people WHERE month IS NOT NULL')) {
    if (!eligible(p, s)) continue;
    const d = occurrence(p, base);
    const diff = Math.round((d - base) / 864e5);
    if (diff >= days) continue;
    const g = greeting(p.user_id, d.getFullYear());
    const status = g && (g.status === 'sent' || g.status === 'manual') ? 'done' : g?.status === 'skipped' ? 'skipped' : 'wait';
    rows.push({ id: p.user_id, name: p.name, username: p.username, date: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`, days: diff, status, awaiting: g?.status === 'pending' });
  }
  return rows.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

/** Состояние для пульта: настройки, ближайшие, исключения (свои и автоматические). */
export function birthdaysState() {
  const s = settings();
  const people = all('SELECT user_id, name, username, auto_excl FROM birthday_people');
  const auto = people.filter((p) => p.auto_excl && !s.exclude.some((e) => sameUser(e, p)))
    .map((p) => ({ id: p.user_id, name: p.name, username: p.username, why: p.auto_excl, own: false }));
  const own = s.exclude.map((e) => ({ id: e.id, name: e.name, username: e.username || '', why: 'вы исключили', own: true }));
  const r = runState();
  return {
    on: s.on, mode: s.mode, time: s.time,
    upcoming: upcoming(14),
    exclude: [...own, ...auto],
    known: all('SELECT COUNT(*) n FROM birthday_people WHERE month IS NOT NULL')[0].n,
    lastCollect: r.lastCollect || null,
  };
}

// ---------- текст ----------
const HEARTS = /[❤❣\u{1F495}-\u{1F49F}\u{1F90D}-\u{1F90E}\u{1F9E1}\u{1F48B}\u{1FAF6}]️?/gu;

/** Общая чистка: без длинных тире и сердечек, заглавные в начале и после точки. Личная чистка модуля идёт следом. */
export function polish(text) {
  let t = String(text || '').replace(HEARTS, '').replace(/\s*[—–]\s*/g, ', ').replace(/[ \t]+/g, ' ').trim();
  t = t.replace(/(^|[.!?…]\s+|\n)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
  for (const b of moduleConfig()) if (b.polish) t = b.polish(t);
  return t.replace(/ +([,.!?])/g, '$1').trim();
}

const BASE_STYLE = `Пиши коротко и тепло, два предложения, по-русски, без шаблонных штампов («счастья, здоровья, успехов»), без сердечек и длинных тире. Не повторяй одну и ту же схему для разных людей. Если из переписки видно, что вы на «ты», пиши на «ты», если на «вы» или тон деловой, пиши на «вы». Заглавная буква в начале и после точки.`;

function historyBlock(msgs) {
  return msgs.slice(-20).map((m) => `${m.out ? 'Я' : 'Он'}: ${clip(String(m.text || m.message || (m.media ? `[${m.media}]` : '')).replace(/\s+/g, ' '), 200)}`).filter((l) => l.length > 6).join('\n');
}

async function fetchHistory(tg, p) {
  try { return data(await tg('get_history', { chat_id: p.user_id, limit: 20 }))?.results || []; } catch { return []; }
}

/** Свои сообщения за последние сутки с поздравлением: человека уже поздравили вручную. */
export function alreadyGreeted(msgs, at = Date.now()) {
  return msgs.some((m) => m.out && GREETED.test(String(m.text || '')) && at - new Date(m.date).getTime() < 36 * 36e5);
}

/** Текст поздравления от имени владельца. structured подменяется в тестах. */
export async function composeText(p, history, { structured, remark } = {}) {
  const ask = structured || (await import('./agent.js')).structured;
  const style = [BASE_STYLE, ...moduleConfig().map((b) => b.style).filter(Boolean)].join('\n');
  const owner = config.owner?.name && config.owner.name !== 'владелец' ? config.owner.name : 'владелец';
  const out = await ask({
    system: `Ты пишешь от имени человека по имени ${owner} поздравление с днём рождения его знакомому. Пиши так, как писал бы он сам, от первого лица. Верни только текст сообщения.\n${style}`,
    prompt: `Кого поздравляем: ${p.name}${p.username ? ` (@${p.username})` : ''}.${p.year ? ` Год рождения ${p.year}.` : ''}\n\nПоследняя переписка (Я: это ${owner}):\n${history || '(переписки нет, пиши по имени)'}${remark ? `\n\nУказание владельца к тексту: ${remark}` : ''}`,
    schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    tools: [], maxTurns: 2,
  });
  const text = polish(out?.text);
  if (!text) throw new Error('пустой текст');
  return text;
}

// ---------- день именинников ----------
const upsertGreeting = (userId, year, status, text = '', note = '') => run(
  `INSERT INTO birthday_greetings (user_id, year, status, text, note, created_at) VALUES (?, ?, ?, ?, ?, ?)
   ON CONFLICT(user_id, year) DO UPDATE SET status = excluded.status, text = CASE WHEN excluded.text != '' THEN excluded.text ELSE text END, note = excluded.note`,
  userId, year, status, text, note, now());

/** Именинники на сегодня, кому ещё не отвечали в этом году. */
export function todaysPeople(from = new Date()) {
  const s = settings();
  return all('SELECT * FROM birthday_people WHERE month = ? AND day IS NOT NULL', from.getMonth() + 1)
    .filter((p) => eligible(p, s) && occurrence(p, from).getDate() === from.getDate() && occurrence(p, from).getMonth() === from.getMonth())
    .filter((p) => !greeting(p.user_id, from.getFullYear()));
}

const tgSendDefault = async (id, text) => (await import('./telegram-mcp.js')).tgSend(id, text);

/**
 * Утренний разбор: найти именинников, написать тексты, потом либо карточка владельцу, либо отправка.
 * deps: { tg, structured, send, sendOwner, sleep, from }.
 */
export async function runToday(deps = {}) {
  const tg = deps.tg || (await import('./telegram-mcp.js')).tgCall;
  const from = deps.from || new Date();
  const year = from.getFullYear(), key = dayKey(from);
  const s = settings();
  const items = [];
  for (const p of todaysPeople(from)) {
    const hist = await fetchHistory(tg, p);
    if (alreadyGreeted(hist, from.getTime())) { upsertGreeting(p.user_id, year, 'manual', '', 'поздравили вручную'); continue; }
    try {
      const text = await composeText(p, historyBlock(hist), deps);
      upsertGreeting(p.user_id, year, 'pending', text);
      items.push({ p, text });
    } catch (e) {
      addLog('error', `Дни рождения: текст для ${p.name}: ${clip(e.message, 140)}`);
      items.push({ p, text: '', error: true });
    }
  }
  setRun({ sendDay: key, lastRun: now() });
  bus.change('birthday');
  if (!items.length) return { people: 0 };
  const sendOwner = deps.sendOwner || (async (t, x) => (await import('./bot.js')).sendOwner(t, x));
  if (s.mode === 'auto') {
    const done = await sendGreetings(key, items, deps);
    await sendOwner(summaryText(done));
    return { people: items.length, sent: done.filter((d) => d.ok).length };
  }
  const msg = await sendOwner(cardText(items), { reply_markup: cardButtons(key), disable_notification: false });
  setRun({ card: { key, messageId: msg?.message_id || null, ids: items.filter((i) => i.text).map((i) => i.p.user_id), year } });
  return { people: items.length, card: true };
}

const cardButtons = (key) => ({ inline_keyboard: [[
  { text: 'Отправить все', callback_data: `bd:ok:${key}` },
  { text: 'Поправить', callback_data: `bd:ed:${key}` },
  { text: 'Пропустить', callback_data: `bd:no:${key}` },
]] });

function cardText(items) {
  const lines = items.map(({ p, text, error }) => `<b>${esc(p.name)}</b>${p.username ? ` @${esc(p.username)}` : ''}\n${error ? '<i>Текст не получился, напишите сами.</i>' : `<blockquote>${esc(text)}</blockquote>`}`);
  return `🎂 <b>Сегодня день рождения${items.length > 1 ? `: ${items.length}` : ''}</b>\n\n${clip(lines.join('\n\n'), 3600)}`;
}

function summaryText(done) {
  const ok = done.filter((d) => d.ok), bad = done.filter((d) => !d.ok);
  return `🎂 <b>${ok.length ? 'Поздравил' : 'Не отправил'}</b>${ok.length ? `: ${ok.map((d) => esc(d.name)).join(', ')}` : ''}${bad.length ? `\nНе вышло: ${bad.map((d) => `${esc(d.name)} (${esc(d.why)})`).join(', ')}` : ''}`;
}

/** Отправка поздравлений из items [{ p, text }] от аккаунта владельца. Каждый получает не больше одного. */
async function sendGreetings(key, items, deps = {}) {
  const send = deps.send || tgSendDefault;
  const sleep = deps.sleep || sleepReal;
  const year = Number(String(key).slice(0, 4));
  const done = [];
  for (const { p, text } of items) {
    if (!text) { done.push({ name: p.name, ok: false, why: 'нет текста' }); continue; }
    // Занимаем место до отправки: повторное нажатие или перезапуск не отправят второй раз.
    const taken = run("UPDATE birthday_greetings SET status = 'sending' WHERE user_id = ? AND year = ? AND status = 'pending'", p.user_id, year);
    if (!taken.changes) continue;
    try {
      await send(p.user_id, text);
      run("UPDATE birthday_greetings SET status = 'sent', sent_at = ? WHERE user_id = ? AND year = ?", now(), p.user_id, year);
      done.push({ name: p.name, ok: true });
    } catch (e) {
      run("UPDATE birthday_greetings SET status = 'failed', note = ? WHERE user_id = ? AND year = ?", clip(e.message, 160), p.user_id, year);
      done.push({ name: p.name, ok: false, why: 'не отправилось' });
    }
    if (items.length > 1) await sleep(deps.gapMs ?? 20000 + Math.floor(Math.random() * 40000));
  }
  bus.change('birthday');
  return done;
}

const pendingItems = (key) => {
  const year = Number(String(key).slice(0, 4));
  return all("SELECT g.text, p.* FROM birthday_greetings g JOIN birthday_people p ON p.user_id = g.user_id WHERE g.year = ? AND g.status = 'pending'", year)
    .map((r) => ({ p: r, text: r.text }));
};

/** Кнопки карточки в боте (bd:ok|ed|no:<день>). Возвращает короткий ответ для всплывашки. */
export async function handleButton(action, key, ctx, deps = {}) {
  const items = pendingItems(key);
  const card = runState().card;
  const done = (text) => ctx.editMessageText?.(text, { parse_mode: 'HTML' }).catch(() => {});
  if (!items.length) { await ctx.editMessageReplyMarkup?.().catch(() => {}); return 'Это уже обработано'; }
  if (action === 'no') {
    for (const { p } of items) run("UPDATE birthday_greetings SET status = 'skipped' WHERE user_id = ? AND year = ?", p.user_id, Number(key.slice(0, 4)));
    bus.change('birthday');
    await done(`🎂 Пропущено: ${items.map((i) => esc(i.p.name)).join(', ')}`);
    return 'Пропустил';
  }
  if (action === 'ed') {
    const m = await ctx.reply('Что поправить? Ответьте на это сообщение: например, «Алине короче» или «без эмодзи».', { reply_markup: { force_reply: true, selective: true } });
    setRun({ card: { ...card, key, editPrompt: m.message_id } });
    return null;
  }
  if (action === 'ok') {
    await ctx.editMessageReplyMarkup?.().catch(() => {});
    const result = await sendGreetings(key, items, deps);
    await done(summaryText(result));
    return 'Отправлено';
  }
  return null;
}

/** Ответ владельца на «Что поправить?»: переписать тексты и показать карточку заново. true, если сообщение наше. */
export async function handleEditReply(ctx, deps = {}) {
  const card = runState().card;
  const replyTo = ctx.message?.reply_to_message?.message_id;
  if (!card?.editPrompt || replyTo !== card.editPrompt) return false;
  const remark = String(ctx.message.text || '').trim();
  const items = pendingItems(card.key);
  const tg = deps.tg || (await import('./telegram-mcp.js')).tgCall;
  const out = [];
  for (const it of items) {
    const hist = await fetchHistory(tg, it.p);
    const mention = remark.toLowerCase().includes(String(it.p.name).split(' ')[0].toLowerCase());
    const general = !items.some((x) => remark.toLowerCase().includes(String(x.p.name).split(' ')[0].toLowerCase()));
    let text = it.text;
    if (mention || general) {
      try { text = await composeText(it.p, historyBlock(hist), { ...deps, remark }); } catch { /* оставляем прежний */ }
    }
    run("UPDATE birthday_greetings SET text = ? WHERE user_id = ? AND year = ?", text, it.p.user_id, Number(card.key.slice(0, 4)));
    out.push({ p: it.p, text });
  }
  setRun({ card: { ...card, editPrompt: null } });
  const sendOwner = deps.sendOwner || (async (t, x) => (await import('./bot.js')).sendOwner(t, x));
  await sendOwner(cardText(out), { reply_markup: cardButtons(card.key) });
  return true;
}

// ---------- расписание ----------
let busy = false;
/** Раз в минуту: утром сбор дат, в назначенное время разбор именинников. Один раз в сутки каждое. */
export async function tick(deps = {}) {
  const s = settings();
  if (!s.on || busy) return;
  const d = deps.from || new Date();
  const key = dayKey(d), mins = d.getHours() * 60 + d.getMinutes();
  const sendAt = minutes(s.time), collectAt = Math.max(0, sendAt - 60);
  const r = runState();
  busy = true;
  try {
    if (r.collectDay !== key && mins >= collectAt) {
      setRun({ collectDay: key });
      try { await collectBirthdays(deps); } catch (e) { addLog('error', `Дни рождения: сбор не получился: ${clip(e.message, 160)}`); }
    }
    if (runState().sendDay !== key && mins >= sendAt) await runToday(deps);
  } catch (e) {
    addLog('error', `Дни рождения: ${clip(e.message, 160)}`);
    setRun({ sendDay: key });
  } finally { busy = false; }
}

export function startBirthdays() {
  const timer = setInterval(() => { tick().catch(() => {}); }, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
