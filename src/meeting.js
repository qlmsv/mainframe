// Собрание (Kai 7.12.2026): по кнопке в пульте. Kai: «пусть это будет общий чат, а не отчёт от каждого».
// Собрание идёт одним чатом по очереди: ведущий открывает (цифры против плана и первый вопрос), участники
// отвечают репликами и реагируют друг на друга, ведущий сводит и задаёт вопросы, второй круг, ведущий
// закрывает и сохраняет итог (meeting_finish). Кай пишет в этот же чат когда хочет: к кому обратился по имени,
// тот отвечает следующим, иначе ведущий. «Подвести итог» сразу передаёт слово ведущему на закрытие.
// Общее собрание ведёт Некит с руководителями отделов, собрание отдела ведёт его руководитель со своими.
// Итог одной карточкой уходит Каю в Telegram; задачи маркетинга ложатся в канбан отдела (их подхватывает
// собрание Глеба в 9:30), остальным агентам уходят сообщением. Каждая реплика: прогон в сессии агента (origin ui).
import { ROOT, config } from './config.js';
import { all, get, run, now, kvGet, addLog } from './db.js';
import { bus } from './bus.js';
import { dashboardMetadata } from './dashboard-config.js';
import { startRun, onRunFinished } from './agent.js';
import * as mkt from './mkt.js';
import { financeSummary } from './finance.js';

export const AGENDA = [
  'Цифры с прошлого собрания: деньги, заявки, воронка',
  'Общий план: цели месяца и где мы против них',
  'Что застряло и почему: по строке от отдела',
  'Что ждёт решения Кая: посты, сделки, расходы',
  'План до следующего собрания: каждому отделу 1–2 задачи с ответственным и сроком',
];
// Собрание отдела (Kai 7.12.2026, «такое же собрание в других отделах»): руководитель отдела собирает своих.
export const DEPT_AGENDA = [
  'Цифры отдела с прошлого собрания',
  'План месяца: где отдел против цели',
  'Что застряло и почему: по строке от каждого',
  'Что ждёт решения Кая',
  'План до следующего собрания: каждому 1–2 задачи со сроком',
];
export const PLACES = { marketing: 'Маркетинг', crm: 'Продажи', finance: 'Деньги' };
const TURN_MS = 10 * 60000; // реплика дольше: слово переходит дальше
const MAX_TURNS = 24; // столько реплик агентов, потом ведущий закрывает
const DAY = 86400000;
const HEAD_RE = /руковод|глав|head|lead|директор|шеф/i;

const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const low = (s) => String(s || '').trim().toLowerCase();
const json = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const row = (m) => m && { ...m, place: m.place || '', agenda: json(m.agenda, []), parts: json(m.parts, []), asks: json(m.asks, []), tasks: json(m.tasks, []), queue: json(m.queue, []), turn: json(m.turn, null) };
export const meetingById = (id) => row(get('SELECT * FROM meetings WHERE id = ?', Number(id)));
const save = (m) => {
  run('UPDATE meetings SET status = ?, parts = ?, run_id = ?, summary = ?, asks = ?, tasks = ?, error = ?, finished_at = ?, queue = ?, turn = ? WHERE id = ?',
    m.status, JSON.stringify(m.parts || []), m.run_id ?? null, m.summary || '', JSON.stringify(m.asks || []), JSON.stringify(m.tasks || []), m.error || '', m.finished_at ?? null,
    JSON.stringify(m.queue || []), m.turn ? JSON.stringify(m.turn) : null, m.id);
  bus.change('meeting', m.id);
};

// Некит: главная сессия, как в пульте (data.js nekit()).
export const nekitProject = () => get("SELECT * FROM projects WHERE name = 'Главная сессия'") || get('SELECT * FROM projects WHERE is_default = 1 ORDER BY id LIMIT 1');

// Кто есть кто: те же источники, что у пульта (personal/dashboard.json team и marketingStaff, team_meta из пульта).
export function staff(dash = dashboardMetadata(ROOT, config)) {
  const meta = kvGet('team_meta', {}), nk = nekitProject();
  const same = (a, b) => low(a) && low(a) === low(b);
  const hidden = (p) => (dash.hidden || []).some((h) => same(h, p.name));
  const preset = (p) => (dash.projects || []).some((x) => same(x?.name, p.name));
  const out = [];
  for (const p of all('SELECT id, name FROM projects ORDER BY id')) {
    const m = meta[p.id] || {};
    if (p.id === nk?.id || hidden(p) || m.archived || (m.kind || (preset(p) ? 'project' : 'agent')) === 'project') continue;
    let def = null, order = 99;
    for (const [place, list] of Object.entries(dash.team || {})) {
      const i = (Array.isArray(list) ? list : []).findIndex((e) => same(e?.name, p.name));
      if (i >= 0) { def = { place, ...list[i] }; order = i; break; }
    }
    const nick = m.nick || def?.nick || p.name;
    const place = (m.place && m.place !== 'other' && m.place) || (def?.place && def.place !== 'other' && def.place)
      || ((dash.marketingStaff || []).some((s) => same(s?.name, p.name) || same(s?.name, nick)) ? 'marketing' : 'other');
    out.push({ id: p.id, name: nick, project: p.name, place, role: [m.role || def?.role, m.job || def?.job].filter(Boolean).join(': '), order });
  }
  return out;
}

// По руководителю на отдел: роль со словом «руководитель» (глава, head, lead), иначе первый по порядку в TEAM.
export function heads(list = staff()) {
  const out = [];
  for (const place of Object.keys(PLACES)) {
    const ps = list.filter((p) => p.place === place).sort((a, b) => a.order - b.order || a.id - b.id);
    const h = ps.find((p) => HEAD_RE.test(`${p.role} ${p.name}`)) || ps[0];
    if (h) out.push({ ...h, dept: PLACES[place] });
  }
  return out;
}

// Агент по имени из итога Некита: ник, имя проекта, без регистра.
const agentByName = (name, list) => list.find((p) => low(p.name) === low(name) || low(p.project) === low(name))
  || list.find((p) => low(name).length >= 3 && (low(p.name).startsWith(low(name)) || low(name).startsWith(low(p.name))));

const money = (rows) => rows.map((r) => `${Math.round(r.total).toLocaleString('ru')} ${r.currency}`).join(', ') || '0';
const dt = (t) => new Date(t).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// Факты для повестки: всё, что пульт уже знает, чтобы собрание опиралось на цифры, а не на ощущения.
export function facts({ since, at = Date.now(), dash = dashboardMetadata(ROOT, config) } = {}) {
  const out = [];
  out.push(`Период: с ${dt(since)} по ${dt(at)}.`);
  try {
    const f = financeSummary();
    out.push(`Деньги за месяц: пришло ${money(f.incomeMonth)} (из них оплаты клиентов: ${money(f.clientsMonth)}), ушло ${money(f.month)}. За 7 дней ушло ${money(f.week)}.`);
  } catch (e) { out.push(`Деньги: не посчитались (${clip(e.message, 80)}).`); }
  const plan = kvGet('mkt_plan', null) || dash.marketingPlan || {};
  const t = plan.targets || {};
  const goals = [t.revenue != null && `выручка ${t.revenue}`, t.qualified != null && `квалифицированные заявки ${t.qualified}`, t.spend != null && `бюджет рекламы ${t.spend}`].filter(Boolean);
  const spent = mkt.marketingOverview(at).groups;
  out.push(goals.length ? `План месяца ${plan.period || ''} (${plan.currency || ''}): ${goals.join(', ')}. Реклама за месяц: ${money(spent.map((g) => ({ total: g.amount, currency: g.currency })))}.` : 'План месяца не задан: его ставят в пульте, Маркетинг → Обзор.');
  out.push(`Маркетинг:\n${mkt.pulseText(at)}`);
  const came = get("SELECT COUNT(*) n FROM inbox WHERE created_at > ? AND source != 'mail'", since)?.n || 0;
  out.push(`Входящих сообщений за период: ${came}, ждут разбора сейчас: ${get("SELECT COUNT(*) n FROM inbox WHERE status IN ('new','routed','error')")?.n || 0}.`);
  const waitTasks = all("SELECT id, dept, owner, title FROM mkt_tasks WHERE status = 'ждёт Кая' ORDER BY updated_at LIMIT 8");
  const asked = all("SELECT r.id, r.project_id, p.name, r.result FROM runs r JOIN projects p ON p.id = r.project_id WHERE r.status = 'done' AND r.finished_at > ? AND r.result LIKE '%[[кнопки:%' ORDER BY r.id DESC LIMIT 20", at - DAY)
    .filter((r) => !get("SELECT id FROM runs WHERE project_id = ? AND id > ? AND origin IN ('bot', 'ui') LIMIT 1", r.project_id, r.id));
  const wl = [
    ...waitTasks.map((x) => `- задача маркетинга #${x.id}${x.owner ? ` (${x.owner})` : ''}: ${clip(x.title, 120)}`),
    ...asked.slice(0, 6).map((r) => `- вопрос от ${r.name}: ${clip(String(r.result).split('\n').filter((l) => l.trim() && !/^\[\[/.test(l.trim())).pop(), 140)}`),
  ];
  out.push(wl.length ? `Ждёт решения Кая:\n${wl.join('\n')}` : 'Ждёт решения Кая: ничего не висит.');
  const done = all('SELECT project, title, status FROM work_log WHERE COALESCE(updated_at, at) > ? ORDER BY COALESCE(updated_at, at) DESC LIMIT 15', since);
  if (done.length) out.push(`Сделано за период:\n${done.map((w) => `- ${w.project ? `${w.project}: ` : ''}${clip(w.title, 120)} (${w.status})`).join('\n')}`);
  const morning = get("SELECT author, text, at FROM mkt_reports WHERE dept = 'head' AND kind = 'утро' AND at > ? ORDER BY at DESC LIMIT 1", at - 20 * 3600000);
  if (morning) out.push(`Утреннее собрание маркетинга (${morning.author || 'руководитель'}, ${dt(morning.at)}):\n${clip(morning.text, 1500)}`);
  const prev = row(get("SELECT * FROM meetings WHERE status = 'готово' ORDER BY id DESC LIMIT 1"));
  if (prev?.tasks?.length) {
    const st = (x) => (x.mkt_id ? get('SELECT status FROM mkt_tasks WHERE id = ?', x.mkt_id)?.status || 'удалена' : x.sent ? 'отправлена агенту' : 'за Каем');
    out.push(`Задачи с прошлого собрания №${prev.id}:\n${prev.tasks.map((x) => `- ${x.owner}: ${clip(x.title, 120)}${x.due ? `, срок ${x.due}` : ''} [${st(x)}]`).join('\n')}`);
  }
  return out.join('\n\n');
}

const LIVE = "('идёт')";
export const current = (place = '') => row(get(`SELECT * FROM meetings WHERE status IN ${LIVE} AND COALESCE(place, '') = ? ORDER BY id DESC LIMIT 1`, place));
const live = () => all(`SELECT * FROM meetings WHERE status IN ${LIVE} ORDER BY id`).map(row);
export const recent = (n = 6, place = '') => all("SELECT * FROM meetings WHERE COALESCE(place, '') = ? ORDER BY id DESC LIMIT ?", place, n).map(row);
export const messages = (id) => all('SELECT id, author, project_id, text, at FROM meeting_msgs WHERE meeting_id = ? ORDER BY id', Number(id));
const checkPlace = (place) => { if (place && !PLACES[place]) throw new Error(`Нет такого отдела: ${place}`); return place || ''; };
// Кто ведёт и кто участвует. Общее: ведёт Некит, участвуют руководители отделов. Отдел: ведёт его
// руководитель (нет руководителя: Некит), участвуют остальные сотрудники отдела.
export function lineup(place = '', list = staff()) {
  const nk = nekitProject(), me = nk && { id: nk.id, name: config.assistantName };
  if (!place) return { chair: me, people: heads(list) };
  const head = heads(list).find((h) => h.place === place);
  const people = list.filter((p) => p.place === place && p.id !== head?.id).sort((a, b) => a.order - b.order || a.id - b.id)
    .map((p) => ({ ...p, dept: p.role || PLACES[place] }));
  return { chair: head ? { id: head.id, name: head.name } : me, people };
}
export const titleOf = (m) => (m.place ? `Собрание отдела «${PLACES[m.place] || m.place}» №${m.id}` : `Собрание №${m.id}`);

const agendaText = (m) => [...m.agenda, ...(m.extra ? [`Пункт Кая: ${m.extra}`] : [])].map((a, i) => `${i + 1}. ${a}`).join('\n');
const chairOf = (m) => ({ id: m.chair_id, name: m.chair_name || config.assistantName });
function addMsg(m, author, project_id, text) {
  run('INSERT INTO meeting_msgs (meeting_id, author, project_id, text, at) VALUES (?, ?, ?, ?, ?)', m.id, clip(author, 60), project_id ?? null, clip(text, 4000), now());
  bus.change('meeting', m.id);
}
// Чат для промпта: свежий конец, если он длинный.
function transcript(m) {
  const lines = messages(m.id).map((x) => `${x.author}: ${x.text}`);
  let out = '', i = lines.length;
  while (i > 0 && out.length + lines[i - 1].length < 9000) out = `${lines[--i]}\n\n${out}`;
  return (i ? '…(начало чата опущено)\n\n' : '') + out.trim();
}

const SAY = {
  open: (m, next) => `Ты ведёшь собрание. Открой его одной репликой: 2–3 главные цифры против плана месяца, что сегодня решаем, и первый вопрос${next ? `, обратись по имени к ${next}` : ''}.`,
  talk: (m, me) => `Твоя очередь${me.dept ? ` (${me.dept})` : ''}. Одна реплика как в живом чате, 2–6 строк: про свою часть по повестке, с цифрами; отреагируй на сказанное до тебя (согласись, поспорь, предложи, задай вопрос), можно обращаться по имени. Не пиши отчёт и не повторяй других.`,
  mid: () => 'Ты ведёшь собрание. Одной репликой сведи сказанное: главное расхождение с планом, что застряло, и задай 1–2 уточняющих вопроса конкретным людям по имени.',
  reply: () => 'К тебе обратились (смотри последние сообщения, Кай главный). Ответь одной репликой, 1–5 строк, по делу.',
  close: (m) => `Ты ведёшь собрание, пора закрывать. Сначала вызови meeting_finish с meeting_id ${m.id}: summary (5–8 строк: цифры против плана, главное, решения), asks (что ждёт решения Кая: вопрос и варианты), tasks (${m.place ? 'каждому участнику и себе 1–2' : 'каждому отделу 1–2'} задачи: owner = имя из чата или «Кай», title, due). Задачи сами уйдут агентам, карточка Каю. Потом ответь в чат одной репликой-итогом: решения и кто что делает к какому сроку.`,
};
function turnPrompt(m, who) {
  const c = chairOf(m), first = !get('SELECT id FROM meeting_msgs WHERE meeting_id = ? AND project_id = ? LIMIT 1', m.id, who.id);
  const people = m.parts.map((p) => `${p.name} (${p.dept})`).join(', ') || 'других участников нет';
  const next = who.kind === 'open' ? m.queue.find((q) => q.kind === 'talk')?.name : '';
  return `[${titleOf(m)}] Общий чат собрания. Ведёт ${c.name}. Участники: ${people}. Кай, владелец, читает чат и может написать.

Повестка:
${agendaText(m)}
${first || ['open', 'close'].includes(who.kind) ? `\nЦифры:\n${m.facts}\n` : ''}
Чат:
${transcript(m) || '(пока пусто)'}

${SAY[who.kind](m, who.kind === 'open' ? next : who)}
Это реплика в чате собрания, а не работа: ничего не публикуй, никому не пиши, задач не выполняй, кнопок и строк [[...]] не ставь. Свои инструменты можно открывать, только чтобы проверить цифры.`;
}

// Следующая реплика. Очередь пуста или реплик много: ведущий закрывает.
function next(m) {
  if (m.status !== 'идёт') return;
  const said = get('SELECT COUNT(*) n FROM meeting_msgs WHERE meeting_id = ? AND project_id IS NOT NULL', m.id).n;
  if (!m.queue.length || (said >= MAX_TURNS && m.queue[0].kind !== 'close')) m.queue = [{ ...chairOf(m), kind: 'close' }];
  const who = m.queue.shift();
  try {
    m.run_id = startRun({ projectId: who.id, prompt: turnPrompt(m, who), origin: 'ui' });
    m.turn = { ...who, at: now() };
  } catch (e) {
    addMsg(m, 'Мейнфрейм', null, `${who.name} не может ответить: ${clip(e.message, 120)}`);
    m.turn = null; m.run_id = null;
    if (who.kind === 'close') { Object.assign(m, { status: 'ошибка', error: clip(e.message, 200), finished_at: now() }); save(m); return; }
    save(m); return next(m);
  }
  save(m);
}

// Кнопка в пульте. place: '' общее собрание, иначе отдел (crm, finance, marketing). extra: свой пункт Кая.
export function startMeeting({ extra = '', place = '' } = {}) {
  place = checkPlace(place);
  if (current(place)) throw new Error('Собрание уже идёт');
  const { chair: ch, people } = lineup(place);
  if (!ch) throw new Error(`Нет главной сессии ${config.assistantName}а`);
  const t = now();
  const prev = row(get("SELECT * FROM meetings WHERE status = 'готово' AND COALESCE(place, '') = ? ORDER BY id DESC LIMIT 1", place));
  const since = prev ? prev.finished_at || prev.started_at : t - 7 * DAY;
  let f;
  try { f = facts({ since, at: t }); } catch (e) { f = `Цифры не собрались: ${clip(e.message, 120)}`; }
  const parts = people.map(({ id, name, dept }) => ({ id, name, dept }));
  const c = { id: ch.id, name: ch.name };
  // Круг: ведущий открывает, все по очереди, ведущий сводит, второй круг, ведущий закрывает.
  const queue = parts.length ? [{ ...c, kind: 'open' }, ...parts.map((p) => ({ ...p, kind: 'talk' })), { ...c, kind: 'mid' }, ...parts.map((p) => ({ ...p, kind: 'talk' })), { ...c, kind: 'close' }] : [{ ...c, kind: 'close' }];
  const id = Number(run("INSERT INTO meetings (status, place, chair_id, chair_name, extra, agenda, parts, queue, facts, since, started_at) VALUES ('идёт', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    place, c.id, c.name, clip(extra, 500), JSON.stringify(place ? DEPT_AGENDA : AGENDA), JSON.stringify(parts), JSON.stringify(queue), f, since, t).lastInsertRowid);
  const m = meetingById(id);
  addLog('system', `${titleOf(m)}: ведёт ${c.name}, участники ${parts.map((p) => p.name).join(', ') || 'нет'}`);
  next(m);
  return meetingById(id);
}

// Кай пишет в чат собрания. К кому обратился по имени, тот отвечает следующим, иначе ведущий.
export function say(id, text) {
  const m = meetingById(id);
  if (!m || m.status !== 'идёт') throw new Error('Собрание уже закончилось');
  const t = clip(text, 2000);
  if (!t) throw new Error('Пустое сообщение');
  addMsg(m, 'Кай', null, t);
  const all_ = [chairOf(m), ...m.parts], lt = low(t);
  const to = all_.find((p) => p.name && new RegExp(`(^|[^а-яёa-z])${low(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(lt)) || chairOf(m);
  if (m.queue[0]?.kind !== 'close' && !(m.queue[0]?.id === to.id && m.queue[0]?.kind === 'reply')) m.queue.unshift({ ...to, kind: 'reply' });
  if (!m.queue.some((q) => q.kind === 'close')) m.queue.push({ ...chairOf(m), kind: 'close' });
  save(m);
  if (!m.turn) next(m);
  return meetingById(id);
}

// «Подвести итог»: ведущий закрывает следующей репликой.
export function wrapUp(id) {
  const m = meetingById(id);
  if (!m || m.status !== 'идёт') throw new Error('Собрание уже закончилось');
  if (m.turn?.kind === 'close') return m;
  m.queue = [{ ...chairOf(m), kind: 'close' }];
  save(m);
  if (!m.turn) next(m);
  return meetingById(id);
}

// Итог от ведущего (MCP meeting_finish). tasks: [{ owner, title, due, mkt_dept }].
export async function finishMeeting({ meeting_id, summary, asks = [], tasks = [] }) {
  const m = meetingById(meeting_id);
  if (!m) throw new Error('Нет такого собрания');
  if (m.status === 'готово') throw new Error('Итог этого собрания уже сохранён');
  if (!String(summary || '').trim()) throw new Error('Нужен summary');
  const list = staff();
  const byAgent = new Map();
  const out = tasks.slice(0, 20).map((x) => {
    const t = { owner: clip(x.owner, 60) || 'Кай', title: clip(x.title, 200), due: clip(x.due, 40) };
    if (!t.title) return null;
    const a = /^ка[йя]$/i.test(t.owner) ? null : agentByName(t.owner, list);
    if (a) t.owner = a.name;
    if (a?.place === 'marketing') {
      const dept = mkt.DEPTS[x.mkt_dept] ? x.mkt_dept : 'head';
      t.mkt_id = mkt.addTask({ dept, title: t.title, owner: a.name, note: `С собрания №${m.id}${t.due ? `, срок ${t.due}` : ''}`, by: config.assistantName }).id;
    } else if (a) {
      t.sent = true;
      byAgent.set(a.id, [...(byAgent.get(a.id) || []), t]);
    }
    return t;
  }).filter(Boolean);
  for (const [projectId, ts] of byAgent) {
    try {
      startRun({ projectId, origin: 'ui', prompt: `[Собрание №${m.id}] Твои задачи до следующего собрания:\n${ts.map((t) => `- ${t.title}${t.due ? ` (срок ${t.due})` : ''}`).join('\n')}\n\nВозьми в работу. Если нужно решение Кая, спроси его коротко с вариантами.` });
    } catch (e) { addLog('error', `Собрание №${m.id}: задачи агенту ${projectId} не ушли: ${e.message}`); ts.forEach((t) => { t.sent = false; }); }
  }
  Object.assign(m, { status: 'готово', queue: [], summary: clip(summary, 3000), asks: asks.slice(0, 8).map((a) => clip(a, 400)).filter(Boolean), tasks: out, finished_at: now() });
  save(m);
  await notify(card(m));
  return m;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Одна карточка в Telegram: итог, что ждёт Кая, задачи.
export function card(m) {
  const parts = [`🗓 <b>${esc(titleOf(m))}</b> · ${esc(dt(m.finished_at || m.started_at))}`, esc(m.summary)];
  if (m.asks.length) parts.push(`<b>Ждёт тебя</b>\n${m.asks.map((a) => `• ${esc(a)}`).join('\n')}`);
  if (m.tasks.length) parts.push(`<b>Задачи</b>\n${m.tasks.map((t) => `• ${esc(t.owner)}: ${esc(t.title)}${t.due ? `, до ${esc(t.due)}` : ''}`).join('\n')}`);
  return parts.join('\n\n');
}
async function notify(html) {
  try { const { sendOwner } = await import('./bot-send.js'); await sendOwner(html); }
  catch (e) { addLog('error', `Собрание: карточка не ушла в Telegram: ${clip(e.message, 160)}`); }
}

// Реплика готова: в чат, и слово следующему. Закрытие без meeting_finish: реплика ведущего и есть итог.
export function onFinished(r) {
  const m = row(get(`SELECT * FROM meetings WHERE run_id = ? AND (status IN ${LIVE} OR status = 'готово') ORDER BY id DESC LIMIT 1`, r.id));
  if (!m || !m.turn) return;
  const who = m.turn, text = String(r.result || '').replace(/\[\[[^\]]*\]\]/g, '').trim();
  if (r.status === 'done' && text) addMsg(m, who.name, who.id, text);
  else addMsg(m, 'Мейнфрейм', null, `${who.name} не ответил${r.status && r.status !== 'done' ? ` (${r.status})` : ''}.`);
  m.turn = null;
  if (m.status !== 'идёт') { save(m); return; }
  if (who.kind === 'close') {
    save(m);
    if (r.status === 'done' && text.length > 40) finishMeeting({ meeting_id: m.id, summary: text }).catch((e) => addLog('error', `${titleOf(m)}: ${e.message}`));
    else { Object.assign(m, { status: 'ошибка', error: clip(text || r.status || 'нет итога', 300), finished_at: now() }); save(m); }
    return;
  }
  next(m);
}

// Подстраховка (перезапуск, зависшая реплика): раз в минуту, только своя база, без внешних запросов.
export function sweep(at = Date.now()) {
  for (const m of live()) {
    const st = m.run_id ? get('SELECT status, result FROM runs WHERE id = ?', m.run_id) : null;
    if (!m.turn) next(m);
    else if (!st || !['queued', 'running'].includes(st.status)) onFinished({ id: m.run_id, status: st?.status || 'error', result: st?.result || '' });
    else if (at - (m.turn.at || m.started_at) > TURN_MS) {
      addMsg(m, 'Мейнфрейм', null, `${m.turn.name} долго думает, слово дальше.`);
      const was = m.turn; m.turn = null; m.run_id = null;
      if (was.kind === 'close') { Object.assign(m, { status: 'ошибка', error: 'Итог не подведён', finished_at: now() }); save(m); } else next(m);
    }
  }
}

export function startMeetings() {
  onRunFinished((r) => { try { onFinished(r); } catch (e) { addLog('error', `Собрание: ${e.message}`); } });
  const t = setInterval(() => { try { sweep(); } catch (e) { addLog('error', `Собрание: ${e.message}`); } }, 60000);
  t.unref?.();
  return () => clearInterval(t);
}

// Для пульта: общее собрание и собрания отделов: повестка, кто ведёт и участвует, идущее с чатом, прошлые.
export function meetingsState() {
  const list = staff();
  const brief = (m) => ({ id: m.id, place: m.place, status: m.status, extra: m.extra, summary: m.summary, asks: m.asks, tasks: m.tasks, error: m.error,
    started_at: m.started_at, finished_at: m.finished_at, msgs: messages(m.id) });
  const scope = (place) => {
    const { chair: ch, people } = lineup(place, list), cur = current(place);
    return { place, title: place ? PLACES[place] : '', chair: ch?.name || config.assistantName, people: people.map(({ id, name, dept }) => ({ id, name, dept })),
      agenda: place ? DEPT_AGENDA : AGENDA,
      current: cur ? { ...brief(cur), chair: cur.chair_name, speaking: cur.turn ? { name: cur.turn.name, kind: cur.turn.kind } : null } : null,
      recent: recent(6, place).filter((m) => !cur || m.id !== cur.id).map(brief) };
  };
  return { nekit: config.assistantName, ...scope(''), places: Object.fromEntries(Object.keys(PLACES).map((p) => [p, scope(p)])) };
}
