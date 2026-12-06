// Pult: Отдел маркетинга.
import { D, dashboard, empName, listOf, optionalAvailable, ownerName, sameName, stages } from '../data.js';
import { dShort, esc, hm, plural, toTs, txt, txtLines } from '../format.js';
import { I } from '../icons.js';
import { btn, emptyBox, need, ph, subnav } from '../parts.js';
import { renderMarketingOverview } from './marketing-overview.js';
import { S } from '../state.js';
import { rvSrc } from './crm.js';

export const MKT = [
  ['marketing', 'Руководитель маркетинга', 'target', 'Выбирает приоритеты, распределяет бюджет и договаривается с продажами и продуктом об общих целях.'],
  ['marketing/product', 'Продуктовый маркетинг', 'bulb', 'Изучает клиентов и конкурентов, формулирует позиционирование и офферы, готовит материалы для продаж и запуска новых продуктов.'],
  ['marketing/growth', 'Привлечение', 'megaphone', 'Приводит новых клиентов через рекламу, SEO, партнёрства, мероприятия. Смотрит не только на цену заявки, но и на то, сколько заявок превращается в покупателей.'],
  ['marketing/content', 'Контент и бренд', 'doc', 'Отвечают за сайт, соцсети, кейсы, рассылки, дизайн и PR. Делают так, чтобы предложение было понятным, а компании доверяли.'],
  ['marketing/crm', 'CRM-маркетинг', 'users', 'Работает с теми, кто уже оставил контакт или купил: помогает довести до первой покупки, вернуть клиента или предложить ему следующий продукт.'],
  ['marketing/analytics', 'Аналитика и маркетинговые операции', 'chart', 'Связывают рекламу, сайт и CRM, чтобы видеть путь от первого касания до сделки и понимать, куда выгоднее вложить следующий рубль.'],
];
// текст, цифры, тонкие линии, без больших карточек и картинок. Сначала страница руководителя.
export const MKT_DEPT = { 'marketing':'head', 'marketing/product':'product', 'marketing/growth':'growth', 'marketing/content':'content', 'marketing/crm':'crm', 'marketing/analytics':'analytics' };
export const MKT_WAIT = 'ждёт Кая'; // Legacy wire value used by existing modules; never use as a label.
export const MKT_COLS = [['сделать', 'Сделать'], ['в работе', 'В работе'], [MKT_WAIT, 'Ждёт тебя'], ['готово', 'Готово']];
export const mktStaff = () => listOf(dashboard().marketingStaff)
  .filter((entry) => entry?.name && entry?.department)
  .map(({ name, department }) => [name, department]);
export const MKT_CALLED = ['talk', 'offer', 'thinking', 'invoice', 'won', 'expensive'];
export const mktProj = (name) => (D.projects || []).find((x) => sameName(x.name, name) || sameName(empName(x), name));
export const mktWho = (name) => { const p = mktProj(name); return p ? empName(p) : name || ownerName(); };
export const dmy = (s) => { const m = String(s || '').match(/(\d\d)\.(\d\d)\.(\d{4})/); return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime() : 0; };
// Заметка marketing-plan: то, что не прочиталось, просто не показывается, текст заметки не меняем.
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
export const mkSec = (id, title, body, right = '') => `<section class="mk-sec" aria-labelledby="mk-${id}"><h2 class="mk-h" id="mk-${id}">${title}${right ? `<span class="c">${right}</span>` : ''}</h2>${body}</section>`;
export function mktGoal(v, fact) {
  if (!v) return mkSec('goal', 'Цель', '<p class="muted">Плана пока нет. Его можно обсудить с руководителем маркетинга.</p>');
  const total = v.a && v.z ? Math.round((v.z - v.a) / 864e5) + 1 : 0, day = v.a ? Math.floor((Date.now() - v.a) / 864e5) + 1 : 0;
  const won = fact.goalWon, p = v.n ? Math.min(100, (won / v.n) * 100) : 0;
  const left = v.z ? Math.max(0, Math.ceil((v.z - Date.now()) / (7 * 864e5))) : 0;
  const when = !total ? '' : day < 1 ? `старт ${dShort(v.a)}, через ${1 - day} ${plural(1 - day, 'день', 'дня', 'дней')}` : day > total ? 'срок плана вышел' : `день ${day} из ${total}`;
  const pace = v.n && left ? `нужно ${Math.max(0, v.n - won)} ${plural(Math.max(0, v.n - won), 'оплата', 'оплаты', 'оплат')} за ${left} ${plural(left, 'неделю', 'недели', 'недель')}` : '';
  return mkSec('goal', 'Цель', `<div class="mk-goal"><b class="num">${v.n ? `${won} из ${v.n}` : won}</b><span>${v.n ? `${plural(v.n, 'оплата', 'оплаты', 'оплат')} до ${dShort(v.z)}` : esc(v.goal)}${v.money ? ` · около ${esc(v.money)}` : ''}</span></div>
    <div class="mk-bar" role="progressbar" aria-label="Оплаты против цели" aria-valuemin="0" aria-valuemax="${v.n || 0}" aria-valuenow="${won}"><i style="width:${p}%"></i></div>
    <div class="mk-meta">${[when, pace, v.goal ? esc(v.goal.replace(/,?\s*около.*$/, '')) : ''].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</div>`);
}
export function mktPlanSec(v, fact) {
  if (!v) return '';
  const facts = [fact.n, fact.called, fact.won];
  const fun = v.funnel.length ? `<table class="mk-t"><thead><tr><th>Шаг</th><th class="n">План</th><th class="n">Факт</th></tr></thead><tbody>${v.funnel.map((f, i) => `<tr><td>${esc(f.what.charAt(0).toUpperCase() + f.what.slice(1))}</td><td class="n">${f.n}</td><td class="n">${facts[i] ?? '–'}</td></tr>`).join('')}</tbody></table>` : '';
  const rows = [
    v.budget && ['Бюджет', esc(v.budget.replace(/^Бюджет\s+/, ''))],
    v.time && ['Твоё время', esc(v.time)],
    v.depts.length && ['Отделы по порядку', `<ol>${v.depts.map((d) => `<li>${esc(d.split(/\.\s/)[0])}</li>`).join('')}</ol>`],
    v.rules.length && ['Когда меняем план', `<ul>${v.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`],
    v.risk && ['Риск', esc(v.risk)],
  ].filter(Boolean);
  return mkSec('plan', 'План', `${fun}<dl class="mk-rows">${rows.map(([k, x]) => `<dt>${k}</dt><dd>${x}</dd>`).join('')}</dl>`, `факт ${factWhen(fact, v)}`);
}
export function mktKanban(b, dept) {
  const tasks = b.tasks || [];
  const staff = mktStaff().filter(([n, d]) => (dept === 'head' || d === dept) && mktProj(n));
  const card = (t) => { const i = MKT_COLS.findIndex(([k]) => k === t.status); return `<li class="mk-card"><p>${txt(t.title)}</p>${t.note ? `<small class="muted">${txt(t.note)}</small>` : ''}<div class="mk-cm"><span>${esc(mktWho(t.owner))}</span>${dept === 'head' && t.dept !== 'head' ? `<span>· ${esc(b.depts?.[t.dept] || '')}</span>` : ''}<span class="mk-mv">${i > 0 ? `<button type="button" data-mkt-mv="${t.id}" data-to="${esc(MKT_COLS[i - 1][0])}" aria-label="Назад в «${esc(MKT_COLS[i - 1][1])}»">${I('arrowL', 13)}</button>` : ''}${i < MKT_COLS.length - 1 ? `<button type="button" data-mkt-mv="${t.id}" data-to="${esc(MKT_COLS[i + 1][0])}" aria-label="Дальше в «${esc(MKT_COLS[i + 1][1])}»">${I('arrowR', 13)}</button>` : ''}</span></div></li>`; };
  const add = `<form class="mk-add" data-form="mkt-add" data-id="${dept}"><label class="vh" for="mkAdd">Новая задача</label><input class="inp" id="mkAdd" name="title" data-keep="mkt-add" placeholder="Новая задача" maxlength="200" autocomplete="off">${staff.length ? `<label class="vh" for="mkOwn">Кому</label><select class="inp" id="mkOwn" name="owner">${staff.map(([n]) => `<option value="${esc(n)}">${esc(mktWho(n))}</option>`).join('')}</select>` : ''}<button class="btn sm" type="submit">${I('plus', 14)}Добавить</button></form>`;
  const cols = MKT_COLS.map(([k, lab], i) => { const list = tasks.filter((t) => t.status === k); return `<div class="mk-col ${k === MKT_WAIT ? 'wait' : ''}" role="group" aria-label="${lab}"><div class="mk-ch"><span>${lab}</span><span class="num">${list.length}</span></div><ul class="mk-list">${list.map(card).join('')}</ul>${i === 0 ? add : ''}</div>`; }).join('');
  return mkSec('kb', 'Задачи', `<div class="mk-kb">${cols}</div>`, tasks.length ? '' : 'задач пока нет');
}
export function mktFeed(b) {
  const rs = b.reports || [];
  const dec = rs.filter((r) => r.kind === 'решение' && r.at > Date.now() - 2 * 864e5);
  const rest = rs.filter((r) => !dec.includes(r));
  const one = (r) => `<li class="mk-r"><time class="num" datetime="${new Date(r.at).toISOString()}">${hm(r.at)}</time><div><b>${esc(mktWho(r.author))}</b><span class="mk-k">${esc(r.kind)}</span><p>${txtLines(r.text)}</p></div></li>`;
  let day = '';
  const feed = rest.map((r) => { const d = dShort(r.at), head = d !== day ? `<li class="mk-day">${new Date(r.at).toDateString() === new Date().toDateString() ? 'Сегодня' : d}</li>` : ''; day = d; return head + one(r); }).join('');
  const decHtml = dec.length ? `<div class="mk-dec"><div class="mk-dh">Решения для тебя</div><ul class="mk-feed">${dec.map(one).join('')}</ul><small class="muted">Ответь в чате руководителя маркетинга, например «1Б, 2А»</small></div>` : '';
  return mkSec('rep', 'Отчёт', decHtml + (feed ? `<ul class="mk-feed">${feed}</ul>` : decHtml ? '' : '<p class="muted">Отчётов пока нет. Они появятся после первого собрания.</p>'), '<span class="mk-live">обновляется сам</span>');
}
// Факт по заявкам: с начала плана, до старта за последние 30 дней.
export const MKT_HELD = ['offer', 'thinking', 'invoice', 'won', 'expensive'];
export function mktFacts(v) {
  const from = v?.a && Date.now() >= v.a ? v.a : 0, since = from || Date.now() - 30 * 864e5;
  const cl = (D.crm?.clients || []).filter((c) => c.stage !== 'dup' && toTs(c.created_at) >= since);
  const won = cl.filter((c) => c.stage === 'won').length;
  return { started: Boolean(from), from: since, cl, n: cl.length, called: cl.filter((c) => MKT_CALLED.includes(c.stage)).length, held: cl.filter((c) => MKT_HELD.includes(c.stage)).length, won, goalWon: from ? won : 0,
    content: cl.filter((c) => ['ig', 'th', 'yt', 'li', 'tg'].includes(rvSrc(c.source)[0])).length, known: cl.filter((c) => rvSrc(c.source)[0] !== 'oth').length };
}
export const factWhen = (f, v) => (f.started ? `с ${dShort(f.from)}` : `за 30 дней${v?.a ? `, план с ${dShort(v.a)}` : ''}`);
export const MKT_GOALS = {
  product: (f) => ({ big: `${f.won} из ${f.held}`, label: 'проведённых созвонов стали оплатой', p: f.held ? (f.won / f.held) * 100 : 0 }),
  growth: (f, v) => { const g = v?.funnel?.[0]?.n || 0; return { big: g ? `${f.n} из ${g}` : String(f.n), label: 'заявок к цели плана', p: g ? (f.n / g) * 100 : 0, extra: f.n ? `${f.won} из ${f.n} стали покупателями` : '' }; },
  content: (f) => ({ big: String(f.content), label: 'заявок с контента: Instagram, Threads, YouTube, LinkedIn, Telegram', p: null }),
  crm: (f) => ({ big: `${f.called} из ${f.n}`, label: 'заявок сейчас на этапе созвона или дальше', p: f.n ? (f.called / f.n) * 100 : 0, extra: `оплат ${f.won}` }),
  analytics: (f) => ({ big: `${f.known} из ${f.n}`, label: 'заявок с известным источником', p: f.n ? (f.known / f.n) * 100 : 0 }),
};
export const MKT_PLAN_NAME = { product: 'Продуктовый', growth: 'Привлечение', content: 'Контент', crm: 'CRM', analytics: 'Аналитика' };
export function mktDeptPlan(dept, v) {
  if (!v) return '';
  const l = String(v.raw || '').split('\n').map((x) => x.trim().replace(/^\d+\.\s*/, '')).find((x) => x.startsWith(MKT_PLAN_NAME[dept]));
  // «CRM-маркетинг (главный): …» → после двоеточия; «Продуктовый маркетинг позже, когда …: …» → без названия отдела.
  const head = l ? l.split(':')[0] : '', line = !l ? '' : head.split(/\s+/).length <= 3 ? l.slice(head.length + 1).trim() : l.replace(/^\S+\s+маркетинг\s*/i, '');
  const rows = [
    ['Задача по плану', line ? esc(line) : 'В плане для отдела пока ничего нет'],
    dashboard().marketingSchedule?.[dept] && ['Каждый день', txt(dashboard().marketingSchedule[dept])],
    dept === 'growth' && v.budget && ['Бюджет', esc(v.budget.replace(/^Бюджет\s+/, ''))],
    dept === 'crm' && v.funnel.length > 1 && ['Цель шага', `${v.funnel[0].n} заявок → ${v.funnel[1].n} созвонов`],
  ].filter(Boolean);
  return mkSec('plan', 'План', `<dl class="mk-rows">${rows.map(([k, x]) => `<dt>${k}</dt><dd>${x}</dd>`).join('')}</dl>`);
}
export function mktGoalBox(g, f, v) {
  return mkSec('goal', 'Цель', `<div class="mk-goal"><b class="num">${esc(g.big)}</b><span>${esc(g.label)}</span></div>
    ${g.p != null ? `<div class="mk-bar" role="progressbar" aria-label="${esc(g.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(g.p)}"><i style="width:${Math.min(100, g.p)}%"></i></div>` : '<div class="mk-gap"></div>'}
    <div class="mk-meta">${[factWhen(f, v), g.extra].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</div>`);
}
// CRM: где сейчас заявки по шагам (этапы CRM в их порядке).
export function mktCrmSteps(f, v) {
  const rows = stages().filter((x) => x.id !== 'dup').map((x) => [x.name, f.cl.filter((c) => c.stage === x.id).length]).filter(([, n]) => n);
  return mkSec('steps', 'Заявки по шагам', rows.length ? `<table class="mk-t"><thead><tr><th>Шаг</th><th class="n">Заявок</th></tr></thead><tbody>${rows.map(([n, k]) => `<tr><td>${esc(n)}</td><td class="n">${k}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Заявок за период нет.</p>', esc(factWhen(f, v)));
}
export const MKT_NET = { threads:'Threads', linkedin:'LinkedIn', telegram:'Telegram', blog:'Блог', instagram:'Instagram', youtube:'YouTube' };
export const clipT = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const nf = (v) => (v == null ? '–' : Math.round(v).toLocaleString('ru'));
export const dayRu = (d) => { const [y, m, dd] = String(d || '').split('-').map(Number); return y ? new Date(y, m - 1, dd).toLocaleDateString('ru', { day:'numeric', month:'long' }) : ''; };
export function mktTop(c) {
  const rows = c.top || [];
  const isToday = c.topDay === new Date().toLocaleDateString('sv');
  return mkSec('top', 'Топ конкурентов за день', rows.length ? `<table class="mk-t"><thead><tr><th>Канал</th><th>О чём</th><th class="n">Просмотры</th><th class="n">Пересылки</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.source)}</td><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${txt(r.title)}</a>` : txt(r.title)}${r.why ? `<small class="muted">${txt(r.why)}</small>` : ''}</td><td class="n">${nf(r.views)}</td><td class="n">${nf(r.forwards)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Пока пусто. Здесь появится сводка популярных публикаций.</p>', rows.length && !isToday ? esc(dayRu(c.topDay)) : '');
}
export function mktPosts(c) {
  const rows = c.posts || [];
  return mkSec('posts', 'Посты', rows.length ? `<table class="mk-t"><thead><tr><th>Сеть</th><th>Стиль</th><th>Текст</th><th>Статус</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(MKT_NET[r.network] || r.network)}<small class="muted">${esc(dayRu(r.day))}</small></td><td>${esc(r.style || '–')}</td><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${txt(clipT(r.text, 140))}</a>` : txt(clipT(r.text, 140))}</td><td>${esc(r.status)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Постов пока нет. Они появятся после первого прогона.</p>', 'за 3 дня');
}
export function mktVideos(c) {
  const rows = c.videos || [];
  const b = (id, to, lab) => `<button type="button" class="btn sm" data-mkt-vid="${id}" data-to="${esc(to)}">${lab}</button>`;
  const one = (r) => `<li class="mk-vi ${r.status === 'снять' ? 'pick' : ''}"><div class="mk-vh"><b>${txt(r.title)}</b><span class="mk-k">${esc(r.status)}</span></div>${r.hook ? `<p><span class="muted">Зацепка:</span> ${txt(r.hook)}</p>` : ''}${r.points ? `<p>${txtLines(r.points)}</p>` : ''}${r.format ? `<p><span class="muted">Как снимать:</span> ${txt(r.format)}</p>` : ''}${r.script ? `<details><summary class="muted">Сценарий</summary><p>${txtLines(r.script)}</p></details>` : ''}${r.cta ? `<p><span class="muted">В конце:</span> ${txt(r.cta)}</p>` : ''}<div class="mk-va">${r.status === 'новая' ? b(r.id, 'снять', 'Снимать') + b(r.id, 'отказ', 'Убрать') : r.status === 'снять' ? b(r.id, 'снято', 'Снято') + b(r.id, 'новая', 'Отменить') : ''}</div></li>`;
  const n = rows.filter((r) => r.status === 'снять').length;
  return mkSec('video', 'Банк идей для видео', rows.length ? `<ul class="mk-vl">${rows.map(one).join('')}</ul>` : '<p class="muted">Пока пусто. Каждый день из топа конкурентов сюда добавляются 1–2 идеи с наброском сценария.</p>', n ? `к записи ${n}` : '');
}
export function mktStyles(c) {
  const rows = c.styles || [];
  return mkSec('styles', 'Стили текстов', rows.length ? `<table class="mk-t"><thead><tr><th>Стиль</th><th class="n">Постов</th><th class="n">Вышло</th><th class="n">Просмотры</th><th class="n">Реакции</th><th class="n">Заявки</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${r.posts || 0}</td><td class="n">${r.out || 0}</td><td class="n">${nf(r.views)}</td><td class="n">${nf(r.reactions)}</td><td class="n">${r.leads || 0}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Стилей пока нет. Сравнение появится, когда будут опубликованы посты.</p>', 'средние у вышедших');
}
// Пульс отдела (6.12.2026): воронка контента неделя к неделе, что застряло, лучшие посты, лучшее время.
const FUNNEL = [['ideas', 'Идеи из топа конкурентов'], ['drafted', 'Черновики'], ['approved', 'Одобрено'], ['published', 'Вышло'], ['measured', 'С цифрами'], ['views', 'Просмотры'], ['reactions', 'Реакции'], ['leads', 'Заявки'], ['videos', 'Идеи для видео'], ['shot', 'Снято видео']];
export function mktFunnel(pl) {
  const f = pl?.funnel;
  if (!f) return '';
  const trend = (a, b) => (a === b ? '' : `<small class="${a > b ? 'up' : 'down'}">${a > b ? '+' : '−'}${nf(Math.abs(a - b))}</small>`);
  const rows = FUNNEL.map(([k, lab]) => `<tr><td>${lab}</td><td class="n">${nf(f.cur[k])}${trend(f.cur[k], f.prev[k])}</td><td class="n muted">${nf(f.prev[k])}</td></tr>`).join('');
  const now = [f.waiting && `ждут тебя ${f.waiting}`, f.queue && `одобрены и ждут выхода ${f.queue}`].filter(Boolean).join(' · ');
  return mkSec('funnel', 'Воронка контента', `<table class="mk-t mk-fn"><thead><tr><th>Шаг</th><th class="n">7 дней</th><th class="n">Неделей раньше</th></tr></thead><tbody>${rows}</tbody></table>${now ? `<div class="mk-meta"><span>Сейчас: ${now}</span></div>` : ''}`);
}
// Тревоги отдела строками: руководитель видит все, отдел свои.
export const mktAlertsOf = (pl, dept) => (pl?.alerts || []).filter((a) => dept === 'head' || a.dept === dept);
export function mktAlerts(pl, dept) {
  const list = mktAlertsOf(pl, dept);
  return list.length ? mkSec('alerts', 'Застряло', `<ul class="mk-al">${list.map((a) => `<li>${esc(a.text)}</li>`).join('')}</ul>`) : '';
}
export function mktWaiting(c) {
  const rows = c.waiting || [];
  if (!rows.length) return '';
  const one = (r) => `<li class="mk-vi"><div class="mk-vh"><b>${esc(MKT_NET[r.network] || r.network)}</b><span class="mk-k">${esc(r.style || 'без стиля')}</span><span class="muted">· ${esc(dayRu(r.day))}</span></div><p>${txtLines(r.text)}</p><div class="mk-va"><button type="button" class="btn sm pri" data-mkt-post="${r.id}" data-to="одобрен">Одобрить</button><button type="button" class="btn sm" data-mkt-post="${r.id}" data-to="отказ">Отклонить</button></div></li>`;
  return mkSec('wait', 'Ждут твоего «да»', `<ul class="mk-vl">${rows.map(one).join('')}</ul>`, String(rows.length));
}
export function mktBest(pl) {
  const best = pl?.best || [], times = pl?.times || [];
  const table = best.length ? `<table class="mk-t"><thead><tr><th>Пост</th><th class="n">Просмотры</th><th class="n">Реакции</th><th class="n">Заявки</th></tr></thead><tbody>${best.map((r) => `<tr><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${txt(clipT(r.text, 110))}</a>` : txt(clipT(r.text, 110))}<small class="muted">${esc(MKT_NET[r.network] || r.network)} · ${esc(r.style || 'без стиля')} · ${esc(dayRu(r.day))}</small></td><td class="n">${nf(r.views)}</td><td class="n">${nf(r.reactions)}<small class="muted">${r.er}%</small></td><td class="n">${r.leads || 0}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Появятся, когда у вышедших постов будут цифры: просмотры и реакции.</p>';
  const when = times.length ? `<dl class="mk-rows">${times.map((t) => `<dt>${esc(MKT_NET[t.network] || t.network)}</dt><dd>лучше всего в ${t.best.hour}:00, в среднем ${nf(t.best.views)} просмотров (постов ${t.best.posts} из ${t.posts})</dd>`).join('')}</dl>` : '<p class="muted">Лучшее время посчитается, когда в сети будет хотя бы 4 вышедших поста с цифрами.</p>';
  return mkSec('best', 'Лучшие посты', table, 'за 30 дней') + mkSec('time', 'Лучшее время выхода', when, 'по просмотрам');
}
export function renderMktPage(dept) {
  const name = (MKT.find(([x]) => MKT_DEPT[x] === dept) || [])[1] || 'Маркетинг';
  if (!optionalAvailable('mkt')) return ph(name, '') + emptyBox('megaphone', 'Маркетинг не подключён', 'Этот раздел появится после подключения модуля.');
  if (dept === 'head') return renderMktHead();
  const pn = (mktStaff().find(([, d]) => d === dept) || [])[0], p = pn ? mktProj(pn) : null;
  const sub = p ? `Ведёт ${esc(empName(p))}` : 'Агент не запущен';
  const head = `${ph(esc(name), sub, p ? btn('Написать', 'chat', `data-proj="${esc(p.id)}"`, true, true) : '')}${subnav()}`;
  return head + need(['projects', 'memory', 'mkt', ...(optionalAvailable('crm') ? ['crm'] : [])], () => {
    const note = (D.memory?.notes || []).find((n) => n.name === 'marketing-plan');
    const v = note ? { ...mktPlan(note.body), raw: note.body } : null;
    const f = mktFacts(v), b = D.mkt || {};
    const mine = { ...b, tasks: (b.tasks || []).filter((t) => t.dept === dept), reports: (b.reports || []).filter((r) => r.dept === dept) };
    const c = b.content || {};
    const pl = b.pulse;
    const extra = dept === 'crm' && optionalAvailable('crm') ? mktCrmSteps(f, v)
      : dept === 'content' ? mktWaiting(c) + mktFunnel(pl) + mktTop(c) + mktPosts(c) + mktBest(pl) + mktVideos(c) + mktStyles(c)
        : dept === 'analytics' ? mktFunnel(pl) + mktBest(pl) : dept === 'product' ? mktTop(c) : '';
    return `<div class="mk">${mktAlerts(pl, dept)}${optionalAvailable('crm') && D.crm ? mktGoalBox(MKT_GOALS[dept](f, v), f, v) : mkSec('goal', 'Факт', '<p class="muted">Нет данных: CRM не подключена.</p>')}${mktDeptPlan(dept, v)}${extra}${mktKanban(mine, dept)}${mktFeed(mine)}</div>`;
  });
}
export function renderMktHead() {
  const lead = mktStaff().find(([, d]) => d === 'head');
  const p = lead ? mktProj(lead[0]) : null;
  const head = `${ph('Руководитель маркетинга', p ? `Ведёт ${esc(empName(p))}` : 'Агент не запущен', p ? btn('Написать', 'chat', `data-proj="${esc(p.id)}"`, true, true) : '')}${subnav()}`;
  return head + need(['projects', 'memory', 'mkt', ...(optionalAvailable('crm') ? ['crm'] : [])], () => {
    const b = D.mkt || {}, alerts = mktAlertsOf(b.pulse, 'head').map((a) => `${a.text} Отдел: ${b.depts?.[a.dept] || a.dept}.`);
    return `<div class="mk">${renderMarketingOverview(b.overview, dashboard().marketingPlan, optionalAvailable('crm') ? D.crm : null, b.tasks || [], mktStaff(), { showMoney:S.money, text:txt, alerts })}${mktWaiting(b.content || {})}${mktFunnel(b.pulse)}${mktKanban(b, 'head')}${mktFeed(b)}</div>`;
  });
}
