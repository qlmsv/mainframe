// Собрание (Kai 7.12.2026): по кнопке в пульте Некит собирает руководителей отделов. Сервер раздаёт каждому
// руководителю повестку и цифры его отдела (параллельно, без кнопок и публикаций), ждёт ответы, потом Некит
// в своей сессии ведёт собрание: сверяет цифры с планом месяца, разбирает застрявшее, решает, что нести Каю,
// и раздаёт задачи (инструмент meeting_finish). Итог одной карточкой уходит Каю в Telegram и висит на Главной.
// Задачи маркетинга ложатся в канбан отдела: их подхватывает ежедневное собрание Глеба в 9:30, второго
// собрания маркетинга нет. Остальным агентам задачи уходят сообщением сразу.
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
export const PLACES = { marketing: 'Маркетинг', crm: 'Продажи', finance: 'Деньги' };
const COLLECT_MS = 20 * 60000; // дольше руководителей не ждём: Некит подводит итог с теми, кто ответил
const CHAIR_MS = 40 * 60000; // итог Некита
const DAY = 86400000;
const HEAD_RE = /руковод|глав|head|lead|директор|шеф/i;

const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const low = (s) => String(s || '').trim().toLowerCase();
const json = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const row = (m) => m && { ...m, agenda: json(m.agenda, []), parts: json(m.parts, []), asks: json(m.asks, []), tasks: json(m.tasks, []) };
export const meetingById = (id) => row(get('SELECT * FROM meetings WHERE id = ?', Number(id)));
const save = (m) => {
  run('UPDATE meetings SET status = ?, parts = ?, run_id = ?, summary = ?, asks = ?, tasks = ?, error = ?, finished_at = ? WHERE id = ?',
    m.status, JSON.stringify(m.parts || []), m.run_id ?? null, m.summary || '', JSON.stringify(m.asks || []), JSON.stringify(m.tasks || []), m.error || '', m.finished_at ?? null, m.id);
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
    out.push(`Деньги за месяц: пришло ${money(f.incomeMonth)}, ушло ${money(f.month)}. За 7 дней ушло ${money(f.week)}.`);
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

export const current = () => row(get("SELECT * FROM meetings WHERE status IN ('собираю', 'итог') ORDER BY id DESC LIMIT 1"));
export const recent = (n = 6) => all('SELECT * FROM meetings ORDER BY id DESC LIMIT ?', n).map(row);

const agendaText = (m) => [...m.agenda, ...(m.extra ? [`Пункт Кая: ${m.extra}`] : [])].map((a, i) => `${i + 1}. ${a}`).join('\n');

function headPrompt(m, h, f) {
  return `[Собрание №${m.id}] ${config.assistantName} собирает руководителей отделов. Ты отвечаешь за отдел «${h.dept}».

Повестка:
${agendaText(m)}

Цифры, которые уже есть у ${config.assistantName}а (по всей компании):
${f}

Подготовь свою часть, коротко, до 15 строк. Посмотри свои данные и задачи своими инструментами${h.place === 'marketing' ? ' (mkt_pulse, mkt_tasks; если утреннее собрание отдела сегодня уже было, опирайся на него и заново отдел не собирай)' : ''}.
1. Цифры отдела за период: что выросло, что упало.
2. Как отдел идёт к цели месяца.
3. Что застряло и почему, одной строкой.
4. Что ждёт решения Кая: вопрос и 2 варианта с твоим выбором.
5. 1–2 задачи до следующего собрания: кто, что, срок.

Это доклад на собрание, а не работа: ничего не публикуй, никому не пиши, задач не ставь и не выполняй, кнопок в конце не ставь.`;
}

function chairPrompt(m, f) {
  const said = m.parts.map((p) => {
    const r = p.run_id ? get('SELECT status, result FROM runs WHERE id = ?', p.run_id) : null;
    const body = r?.status === 'done' ? clip(String(r.result || '').replace(/\[\[[^\]]*\]\]/g, ''), 3000) : `не ответил (${r?.status || 'нет ответа'})`;
    return `### ${p.name}, ${p.dept}\n${body}`;
  }).join('\n\n');
  return `[Собрание №${m.id}] Ты ведёшь собрание руководителей отделов по просьбе Кая.

Повестка:
${agendaText(m)}

Цифры:
${f}

Доклады руководителей:
${said || 'Руководителей отделов в команде нет: веди собрание по цифрам сам.'}

Проведи собрание: сверь цифры с планом месяца, разбери застрявшее и его причину, реши, что действительно нужно от Кая, и раздай задачи до следующего собрания (каждому отделу 1–2, с ответственным и сроком; ответственный: имя агента из докладов или «Кай»). Если чего-то не хватает, проверь своими инструментами. Задачи сам не выполняй.
Итог сохрани одним вызовом meeting_finish с meeting_id ${m.id}: summary (5–8 строк: цифры против плана, главное по отделам, решения), asks (что ждёт Кая: вопрос и варианты), tasks. Задачи из итога сами уйдут агентам, карточка уйдёт Каю. После этого ответь одной строкой «Итог собрания у Кая» и строкой [[тихо]].`;
}

// Кнопка в пульте. extra: свой пункт Кая в повестку.
export function startMeeting({ extra = '' } = {}) {
  const busy = current();
  if (busy) throw new Error('Собрание уже идёт');
  const nk = nekitProject();
  if (!nk) throw new Error(`Нет главной сессии ${config.assistantName}а`);
  const t = now();
  const prev = row(get("SELECT * FROM meetings WHERE status = 'готово' ORDER BY id DESC LIMIT 1"));
  const since = prev ? prev.finished_at || prev.started_at : t - 7 * DAY;
  const id = Number(run("INSERT INTO meetings (status, extra, agenda, parts, since, started_at) VALUES ('собираю', ?, ?, '[]', ?, ?)", clip(extra, 500), JSON.stringify(AGENDA), since, t).lastInsertRowid);
  const m = meetingById(id);
  let f;
  try { f = facts({ since: m.since, at: t }); } catch (e) { f = `Цифры не собрались: ${clip(e.message, 120)}`; }
  m.parts = heads().map((h) => {
    try { return { id: h.id, name: h.name, dept: h.dept, run_id: startRun({ projectId: h.id, prompt: headPrompt(m, h, f), origin: 'ui' }) }; }
    catch (e) { return { id: h.id, name: h.name, dept: h.dept, run_id: null, error: clip(e.message, 120) }; }
  });
  save(m);
  addLog('system', `Собрание №${id}: позвал ${m.parts.map((p) => p.name).join(', ') || 'никого, руководителей нет'}`);
  if (!m.parts.some((p) => p.run_id)) chair(m, f);
  return meetingById(id);
}

function chair(m, f) {
  const nk = nekitProject();
  if (!f) { try { f = facts({ since: m.since }); } catch (e) { f = `Цифры не собрались: ${clip(e.message, 120)}`; } }
  m.status = 'итог';
  try { m.run_id = startRun({ projectId: nk.id, prompt: chairPrompt(m, f), origin: 'ui' }); }
  catch (e) { m.status = 'ошибка'; m.error = clip(e.message, 200); m.finished_at = now(); }
  save(m);
}

// Итог от Некита (MCP meeting_finish). tasks: [{ owner, title, due, mkt_dept }].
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
  Object.assign(m, { status: 'готово', summary: clip(summary, 3000), asks: asks.slice(0, 8).map((a) => clip(a, 400)).filter(Boolean), tasks: out, finished_at: now() });
  save(m);
  await notify(card(m));
  return m;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Одна карточка в Telegram: итог, что ждёт Кая, задачи.
export function card(m) {
  const parts = [`🗓 <b>Собрание №${m.id}</b> · ${esc(dt(m.finished_at || m.started_at))}`, esc(m.summary)];
  if (m.asks.length) parts.push(`<b>Ждёт тебя</b>\n${m.asks.map((a) => `• ${esc(a)}`).join('\n')}`);
  if (m.tasks.length) parts.push(`<b>Задачи</b>\n${m.tasks.map((t) => `• ${esc(t.owner)}: ${esc(t.title)}${t.due ? `, до ${esc(t.due)}` : ''}`).join('\n')}`);
  return parts.join('\n\n');
}
async function notify(html) {
  try { const { sendOwner } = await import('./bot-send.js'); await sendOwner(html); }
  catch (e) { addLog('error', `Собрание: карточка не ушла в Telegram: ${clip(e.message, 160)}`); }
}

// Руководитель ответил: когда ответили все, слово Некиту. Некит закончил без meeting_finish: его ответ и есть итог.
export function onFinished(r) {
  const m = current();
  if (!m) return;
  if (m.status === 'собираю' && m.parts.some((p) => p.run_id === r.id)) {
    if (m.parts.every((p) => !p.run_id || ['done', 'error', 'stopped', 'deferred'].includes(get('SELECT status FROM runs WHERE id = ?', p.run_id)?.status))) chair(m);
    else bus.change('meeting', m.id);
  } else if (m.status === 'итог' && r.id === m.run_id) {
    const text = String(r.result || '').replace(/\[\[[^\]]*\]\]/g, '').trim();
    if (r.status === 'done' && text.length > 40) finishMeeting({ meeting_id: m.id, summary: text }).catch((e) => addLog('error', `Собрание №${m.id}: ${e.message}`));
    else { Object.assign(m, { status: 'ошибка', error: clip(text || r.status, 300), finished_at: now() }); save(m); }
  }
}

// Подстраховка (перезапуск, зависший руководитель): раз в минуту, только своя база, без внешних запросов.
export function sweep(at = Date.now()) {
  const m = current();
  if (!m) return;
  const st = (id) => (id ? get('SELECT status FROM runs WHERE id = ?', id)?.status : null);
  if (m.status === 'собираю') {
    const open = m.parts.filter((p) => ['queued', 'running'].includes(st(p.run_id)));
    if (!open.length || at - m.started_at > COLLECT_MS) chair(m);
  } else if (m.status === 'итог' && !['queued', 'running'].includes(st(m.run_id)) && at - m.started_at > CHAIR_MS) {
    Object.assign(m, { status: 'ошибка', error: 'Некит не подвёл итог', finished_at: now() }); save(m);
  }
}

export function startMeetings() {
  onRunFinished((r) => onFinished(r));
  const t = setInterval(() => { try { sweep(); } catch (e) { addLog('error', `Собрание: ${e.message}`); } }, 60000);
  t.unref?.();
  return () => clearInterval(t);
}

// Для пульта: повестка, кто придёт, идущее собрание и последние итоги.
export function meetingsState() {
  const cur = current();
  const st = (id) => (id ? get('SELECT status FROM runs WHERE id = ?', id)?.status || null : null);
  const live = cur && { ...cur, parts: cur.parts.map((p) => ({ ...p, state: st(p.run_id) || (p.error ? 'error' : null) })), chair: st(cur.run_id) };
  return { agenda: AGENDA, nekit: config.assistantName, heads: heads().map(({ id, name, dept }) => ({ id, name, dept })), current: live || null, recent: recent(6).filter((m) => !cur || m.id !== cur.id) };
}
