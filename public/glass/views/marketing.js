// Pult: Отдел маркетинга. Одна система с остальным пультом: панели с шапкой, плитки, строки-элементы,
// чипы статусов. Таблицы только там, где колонки сравнивают числа; всё остальное строками, которые
// на телефоне переносятся, а не уезжают за край (аудит 6.12.2026).
import { headers } from '../api.js';
import { D, dashboard, empName, listOf, optionalAvailable, ownerName, placeOfAgent, projById, sameName, stages } from '../data.js';
import { dShort, esc, hm, money, plural, toTs, txt, txtLines } from '../format.js';
import { I } from '../icons.js';
import { btn, need, ph, subnav, tile } from '../parts.js';
import { render } from '../render.js';
import { S } from '../state.js';
import { rvSrc } from './crm.js';
import { todayPanel } from './deals.js';
import { DAY_ST, dayRows } from './marketing-day.js';
import { overviewParts } from './marketing-overview.js';

export const MKT = [
  ['marketing', 'Обзор', 'target', 'Руководитель маркетинга: приоритеты, бюджет, общие цели с продажами и продуктом.'],
  ['marketing/content', 'Контент и бренд', 'doc', 'Сайт, соцсети, кейсы, рассылки, дизайн и PR.'],
  ['marketing/growth', 'Привлечение', 'megaphone', 'Реклама, SEO, партнёрства, мероприятия. Смотрит, сколько заявок становятся покупателями.'],
  ['marketing/crm', 'CRM-маркетинг', 'users', 'Те, кто уже оставил контакт или купил: первая покупка, возврат, следующий продукт.'],
  ['marketing/analytics', 'Аналитика', 'chart', 'Путь от первого касания до сделки: куда выгоднее вложить следующий рубль.'],
  ['marketing/product', 'Конкуренты', 'bulb', 'Что набирает у конкурентов и идеи для видео из их топа.'],
];
export const MKT_DEPT = { 'marketing':'head', 'marketing/product':'product', 'marketing/growth':'growth', 'marketing/content':'content', 'marketing/crm':'crm', 'marketing/analytics':'analytics' };
export const DEPT_TITLE = { head:'Руководитель маркетинга', product:'Конкуренты', growth:'Привлечение', content:'Контент и бренд', crm:'CRM-маркетинг', analytics:'Аналитика' };
const ROUTE_OF = Object.fromEntries(Object.entries(MKT_DEPT).map(([r, d]) => [d, r]));
export const MKT_WAIT = 'ждёт Кая'; // значение в базе; на экране всегда «ждёт тебя»
export const MKT_COLS = [['сделать', 'Сделать'], ['в работе', 'В работе'], [MKT_WAIT, 'Ждёт тебя'], ['готово', 'Готово']];
export const mktStaff = () => listOf(dashboard().marketingStaff)
  .filter((entry) => entry?.name && entry?.department)
  .map(({ name, department }) => [name, department]);
// CRM stages (7.12.2026): new Заявка → booking Связались → talk Созвон назначен → offer Созвон прошёл → won Оплата / lost Отказ.
export const MKT_CALLED = ['talk', 'offer', 'won'];
export const MKT_HELD = ['offer', 'won'];
export const mktProj = (name) => (D.projects || []).find((x) => sameName(x.name, name) || sameName(empName(x), name));
export const mktWho = (name) => { const p = mktProj(name); return p ? empName(p) : name || ownerName(); };
export const dmy = (s) => { const m = String(s || '').match(/(\d\d)\.(\d\d)\.(\d{4})/); return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime() : 0; };

/* ---------- План (заметка marketing-plan): что не прочиталось, не показывается ---------- */
export function mktPlan(body) {
  const t = String(body || ''), line = (re) => (t.match(re) || [])[1]?.trim() || '';
  const after = (head) => { const i = t.indexOf(head); if (i < 0) return []; const out = []; for (const l of t.slice(i + head.length).split('\n').slice(1)) { if (!l.trim()) { if (out.length) break; continue; } out.push(l.trim()); } return out; };
  const per = line(/Период:\s*([^\n]+?)\.?$/m), [a, z] = (per.match(/\d\d\.\d\d\.\d{4}/g) || []).map(dmy);
  const goal = line(/^Цель:\s*(.+)$/m), n = Number((goal.match(/(\d+)\s+оплат/) || [])[1]) || null;
  const calc = line(/^Расчёт:\s*(.+)$/m), cut = calc.search(/\.\s+Сейчас:/);
  const funnel = (cut > 0 ? calc.slice(0, cut) : calc).split('→').map((x) => { const r = x.trim().match(/^(\d+)\s+(\S+)/); return r ? { n: Number(r[1]), what: r[2] } : null; }).filter(Boolean);
  const depts = after('Отделы первыми:').filter((l) => /^\d+\./.test(l)).map((l) => l.replace(/^\d+\.\s*/, ''));
  const rules = after('Когда меняем план:').filter((l) => l.startsWith('-')).map((l) => l.replace(/^-\s*/, '').replace(/[;.]$/, ''));
  return { a, z, goal, n, money: (goal.match(/около\s+(\$[\d\s ]+)/) || [])[1]?.trim() || '', funnel, budget: line(/^(Бюджет\s+\$\d+:.+)$/m), time: line(/^Время(?:\s+[\p{Lu}][\p{Ll}-]+)?\s*:?\s*(.+)$/mu), depts, rules, risk: line(/^Риск:\s*(.+)$/m) };
}
const planNote = () => { const note = (D.memory?.notes || []).find((n) => n.name === 'marketing-plan'); return note ? { ...mktPlan(note.body), raw: note.body } : null; };

/* ---------- Факт по заявкам: с начала плана, до старта за последние 30 дней ---------- */
export function mktFacts(v) {
  const from = v?.a && Date.now() >= v.a ? v.a : 0, since = from || Date.now() - 30 * 864e5;
  const cl = (D.crm?.clients || []).filter((c) => c.stage !== 'dup' && toTs(c.created_at) >= since);
  const won = cl.filter((c) => ['won', 'paid'].includes(c.stage)).length;
  return { started: Boolean(from), from: since, cl, n: cl.length, called: cl.filter((c) => MKT_CALLED.includes(c.stage)).length, held: cl.filter((c) => MKT_HELD.includes(c.stage)).length, won, goalWon: from ? won : 0,
    content: cl.filter((c) => ['ig', 'th', 'yt', 'li', 'tg'].includes(rvSrc(c.source)[0])).length, known: cl.filter((c) => rvSrc(c.source)[0] !== 'oth').length };
}
export const factWhen = (f, v) => (f.started ? `с ${dShort(f.from)}` : `за 30 дней${v?.a ? `, план с ${dShort(v.a)}` : ''}`);

/* ---------- Кусочки разметки ---------- */
export const MKT_NET = { threads:'Threads', linkedin:'LinkedIn', telegram:'Telegram', blog:'Блог', instagram:'Instagram', youtube:'YouTube' };
const netName = (n) => MKT_NET[n] || n || 'Сеть';
export const clipT = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const nf = (v) => (v == null ? '–' : Math.round(v).toLocaleString('ru'));
const dayOf = (d) => { const [y, m, dd] = String(d || '').split('-').map(Number); return y ? new Date(y, m - 1, dd) : null; };
export const dayRu = (d) => { const x = dayOf(d); return x ? x.toLocaleDateString('ru', { day:'numeric', month:'long' }) : ''; };
const dayLabel = (d) => { const x = dayOf(d); if (!x) return ''; const t = new Date(); t.setHours(0, 0, 0, 0); const k = Math.round((x - t) / 864e5); return k === 0 ? 'Сегодня' : k === 1 ? 'Завтра' : k === -1 ? 'Вчера' : dayRu(d); };
const pct = (a, b) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);
const meter = (p, label, warn = false) => `<div class="meter${warn ? ' warn' : ''}" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i style="width:${p}%"></i></div>`;
const delta = (a, b, { inv = false } = {}) => (a === b || b == null ? '' : `<span class="dl ${(a > b) !== inv ? 'up' : 'down'}">${a > b ? '+' : '−'}${nf(Math.abs(a - b))}</span>`);
// Свёрнутые блоки (Kai 7.12.2026: «страницы перегружены»): на виду цифры, то, что ждёт тебя, и главное;
// остальное одной строкой-заголовком, которая раскрывается. folded() сворачивает панели, собранные внутри.
let FOLD = false;
const folded = (fn) => { FOLD = true; try { return fn(); } finally { FOLD = false; } };
const sec = (id, ic, title, sub, body, right = '', cls = '') => {
  const head = `<span class="p-ic">${I(ic, 12)}</span><div><h2 id="mk-${id}">${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right ? `<div class="right">${right}</div>` : ''}`;
  return FOLD ? `<details class="panel fold-p ${cls}"><summary class="p-h">${head}<span class="fold-i" aria-hidden="true">${I('chevR', 14)}</span></summary>${body}</details>`
    : `<section class="panel ${cls}" aria-labelledby="mk-${id}"><div class="p-h">${head}</div>${body}</section>`;
};
const note = (t) => `<p class="note">${t}</p>`;
// Элемент списка: заголовок, мелкая строка, текст, кнопки; справа цифры. На телефоне правая часть уходит вниз.
const item = ({ t, s = '', b = '', a = '', r = '', cls = '' }) => `<li class="it ${cls}"><div class="it-m"><div class="it-t">${t}</div>${s ? `<div class="it-s">${s}</div>` : ''}${b ? `<div class="it-b">${b}</div>` : ''}${a ? `<div class="it-a">${a}</div>` : ''}</div>${r ? `<div class="it-r">${r}</div>` : ''}</li>`;
const list = (items) => `<ul class="list">${items.join('')}</ul>`;
const kvl = (rows) => `<dl class="kvl">${rows.filter(Boolean).map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`;
const stat = (n, lab) => `<span class="it-n"><b class="num">${n}</b><small>${lab}</small></span>`;
const ST_POST = { 'черновик':['free', 'черновик'], [MKT_WAIT]:['wait', 'ждёт тебя'], 'одобрен':['ok', 'одобрен'], 'вышел':['ok', 'вышел'], 'отказ':['bad', 'отклонён'] };
const ST_VID = { 'новая':['free', 'новая'], 'снять':['wait', 'к съёмке'], 'снято':['ok', 'снято'], 'отказ':['bad', 'убрана'] };
const chip = ([k, lab]) => `<span class="st ${k}">${esc(lab)}</span>`;
const sbtn = (attrs, label, pri = false) => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}class="btn sm${pri ? ' pri' : ''}" ${attrs}>${label}</button>`;
const link = (url, label) => (/^https?:\/\//i.test(String(url || '')) ? `<a class="lnk" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>` : label);

/* ---------- Цели, план ---------- */
function goalTiles(v, f, pl, m) {
  const tiles = [];
  if (v?.n) {
    const left = v.z ? Math.max(0, Math.ceil((v.z - Date.now()) / (7 * 864e5))) : 0, need_ = Math.max(0, v.n - f.goalWon);
    tiles.push(tile({ lab:'Оплаты к цели', ic:'coins', icr:true, val:`<span class="num">${f.goalWon}</span><span class="t-of"> из ${v.n}</span>`,
      cap: !f.started ? `план стартует ${dShort(v.a)}` : need_ ? `ещё ${need_} за ${left} ${plural(left, 'неделю', 'недели', 'недель')}` : 'цель выполнена', meter: pct(f.goalWon, v.n) }));
  }
  const g = v?.funnel?.[0]?.n;
  tiles.push(tile({ lab:'Заявки', ic:'inbox', icr:true, nav:'crm', val:`<span class="num">${f.n}</span>${g ? `<span class="t-of"> из ${g}</span>` : ''}`,
    cap: [factWhen(f, v), m?.qualified != null ? `квалифицированных ${m.qualified}` : '', f.won ? `оплатили ${f.won}` : ''].filter(Boolean).join(' · '), meter: g ? pct(f.n, g) : null }));
  if (m) tiles.push(m.spendTile);
  if (pl?.funnel) { const c = pl.funnel.cur, p = pl.funnel.prev; tiles.push(tile({ lab:'Вышло постов за 7 дней', ic:'send', icr:true, nav:'marketing/content', val:`<span class="num">${c.published}</span>${delta(c.published, p.published)}`, cap:`просмотров ${nf(c.views)}${c.leads ? ` · заявок ${c.leads}` : ''}` })); }
  return `<section class="tiles" style="--n:${tiles.length}">${tiles.join('')}</section>`;
}
function planPanel(v, f, extra = '') {
  if (!v) return sec('plan', 'target', 'План', '', note('Плана пока нет. Обсуди его с руководителем маркетинга: он сохранит план заметкой «marketing-plan».') + extra);
  const facts = [f.n, f.called, f.won];
  const steps = v.funnel.length ? list(v.funnel.map((x, i) => item({ t: esc(x.what.charAt(0).toUpperCase() + x.what.slice(1)), r: `<span class="it-n"><b class="num">${facts[i] ?? '–'}</b><small>из ${x.n}</small></span>`, b: meter(pct(facts[i] || 0, x.n), x.what) }))) : '';
  const total = v.a && v.z ? Math.round((v.z - v.a) / 864e5) + 1 : 0, day = v.a ? Math.floor((Date.now() - v.a) / 864e5) + 1 : 0;
  const when = !total ? '' : day < 1 ? `старт ${dShort(v.a)}` : day > total ? 'срок плана вышел' : `день ${day} из ${total}`;
  return sec('plan', 'target', 'План', [v.a && v.z ? `${dShort(v.a)} – ${dShort(v.z)}` : '', when, `факт ${factWhen(f, v)}`].filter(Boolean).join(' · '), `${steps}${kvl([
    v.goal && ['Цель', esc(v.goal)],
    v.budget && ['Бюджет', esc(v.budget.replace(/^Бюджет\s+/, ''))],
    v.time && ['Твоё время', esc(v.time)],
    v.depts.length && ['Отделы по порядку', `<ol>${v.depts.map((d) => `<li>${esc(d.split(/\.\s/)[0])}</li>`).join('')}</ol>`],
    v.rules.length && ['Когда меняем план', `<ul>${v.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`],
    v.risk && ['Риск', esc(v.risk)],
  ])}${extra}`);
}
export const MKT_GOALS = {
  product: (f) => ({ big: f.won, of: f.held, label: 'созвонов стали оплатой' }),
  growth: (f, v) => ({ big: f.n, of: v?.funnel?.[0]?.n || 0, label: 'заявок к цели плана', extra: f.n ? `${f.won} из ${f.n} стали покупателями` : '' }),
  content: (f) => ({ big: f.content, of: 0, label: 'заявок с контента', extra: 'Instagram, Threads, YouTube, LinkedIn, Telegram' }),
  crm: (f) => ({ big: f.called, of: f.n, label: 'заявок дошли до созвона', extra: `оплат ${f.won}` }),
  analytics: (f) => ({ big: f.known, of: f.n, label: 'заявок с известным источником' }),
};
const MKT_PLAN_NAME = { product: 'Продуктовый', growth: 'Привлечение', content: 'Контент', crm: 'CRM', analytics: 'Аналитика' };
function deptPlanLine(dept, v) {
  const l = String(v?.raw || '').split('\n').map((x) => x.trim().replace(/^\d+\.\s*/, '')).find((x) => x.startsWith(MKT_PLAN_NAME[dept]));
  // «CRM-маркетинг (главный): …» → после двоеточия; «Продуктовый маркетинг позже, когда …: …» → без названия отдела.
  const head = l ? l.split(':')[0] : '';
  return !l ? '' : head.split(/\s+/).length <= 3 ? l.slice(head.length + 1).trim() : l.replace(/^\S+\s+маркетинг\s*/i, '');
}
function deptTop(dept, v, f) {
  const crm = optionalAvailable('crm') && D.crm, g = MKT_GOALS[dept](f, v), line = deptPlanLine(dept, v), sched = dashboard().marketingSchedule?.[dept];
  const fu = D.mkt?.pulse?.funnel;
  const goal = dept === 'product' ? tile({ lab:'Идей из топа за 7 дней', ic:'flame', icr:true, val:`<span class="num">${fu?.cur.ideas ?? 0}</span>${fu ? delta(fu.cur.ideas, fu.prev.ideas) : ''}`, cap: fu ? `видео в банке ${fu.cur.videos} · снято ${fu.cur.shot}` : '' })
    : crm ? tile({ lab: esc(cap(g.label)), ic:'target', icr:true, val:`<span class="num">${g.big}</span>${g.of ? `<span class="t-of"> из ${g.of}</span>` : ''}`, cap: esc([factWhen(f, v), g.extra].filter(Boolean).join(' · ')), meter: g.of ? pct(g.big, g.of) : null })
    : tile({ lab:'Факт', ic:'target', icr:true, val:'<span class="muted">нет</span>', cap:'CRM не подключена' });
  const plan = `<div class="tile tile-text"><div class="t-h"><span>Задача отдела по плану</span><span class="t-icr">${I('doc', 13)}</span></div><p>${line ? esc(line) : v ? 'В плане для отдела пока ничего нет.' : 'Плана пока нет.'}</p>${sched ? `<div class="t-c">${I('clock', 12)}каждый день: ${txt(sched)}</div>` : ''}</div>`;
  return `<section class="tiles mk-top" style="--n:2">${goal}${plan}</section>`;
}
const cap = (s) => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };

/* ---------- Пульс: тревоги, воронка, решения ---------- */
export const mktAlertsOf = (pl, dept) => (pl?.alerts || []).filter((a) => dept === 'head' || a.dept === dept);
const FUNNEL = [['ideas', 'Идеи из топа'], ['drafted', 'Черновики'], ['approved', 'Одобрено'], ['published', 'Вышло'], ['measured', 'С цифрами']];
export function mktFunnel(pl) {
  const f = pl?.funnel; if (!f) return '';
  const max = Math.max(1, ...FUNNEL.map(([k]) => f.cur[k] || 0));
  const bars = FUNNEL.map(([k, lab]) => `<div class="fn-r"><span class="fn-l">${lab}</span><span class="fn-b"><i style="width:${Math.max(2, pct(f.cur[k] || 0, max))}%"></i></span><span class="fn-v num">${nf(f.cur[k])}${delta(f.cur[k], f.prev[k])}</span></div>`).join('');
  const now = [f.waiting && `ждут тебя ${f.waiting}`, f.queue && `одобрены и ждут выхода ${f.queue}`].filter(Boolean).join(' · ');
  return sec('funnel', 'layers', 'Воронка контента', `7 дней против недели раньше${now ? ` · сейчас ${now}` : ''}`, `<div class="fn">${bars}</div>`);
}
const isoDayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Свежая сводка руководителя (утреннее собрание): то, с чего начинается день маркетинга.
function summary(reports, dept = 'head') {
  const r = reports.find((x) => x.dept === dept && x.kind !== 'решение');
  if (!r) return '';
  return `<section class="mk-sum" aria-label="Сводка руководителя"><p class="pre">${txtLines(clipT(r.text, 600))}</p><small>${esc(mktWho(r.author))}, ${dayLabel(isoDayOf(r.at)).toLowerCase()} в ${hm(r.at)}</small></section>`;
}

// «Ждёт тебя»: посты на «да» и решения руководителя одной панелью. Пусто: одна спокойная строка.
function waitingFor(c, reports) {
  const posts = c.waiting || [], dec = reports.filter((r) => r.kind === 'решение' && r.at > Date.now() - 2 * 864e5);
  const n = posts.length + dec.length;
  if (!n) return `<p class="mk-calm">${I('check', 14)}Ничего не ждёт тебя</p>`;
  const items = [...posts.map((r) => postItem(r, { full:true })), ...dec.map((r) => item({ t: `Решение: ${esc(mktWho(r.author))}`, s: 'ответь в чате руководителя, например «1Б, 2А»', b: `<p class="pre">${txtLines(r.text)}</p>`, cls:'wait' }))];
  return sec('wait', 'bell', 'Ждёт тебя', `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')}`, list(items), `<span class="cnt num">${n}</span>`, 'mk-wait');
}

// «Как идёт день» (Kai 7.12.2026): задачи отдела по расписанию на сегодня и что с каждой стало, а под ними
// то, что застряло. Сразу видно, работает ли конвейер. Отдел: его сотрудники из marketingStaff.
const deptOfProj = (p) => mktStaff().find(([n]) => mktProj(n)?.id === p.id)?.[1] || (placeOfAgent(p) === 'marketing' ? 'head' : '');
function dayPanel(dept, alerts) {
  const rows = dayRows((D.tasks || []).filter((t) => { const p = projById(t.project_id), d = p ? deptOfProj(p) : ''; return d && (dept === 'head' || d === dept); }));
  const past = rows.filter((r) => r.st !== 'later'), bad = past.filter((r) => DAY_ST[r.st][0] === 'bad').length, done = past.filter((r) => r.st === 'done').length;
  if (!rows.length && !alerts.length) return '';
  const who = (r) => { const p = projById(r.project_id); return p ? esc(empName(p)) : ''; };
  const body = rows.length ? `<ul class="list mk-day">${rows.map((r) => `<li class="it${r.st === 'later' ? ' later' : ''}"><span class="mk-dt num">${hm(r.at)}</span><div class="it-m"><div class="it-t"><button type="button" class="lnk" data-calitem="ai:${esc(r.id)}">${txt(r.name)}</button></div><div class="it-s">${who(r)}</div></div><div class="it-r">${chip(DAY_ST[r.st])}</div></li>`).join('')}</ul>` : '';
  const stuck = alerts.length ? `<div class="wf-stuck"><div class="list-h">Застряло</div><ul class="wf-al">${alerts.map((a) => `<li>${esc(a.text)}${a.dept && a.dept !== 'head' && ROUTE_OF[a.dept] !== S.route ? ` <button type="button" class="lnk" data-nav="${ROUTE_OF[a.dept]}">${esc(DEPT_TITLE[a.dept])}</button>` : ''}</li>`).join('')}</ul></div>` : '';
  const sub = rows.length ? (past.length ? `сделано ${done} из ${past.length}${rows.length > past.length ? ` · впереди ${rows.length - past.length}` : ''}` : `первая задача в ${hm(rows[0].at)}`) : 'по расписанию сегодня ничего';
  const right = bad ? `<span class="st bad">сбой ${bad}</span>` : alerts.length ? `<span class="st wait">застряло ${alerts.length}</span>` : past.length ? '<span class="st ok">по плану</span>' : '';
  return sec('day', 'clock', 'Как идёт день', sub, body + stuck, right);
}

/* ---------- GPT у поста: обложка и замечания (src/mkt-gpt.js) ---------- */
// Обложка идёт через API с его заголовками и показывается локальной blob-ссылкой.
const IMG = {};
function coverUrl(r) {
  const k = `${r.id}/${r.image}`, v = IMG[k];
  if (v) return v.url || '';
  IMG[k] = { busy:true };
  fetch(`/api/mkt/posts/${encodeURIComponent(r.id)}/image`, { headers: headers(), credentials:'same-origin' })
    .then(async (res) => { if (!res.ok) throw new Error(String(res.status)); IMG[k] = { url: URL.createObjectURL(await res.blob()) }; render({ calm:true }); })
    .catch(() => { IMG[k] = { err:true }; });
  return '';
}
const gptOn = () => Boolean(D.state?.gpt?.connected);
function coverHtml(r) {
  const err = r.image_state === 'ошибка' && r.image_error ? `<p class="mk-gpt bad">Обложка не получилась: ${esc(r.image_error)}</p>` : '';
  if (r.image_state === 'рисую') return `<p class="mk-gpt">${I('ai', 13)}GPT рисует обложку, пара минут</p>`;
  if (!r.image) return err;
  const u = coverUrl(r);
  return `${err}${u ? `<a class="mk-cover" href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Обложка к посту"></a>` : '<div class="mk-cover sk" aria-label="Обложка загружается"></div>'}`;
}
function reviewHtml(r) {
  if (r.review_state === 'проверяю') return `<p class="mk-gpt">${I('ai', 13)}GPT проверяет текст</p>`;
  return r.review ? `<div class="mk-rev${r.review_state === 'ошибка' ? ' bad' : ''}"><b>GPT</b><div class="pre">${txtLines(r.review)}</div></div>` : '';
}
function gptActs(r) {
  if (!gptOn() || !['черновик', MKT_WAIT, 'одобрен'].includes(r.status)) return '';
  const id = esc(r.id), drawing = r.image_state === 'рисую';
  return `<details class="it-ed"><summary class="btn sm">GPT</summary><form class="form" data-form="mkt-cover" data-id="${id}"><label class="vh" for="mcv${id}">Задание для обложки</label><textarea class="inp" id="mcv${id}" name="prompt" rows="2" data-keep="mcv-${id}" placeholder="Что нарисовать. Можно пусто: GPT придумает сам">${esc(r.image_prompt || '')}</textarea><div class="it-a">${sbtn(`type="submit"${drawing ? ' disabled' : ''}`, r.image ? 'Перерисовать обложку' : 'Нарисовать обложку', true)}${sbtn(`data-mkt-review="${id}"${r.review_state === 'проверяю' ? ' disabled' : ''}`, 'Проверить текст')}${r.image ? sbtn(`data-mkt-uncover="${id}"`, 'Убрать обложку') : ''}</div></form></details>`;
}

/* ---------- Контент ---------- */
function postItem(r, { full = false, grouped = false } = {}) {
  const st = ST_POST[r.status] || ['free', r.status], id = esc(r.id);
  const nums = r.status === 'вышел' && r.views != null ? `${stat(nf(r.views), 'просм.')}${stat(nf(r.reactions), 'реакц.')}${stat(r.leads || 0, 'заявок')}` : '';
  const edit = `<details class="it-ed"><summary class="btn sm">Править</summary><form class="form" data-form="mkt-post-edit" data-id="${id}"><label class="vh" for="mpe${id}">Текст поста</label><textarea class="inp" id="mpe${id}" name="text" rows="6" data-keep="mpe-${id}">${esc(r.text)}</textarea><div class="it-a">${sbtn('type="submit" name="to" value="одобрен"', 'Сохранить и одобрить', true)}${sbtn('type="submit" name="to" value="keep"', 'Сохранить')}</div></form></details>`;
  const stats = `<details class="it-ed"><summary class="btn sm${r.status === 'вышел' ? '' : ' pri'}">${r.status !== 'вышел' ? 'Вышел' : r.views == null ? 'Внести цифры' : 'Обновить цифры'}</summary><form class="form mk-stats" data-form="mkt-post-stats" data-id="${id}">
    <label>Ссылка<input class="inp" name="url" type="url" inputmode="url" placeholder="https://" value="${esc(r.url || '')}"></label>
    <label>Просмотры<input class="inp" name="views" type="number" min="0" inputmode="numeric" value="${r.views ?? ''}"></label>
    <label>Реакции<input class="inp" name="reactions" type="number" min="0" inputmode="numeric" value="${r.reactions ?? ''}"></label>
    <label>Заявки<input class="inp" name="leads" type="number" min="0" inputmode="numeric" value="${r.leads ?? ''}"></label>
    ${sbtn('type="submit"', 'Сохранить', true)}</form></details>`;
  const acts = (r.status === MKT_WAIT ? sbtn(`data-mkt-post="${id}" data-to="одобрен"`, r.image ? 'Одобрить с обложкой' : 'Одобрить', true) + edit + sbtn(`data-mkt-post="${id}" data-to="отказ"`, 'Отклонить')
    : r.status === 'одобрен' ? stats
      : r.status === 'вышел' && (full || r.views == null) ? stats
        : r.status === 'черновик' && full ? sbtn(`data-mkt-post="${id}" data-to="${MKT_WAIT}"`, 'На одобрение') + sbtn(`data-mkt-post="${id}" data-to="отказ"`, 'Убрать') : '') + (full || r.status !== 'вышел' ? gptActs(r) : '');
  return item({ t: `<span class="tag">${esc(netName(r.network))}</span>${r.style ? `<span class="it-k">${esc(r.style)}</span>` : ''}${chip(st)}`,
    s: [grouped ? '' : dayLabel(r.day), r.published_at ? `вышел в ${hm(r.published_at)}` : '', r.url ? link(r.url, 'открыть') : ''].filter(Boolean).join(' · '),
    b: `${coverHtml(r)}<p class="${full ? 'pre' : 'clamp3'}">${full ? txtLines(r.text) : txt(clipT(r.text, 400))}</p>${full || r.status !== 'вышел' ? reviewHtml(r) : ''}`, a: acts, r: nums, cls: r.status === MKT_WAIT ? 'wait' : '' });
}
export function mktWaiting(c) {
  const rows = c.waiting || [];
  if (!rows.length) return '';
  return sec('wait', 'check', 'Ждут твоего «да»', 'Одобренный пост уходит в публикацию', list(rows.map((r) => postItem(r, { full:true }))), `<span class="cnt num">${rows.length}</span>`, 'mk-wait');
}
// Неделя контента: дни колонками, сети строками, в клетке точка на каждый пост цветом статуса. Нажатие на
// день, сеть или клетку показывает под сеткой посты этого выбора. Посты «ждёт тебя» стоят выше с кнопками.
const NET_SHORT = { threads:'Thr', linkedin:'In', telegram:'TG', instagram:'IG', youtube:'YT', blog:'Блог' };
const NET_ORDER = ['threads', 'linkedin', 'telegram', 'instagram', 'youtube', 'blog'];
function weekPosts(c, launches) {
  const byId = new Map();
  for (const r of [...(c.waiting || []), ...(c.posts || []), ...launches]) if (r && !byId.has(r.id)) byId.set(r.id, r);
  return [...byId.values()].filter((r) => r.status !== 'отказ');
}
function postsPanel(c, launches) {
  const all = weekPosts(c, launches), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const days = [-3, -2, -1, 0, 1, 2, 3].map((k) => isoDayOf(t0.getTime() + k * 864e5)), today = days[3];
  const nets = [...new Set(all.map((r) => r.network))].sort((a, b) => (NET_ORDER.indexOf(a) + 1 || 99) - (NET_ORDER.indexOf(b) + 1 || 99));
  // Без выбора: сегодня, а если сегодня пусто, ближайший прошедший день с постами.
  const busy = days.slice(0, 4).reverse().find((d) => all.some((r) => r.day === d));
  const day = days.includes(S.ui.mkday) ? S.ui.mkday : busy || today, net = nets.includes(S.ui.mknet) ? S.ui.mknet : 'all';
  const wd = (d) => { const x = dayOf(d); return `${x.toLocaleDateString('ru', { weekday:'short' })}<b class="num">${x.getDate()}</b>`; };
  const dot = (r) => `<i class="mk-d ${(ST_POST[r.status] || ['free'])[0]}" title="${esc((ST_POST[r.status] || ['', r.status])[1])}"></i>`;
  const cell = (d, n) => { const l = all.filter((r) => r.day === d && r.network === n); return `<button type="button" class="mk-c${d === day && (net === 'all' || net === n) ? ' on' : ''}${d === today ? ' now' : ''}" data-mkday="${d}" data-mknet="${esc(n)}" aria-label="${esc(netName(n))}, ${esc(dayRu(d))}: ${l.length ? `${l.length} ${plural(l.length, 'пост', 'поста', 'постов')}` : 'пусто'}">${l.map(dot).join('')}</button>`; };
  const grid = nets.length ? `<div class="mk-cal" role="group" aria-label="Посты недели">
    <span></span>${days.map((d) => `<button type="button" class="mk-dh${d === day ? ' on' : ''}${d === today ? ' now' : ''}" data-mkday="${d}" data-mknet="all">${wd(d)}</button>`).join('')}
    ${nets.map((n) => `<button type="button" class="mk-nh${net === n ? ' on' : ''}" data-mkday="${day}" data-mknet="${net === n ? 'all' : esc(n)}"><span class="mk-nf">${esc(netName(n))}</span><span class="mk-ns" aria-hidden="true">${esc(NET_SHORT[n] || netName(n).slice(0, 3))}</span></button>${days.map((d) => cell(d, n)).join('')}`).join('')}</div>` : '';
  const sel = all.filter((r) => r.day === day && (net === 'all' || r.network === net));
  const rows = sel.filter((r) => r.status !== MKT_WAIT).sort((a, b) => (NET_ORDER.indexOf(a.network) - NET_ORDER.indexOf(b.network)) || a.id - b.id), waitN = sel.length - rows.length;
  const head_ = `<div class="list-h">${dayLabel(day)}${net !== 'all' ? ` · ${esc(netName(net))}` : ''}${waitN ? ` · ещё ${waitN} ${waitN === 1 ? 'ждёт' : 'ждут'} тебя выше` : ''}</div>`;
  const body = !all.length ? note('Постов пока нет. Они появятся после первого прогона контент-конвейера.')
    : `${grid}${head_}${rows.length ? list(rows.map((r) => postItem(r, { grouped:true }))) : note(waitN ? 'Остальные посты этого дня ждут твоего «да» выше.' : 'В этот день постов нет.')}`;
  const legend = '<span class="mk-lg"><i class="mk-d free"></i>черновик<i class="mk-d wait"></i>ждёт<i class="mk-d ok"></i>одобрен, вышел</span>';
  return sec('posts', 'calendar', 'Неделя постов', 'Три дня назад, сегодня и три дня вперёд', body, all.length ? legend : '');
}
export function mktTop(c) {
  const rows = c.top || [];
  const isToday = c.topDay === isoDayOf(Date.now());
  return sec('top', 'flame', 'Топ конкурентов', rows.length ? (isToday ? 'Сегодня' : dayRu(c.topDay)) : '', rows.length ? list(rows.map((r) => item({ t: link(r.url, txt(r.title)), s: esc(r.source), b: r.why ? `<p class="muted">${txt(r.why)}</p>` : '', r: `${stat(nf(r.views), 'просм.')}${stat(nf(r.forwards), 'перес.')}` }))) : note('Пока пусто. Каждое утро сюда приходит топ публикаций конкурентов.'));
}
function bestPanel(pl) {
  const best = pl?.best || [];
  return sec('best', 'up', 'Лучшие посты', 'За 30 дней: сначала заявки, потом реакции', best.length ? list(best.map((r) => item({ t: link(r.url, txt(clipT(r.text, 110))), s: `${esc(netName(r.network))} · ${esc(r.style || 'без стиля')} · ${esc(dayRu(r.day))}`, r: `${stat(nf(r.views), 'просм.')}${stat(`${r.er}%`, 'реакций')}${stat(r.leads || 0, 'заявок')}` }))) : note('Появятся, когда у вышедших постов будут просмотры и реакции.'));
}
export function mktVideos(c) {
  const rows = c.videos || [], n = rows.filter((r) => r.status === 'снять').length;
  const one = (r) => item({ t: `${txt(r.title)}${chip(ST_VID[r.status] || ['free', r.status])}`,
    s: r.format ? txt(r.format) : '',
    b: `${r.hook ? `<p><span class="muted">Зацепка:</span> ${txt(r.hook)}</p>` : ''}${r.points ? `<p class="pre">${txtLines(r.points)}</p>` : ''}${r.cta ? `<p><span class="muted">В конце:</span> ${txt(r.cta)}</p>` : ''}${r.script ? `<details class="fold-s"><summary>Сценарий</summary><p class="pre">${txtLines(r.script)}</p></details>` : ''}`,
    a: r.status === 'новая' ? sbtn(`data-mkt-vid="${esc(r.id)}" data-to="снять"`, 'Снимать', true) + sbtn(`data-mkt-vid="${esc(r.id)}" data-to="отказ"`, 'Убрать') : r.status === 'снять' ? sbtn(`data-mkt-vid="${esc(r.id)}" data-to="снято"`, 'Снято', true) + sbtn(`data-mkt-vid="${esc(r.id)}" data-to="новая"`, 'Отменить') : '',
    cls: r.status === 'снять' ? 'wait' : '' });
  return sec('video', 'film', 'Банк идей для видео', 'Из топа конкурентов, со сценарием', rows.length ? list(rows.map(one)) : note('Пока пусто. Каждый день сюда добавляются 1–2 идеи с наброском сценария.'), n ? `<span class="st wait">к съёмке ${n}</span>` : '');
}
export function mktStyles(c) {
  const rows = c.styles || [];
  return sec('styles', 'chart', 'Стили текстов', 'Средние цифры у вышедших постов', rows.length ? list(rows.map((r) => item({ t: esc(r.name), s: `постов ${r.posts || 0} · вышло ${r.out || 0}`, r: `${stat(nf(r.views), 'просм.')}${stat(nf(r.reactions), 'реакц.')}${stat(r.leads || 0, 'заявок')}` }))) : note('Сравнение появится, когда выйдут посты разных стилей.'));
}
function crmSteps(f, v) {
  const rows = stages().filter((x) => x.id !== 'dup').map((x) => [x, f.cl.filter((c) => c.stage === x.id).length]).filter(([, n]) => n), max = Math.max(1, ...rows.map(([, n]) => n));
  return sec('steps', 'layers', 'Заявки по шагам', esc(factWhen(f, v)), rows.length ? `<div class="fn">${rows.map(([x, n]) => `<div class="fn-r"><span class="fn-l">${esc(x.name)}</span><span class="fn-b"><i style="width:${pct(n, max)}%;background:${x.c}"></i></span><span class="fn-v num">${n}</span></div>`).join('')}</div>` : note('Заявок за период нет.'), `<button type="button" class="pill-sm" data-nav="crm">Продажи ${I('chevR', 12)}</button>`);
}

// «Что работает» (Аналитика): сети и стили рядом, числа в колонках. Сеть: вышло, средние просмотры, доля
// реакций, заявки, лучшее время. На телефоне остаются главные колонки.
function worksPanel(pl, c) {
  const nets = pl?.networks || [], times = new Map((pl?.times || []).map((t) => [t.network, t.best.hour])), st = c.styles || [];
  const n0 = (v) => (v ? `${v}` : '<span class="muted">0</span>');
  const netT = nets.length ? `<table class="tbl static mk-tb"><thead><tr><th>Сеть</th><th class="r">Вышло</th><th class="r">Просм.</th><th class="r hm">Реакций</th><th class="r">Заявок</th><th class="r hm">Лучшее время</th></tr></thead><tbody>${nets.map((r) => `<tr><td><b>${esc(netName(r.network))}</b></td><td class="r num">${r.posts}</td><td class="r num">${nf(r.views)}</td><td class="r num hm">${r.er == null ? '–' : `${r.er}%`}</td><td class="r num">${n0(r.leads)}</td><td class="r num hm">${times.has(r.network) ? `${times.get(r.network)}:00` : '–'}</td></tr>`).join('')}</tbody></table>` : '';
  const stT = st.length ? `<table class="tbl static mk-tb"><thead><tr><th>Стиль</th><th class="r">Вышло</th><th class="r">Просм.</th><th class="r hm">Реакций</th><th class="r">Заявок</th></tr></thead><tbody>${st.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td class="r num">${r.out || 0}</td><td class="r num">${nf(r.views)}</td><td class="r num hm">${nf(r.reactions)}</td><td class="r num">${n0(r.leads)}</td></tr>`).join('')}</tbody></table>` : '';
  return sec('works', 'chart', 'Что работает', 'Вышедшие посты за 30 дней, просмотры в среднем на пост', netT || stT ? `${netT}${stT}` : note('Посчитается, когда у вышедших постов появятся цифры.'));
}

/* ---------- Привлечение: расход, цена заявки, каналы ---------- */
function growthTiles(o, f) {
  const m = o.m, leads = m.cohort ? m.cohort.length : f.n, cur = m.currency;
  const cpl = m.spend != null && leads ? m.spend / leads : null, lim = 15;
  const cplTile = tile({ lab:'Цена заявки', ic:'target', icr:true, val: cpl == null ? '<span class="muted">нет</span>' : money(cpl, cur || 'USD'),
    cap: cpl == null ? (m.spend == null ? 'расходы месяца не внесены' : 'заявок пока нет') : `расход ${S.money ? money(m.spend, cur) : '•••'} на ${leads} ${plural(leads, 'заявку', 'заявки', 'заявок')}${cur === 'USD' && cpl > lim ? ' · выше $15 из плана' : ''}` });
  return `<section class="tiles" style="--n:2">${o.spendTile}${cplTile}</section>`;
}
function channelsPanel(f, v) {
  const by = new Map();
  for (const c of f.cl) { const [k, lab, col] = rvSrc(c.source), x = by.get(k) || { lab, col, n:0, won:0 }; x.n++; if (['won', 'paid'].includes(c.stage)) x.won++; by.set(k, x); }
  const rows = [...by.values()].sort((a, b) => b.n - a.n), max = Math.max(1, ...rows.map((x) => x.n));
  return sec('chan', 'megaphone', 'Заявки по каналам', esc(factWhen(f, v)), rows.length ? `<div class="fn">${rows.map((x) => `<div class="fn-r"><span class="fn-l">${esc(x.lab)}</span><span class="fn-b"><i style="width:${pct(x.n, max)}%;background:${x.col}"></i></span><span class="fn-v num">${x.n}${x.won ? ` <small class="up">оплат ${x.won}</small>` : ''}</span></div>`).join('')}</div>` : note('Заявок за период нет.'), `<button type="button" class="pill-sm" data-nav="crm">Продажи ${I('chevR', 12)}</button>`);
}

/* ---------- Задачи и отчёты ---------- */
export function mktKanban(tasks, dept, depts = {}) {
  const staff = mktStaff().filter(([n, d]) => (dept === 'head' || d === dept) && mktProj(n));
  const card = (t) => { const i = MKT_COLS.findIndex(([k]) => k === t.status);
    const mv = (j, ic, lab) => `<button type="button" class="ibtn xs" data-mkt-mv="${t.id}" data-to="${esc(MKT_COLS[j][0])}" aria-label="${lab} «${esc(MKT_COLS[j][1])}»">${I(ic, 13)}</button>`;
    return `<li class="kb-card"><p>${txt(t.title)}</p>${t.note ? `<small class="muted">${txt(t.note)}</small>` : ''}<div class="kb-m"><span>${esc(mktWho(t.owner))}${dept === 'head' && t.dept !== 'head' ? ` · ${esc(DEPT_TITLE[t.dept] || depts[t.dept] || '')}` : ''}</span><span class="kb-mv">${i > 0 ? mv(i - 1, 'arrowL', 'Назад в') : ''}${i < MKT_COLS.length - 1 ? mv(i + 1, 'arrowR', 'Дальше в') : ''}</span></div></li>`; };
  const add = `<form class="kb-add" data-form="mkt-add" data-id="${dept}"><label class="vh" for="mkAdd">Новая задача</label><input class="inp" id="mkAdd" name="title" data-keep="mkt-add" placeholder="Новая задача" maxlength="200" autocomplete="off">${staff.length > 1 ? `<label class="vh" for="mkOwn">Кому</label><select class="inp" id="mkOwn" name="owner">${staff.map(([n]) => `<option value="${esc(n)}">${esc(mktWho(n))}</option>`).join('')}</select>` : staff.length ? `<input type="hidden" name="owner" value="${esc(staff[0][0])}">` : ''}<button class="btn sm" type="submit">${I('plus', 14)}Добавить</button></form>`;
  const cols = MKT_COLS.map(([k, lab], i) => { const l = tasks.filter((t) => t.status === k); return `<div class="kb-col${k === MKT_WAIT ? ' wait' : ''}" role="group" aria-label="${lab}"><div class="kb-h"><span>${lab}</span><span class="cnt num">${l.length}</span></div><ul class="kb-list">${l.map(card).join('')}</ul>${i === 0 ? add : ''}</div>`; }).join('');
  const open = tasks.filter((t) => t.status !== 'готово').length, wait = tasks.filter((t) => t.status === MKT_WAIT).length;
  return sec('kb', 'grid', 'Задачи', tasks.length ? `открыто ${open}` : 'задач пока нет', `<div class="kb">${cols}</div>`, `${wait ? `<span class="st wait">ждёт тебя ${wait}</span>` : ''}${open ? `<span class="cnt num">${open}</span>` : ''}`);
}
export function mktFeed(reports) {
  const rest = reports.filter((r) => !(r.kind === 'решение' && r.at > Date.now() - 2 * 864e5));
  let day = '';
  const rows = rest.map((r) => { const d = isoDayOf(r.at), h = d !== day ? `<li class="list-h">${dayLabel(d)}</li>` : ''; day = d; return h + item({ t: `${esc(mktWho(r.author))}<span class="it-k">${esc(r.kind)}</span>`, s: hm(r.at), b: `<p class="pre">${txtLines(r.text)}</p>` }); });
  return sec('rep', 'history', 'Отчёты', 'За 3 дня', rows.length ? `<ul class="list">${rows.join('')}</ul>` : note('Отчётов пока нет. Они появятся после первого собрания.'), '<span class="live">обновляется сам</span>');
}

/* ---------- План месяца: задаётся прямо в пульте ---------- */
const CURS = ['USD', 'RUB', 'KZT', 'EUR'];
function planForm(m) {
  const p = dashboard().marketingPlan || {}, now = new Date(), cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const t = m?.active ? p.targets || {} : {}, all = p.sources === 'all', srcs = [...new Set((D.crm?.clients || []).map((c) => c.source).filter(Boolean))].sort();
  const st = stages().filter((x) => x.id !== 'dup' && x.kind !== 'lost'), qs = Array.isArray(p.qualifiedStages) && p.qualifiedStages.length ? p.qualifiedStages : ['talk', 'offer', 'won'];
  const numIn = (k, lab) => `<label>${lab}<input class="inp" name="${k}" type="number" min="0" step="any" inputmode="decimal" value="${t[k] ?? ''}" placeholder="не задан"></label>`;
  const box = (name, v, lab, on) => `<label class="ck"><input type="checkbox" name="${name}" value="${esc(v)}" ${on ? 'checked' : ''}><span>${esc(lab)}</span></label>`;
  return `<details class="fold-s mk-plan" ${m?.active ? '' : 'open'}><summary>${m?.active ? 'Изменить план месяца' : 'Задать план месяца'}</summary>
    <form class="form mk-pf" data-form="mkt-plan">
      <div class="mk-pf-row"><label>Месяц<input class="inp" name="period" type="month" value="${esc(m?.active ? p.period : cur)}" required></label>
      <label>Валюта<select class="inp" name="currency">${CURS.map((c) => `<option ${((m?.active && p.currency) || 'USD') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      ${numIn('spend', 'Бюджет')}${numIn('qualified', 'Квалиф. заявок')}${numIn('revenue', 'Выручка')}</div>
      ${srcs.length ? `<fieldset><legend>Какие источники считаем</legend>${box('allSources', '1', 'все', all || !Array.isArray(p.sources))}${srcs.map((x) => box('sources', x, x, Array.isArray(p.sources) && p.sources.includes(x))).join('')}</fieldset>` : ''}
      ${st.length ? `<fieldset><legend>Квалифицированная заявка дошла до этапа</legend>${st.map((x) => box('qualifiedStages', x.id, x.name, qs.includes(x.id))).join('')}</fieldset>` : ''}
      ${box('expensesComplete', '1', 'Все расходы месяца внесены в Деньги', p.expensesComplete === true)}
      <div><button class="btn pri sm" type="submit">Сохранить план</button></div>
    </form></details>`;
}

/* ---------- Страницы ---------- */
function head(dept) {
  // Топ конкурентов собирает контент: у вкладки «Конкуренты» своего агента обычно нет.
  const lead = mktStaff().find(([, d]) => d === dept) || (dept === 'product' ? mktStaff().find(([, d]) => d === 'content') : null), p = lead ? mktProj(lead[0]) : null;
  const title = dept === 'head' ? 'Маркетинг' : DEPT_TITLE[dept];
  return `${ph(esc(title), p ? `Ведёт ${esc(empName(p))}` : 'Агент не назначен', p ? btn('Написать', 'chat', `data-proj="${esc(p.id)}"`, true) : '')}${subnav()}`;
}
const needs = () => ['projects', 'memory', 'mkt', 'tasks', ...(optionalAvailable('crm') ? ['crm'] : [])];
const skel = `<div class="tiles" style="--n:4">${'<div class="sk" style="height:112px;border-radius:16px"></div>'.repeat(4)}</div><div class="sk" style="height:220px;border-radius:20px"></div>`;
export function renderMktPage(dept) {
  if (!optionalAvailable('mkt')) return ph('Маркетинг', '') + `<div class="empty"><span class="e-ic">${I('megaphone', 15)}</span><b>Маркетинг не подключён</b><span>Этот раздел появится после подключения модуля.</span></div>`;
  return head(dept) + need(needs(), () => (dept === 'head' ? headBody() : deptBody(dept)), skel);
}
function headBody() {
  const b = D.mkt || {}, v = planNote(), f = mktFacts(v), c = b.content || {}, pl = b.pulse, reports = b.reports || [];
  const o = overviewParts(b.overview, dashboard().marketingPlan, optionalAvailable('crm') ? D.crm : null, b.tasks || [], mktStaff(), { showMoney:S.money, text:txt, money });
  const alerts = [...mktAlertsOf(pl, 'head'), ...o.alerts.map((text) => ({ dept:'head', text }))];
  return `<div class="mkt">${summary(reports)}${goalTiles(v, f, pl, o)}${waitingFor(c, reports)}${dayPanel('head', alerts)}${mktFunnel(pl)}
    ${folded(() => `${mktKanban(b.tasks || [], 'head', b.depts)}${mktFeed(reports)}${planPanel(v, f, planForm(o.m) + o.setup)}`)}</div>`;
}
// Отдел: цифры, «ждёт тебя», день по расписанию, главное отдела; остальное свёрнуто. Свёрнутые панели строятся
// внутри folded(), иначе они собираются раньше и остаются открытыми.
function deptBody(dept) {
  const b = D.mkt || {}, v = planNote(), f = mktFacts(v), c = b.content || {}, pl = b.pulse;
  const tasks = (b.tasks || []).filter((t) => t.dept === dept), reports = (b.reports || []).filter((r) => r.dept === dept);
  const crm = optionalAvailable('crm') && D.crm;
  const o = () => overviewParts(b.overview, dashboard().marketingPlan, crm ? D.crm : null, b.tasks || [], mktStaff(), { showMoney:S.money, text:txt, money });
  const top = `${deptTop(dept, v, f)}${dept === 'growth' ? growthTiles(o(), f) : ''}`;
  const wait = waitingFor(dept === 'content' ? c : {}, []), day = dayPanel(dept, mktAlertsOf(pl, dept));
  const main = {
    content: () => postsPanel(c, b.overview?.launches || []),
    growth: () => (crm ? channelsPanel(f, v) : ''),
    crm: () => (crm ? `${todayPanel()}${crmSteps(f, v)}` : ''),
    analytics: () => `${worksPanel(pl, c)}${bestPanel(pl)}`,
    product: () => `${mktTop(c)}${mktVideos(c)}`,
  }[dept]?.() || '';
  const more = { analytics: () => mktFunnel(pl) }[dept] || (() => '');
  return `<div class="mkt">${dept === 'analytics' ? summary(reports, 'analytics') : ''}${top}${wait}${day}${main}${folded(() => `${more()}${mktKanban(tasks, dept, b.depts)}${mktFeed(reports)}`)}</div>`;
}
