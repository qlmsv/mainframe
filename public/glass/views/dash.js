// Pult: Главная в темах Планер, Стекло и Финансы (Kai 7.12.2026: «где красивые виджеты дашборды?»).
// Те же данные, что и на обычной Главной (соцсети, реклама, решения, задачи, конвейер), но виджетами
// из его референсов: приветствие, плитки с крупной цифрой (главная залита), лента недели с кольцами,
// расписание с кружками-галочками, трекеры, точки прогресса агентов и канбан конвейера с кнопками-пилюлями.
// Вид каждой темы задаёт style.css (раздел «Дашборд»), разметка одна.
import { D, optionalAvailable, ownerName } from '../data.js';
import { clean, esc, plural, scrub, toTs, when } from '../format.js';
import { I } from '../icons.js';
import { need } from '../parts.js';
import { S } from '../state.js';
import { adLeads, decisions } from './home.js';
import { meetBtn, meetPanel } from './meeting.js';

const DAY = 864e5;
const nf = (v) => (v == null ? '—' : Math.round(v).toLocaleString('ru'));
const t = (s, n = 90) => esc(scrub(clean(s).slice(0, n)));
const sk = (w = '55%', h = 34) => `<span class="sk sk-line" style="display:block;width:${w};height:${h}px"></span>`;
const pill = (s) => (s ? `<span class="dw-pill">${s}</span>` : '');

/* ---------- Приветствие ---------- */
function hello() {
  const now = new Date(), h = now.getHours();
  const hi = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  const date = now.toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' });
  const p = S.data.pipeline;
  const status = !p ? '' : p.on
    ? `<span class="dh-st"><i class="dh-dot"></i><b>${p.hours[0]}:00–${p.hours[1]}:00</b><span>конвейер крутится</span></span>`
    : `<span class="dh-st off"><i class="dh-dot"></i><b>Пауза</b><span>конвейер стоит</span></span>`;
  const name = ownerName().split(/\s+/)[0];
  return `<header class="dh">
    <div class="dh-l"><p class="dh-d">${esc(date.charAt(0).toUpperCase() + date.slice(1))} · Мейнфрейм</p><h1 class="dh-t">${hi}, ${esc(name)}</h1></div>
    <div class="dh-r">${status}${meetBtn()}</div>
  </header>`;
}

/* ---------- Плитки: крупная цифра, подпись, пилюля ---------- */
function kpi(o) {
  const tag = o.nav ? 'a' : 'div';
  return `<${tag} class="dw dk-t${o.main ? ' main' : ''}" ${o.nav ? `href="#${o.nav}" data-nav="${o.nav}"` : ''}>
    <div class="dk-h"><span class="dk-ic">${I(o.ic, 13)}</span><span>${o.lab}</span></div>
    <div class="dk-v">${o.val}</div>
    ${pill(o.sub)}
  </${tag}>`;
}
function kpis() {
  const dec = D.home ? decisions() : null;
  const s = D.social, crmOn = optionalAvailable('crm'), l = D.crm && crmOn ? adLeads(D.crm.clients) : null;
  const posts = dec?.find((r) => r.k === 'posts'), asks = dec?.filter((r) => r.k !== 'posts').length || 0;
  const top = (k) => (s?.nets || []).filter((n) => n[k] != null).sort((a, b) => b[k] - a[k])[0];
  const fTop = top('followers'), vTop = top('views');
  const tiles = [
    kpi({ main:true, lab:'Ждут тебя', ic:'help', nav:'home', val: dec ? nf(dec.length) : sk(), sub: dec ? (dec.length ? [asks && `вопросов ${asks}`, posts && posts.t.split(' ')[0] + ' ' + plural(Number(posts.t.split(' ')[0]), 'пост', 'поста', 'постов')].filter(Boolean).join(' · ') : 'всё решено') : '' }),
    kpi({ lab:'Подписчики', ic:'users', nav:'marketing/analytics', val: s ? nf(s.followers) : S.err.social ? '—' : sk(), sub: fTop ? `${esc(fTop.name)} ${nf(fTop.followers)}` : s ? 'нет данных' : '' }),
    kpi({ lab:'Просмотры, 30 дней', ic:'eye', nav:'marketing/analytics', val: s ? nf(s.views) : S.err.social ? '—' : sk(), sub: vTop ? `${esc(vTop.name)} ${nf(vTop.views)}` : s ? 'нет данных' : '' }),
    kpi({ lab:'Заявки с рекламы', ic:'inbox', nav:'crm', val: l ? nf(l.ads) : !crmOn || S.err.crm ? '—' : sk(), sub: l ? `созвонов ${l.calls} · всего ${l.all}` : !crmOn ? 'CRM не подключена' : '' }),
  ];
  const note = s && s.followers == null && s.views == null && s.missing ? `<p class="dw-note">${I('alert', 12)} Соцсети не подключены: ${esc(s.missing)}.</p>` : '';
  return `<section class="dk" aria-label="Главные цифры">${tiles.join('')}</section>${note}`;
}

/* ---------- Лента недели: кольцо = посты дня из нормы ---------- */
const NORM = 3;
function ring(p) {
  const r = 15, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, p));
  return `<svg class="dwk-r" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="${r}" class="bgc"/><circle cx="18" cy="18" r="${r}" class="fg" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>`;
}
function week() {
  const posts = (D.mkt?.content?.posts || []).filter((p) => p.status !== 'отклонён');
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const mon = new Date(now.getTime() - ((now.getDay() + 6) % 7) * DAY);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const days = [...Array(7)].map((_, i) => {
    const d = new Date(mon.getTime() + i * DAY), k = iso(d), n = posts.filter((p) => p.day === k).length;
    return { d, n, today: k === iso(now), past: d < now };
  });
  const done = days.filter((x) => x.past || x.today).reduce((a, x) => a + Math.min(NORM, x.n), 0);
  const body = need(['mkt'], () => `<div class="dwk">${days.map((x) => `<a class="dwk-d${x.today ? ' on' : ''}${!x.past && !x.today ? ' fut' : ''}" href="#marketing/analytics" data-nav="marketing/analytics" title="${x.n} ${plural(x.n, 'пост', 'поста', 'постов')}">
      <small>${x.d.toLocaleDateString('ru', { weekday:'short' })}</small>${ring(x.n / NORM)}<b class="num">${x.d.getDate()}</b></a>`).join('')}</div>`, `<div class="sk" style="height:84px;border-radius:16px"></div>`);
  return `<section class="dw dwk-w" aria-label="Посты за неделю"><div class="dw-h"><h2>Посты за неделю</h2><span class="dw-c">${done} из ${NORM * days.filter((x) => x.past || x.today).length}</span></div>${body}</section>`;
}

/* ---------- Ждут твоего решения: карточки с кнопкой-пилюлей ---------- */
function decide() {
  const body = need(['home'], () => {
    const rows = decisions();
    if (!rows.length) return `<div class="dw-empty">${I('check', 15)}<b>Решений не ждут</b><span>Вопрос сотрудника появится здесь</span></div>`;
    return `<ul class="dw-l">${rows.slice(0, 6).map((r) => {
      const attr = r.k === 'ask' ? `data-askopen="${esc(r.id)}"` : `data-nav="${r.k === 'posts' ? 'marketing/threads' : 'marketing'}"`;
      return `<li><button type="button" class="dw-row" ${attr}><span class="dw-ri">${I(r.k === 'ask' ? 'help' : r.k === 'posts' ? 'doc' : 'megaphone', 14)}</span><span class="dw-rm"><b>${t(r.t, 120)}</b><small>${esc(r.s)}</small></span><span class="dw-go">Открыть</span></button></li>`;
    }).join('')}</ul>${rows.length > 6 ? `<p class="dw-more">И ещё ${rows.length - 6}</p>` : ''}`;
  });
  const n = D.home ? decisions().length : 0;
  return `<section class="dw dw-dec" aria-labelledby="dw-dec"><div class="dw-h"><h2 id="dw-dec">Ждут твоего решения</h2>${n ? `<span class="dw-n">${n}</span>` : ''}</div>${body}</section>`;
}

/* ---------- Мои задачи: расписание с кружками ---------- */
function tasks() {
  if (!optionalAvailable('reminders')) return '';
  const list = D.reminders, rows = Array.isArray(list) ? list.filter((r) => !S.gone.has(`r${r.id}`)) : null;
  const body = need(['reminders'], () => (rows.length
    ? `<ul class="dw-sch">${rows.slice(0, 9).map((r) => `<li><button type="button" class="dw-ck" data-rem-done="${esc(r.id)}" aria-label="Готово: ${esc(clean(r.title))}">${I('check', 12)}</button><span class="dw-sm"><b>${t(r.title, 140)}</b>${r.list ? `<small>${esc(r.list)}</small>` : ''}</span></li>`).join('')}</ul>${rows.length > 9 ? `<p class="dw-more">И ещё ${rows.length - 9}</p>` : ''}`
    : `<div class="dw-empty">${I('tasks', 15)}<b>Задач нет</b><span>Напоминания без галочки появятся здесь</span></div>`));
  return `<section class="dw dw-tasks" aria-labelledby="dw-tasks"><div class="dw-h"><h2 id="dw-tasks">Мои задачи</h2>${rows?.length ? `<span class="dw-n">${rows.length}</span>` : ''}</div>${body}</section>`;
}

/* ---------- Реклама трекерами: показы → переходы → заявки → созвоны ---------- */
function ads() {
  const a = D.social?.ads, crmOn = optionalAvailable('crm'), l = D.crm && crmOn ? adLeads(D.crm.clients) : null;
  const steps = [['Показы', a?.impressions ?? null, 'megaphone'], ['Переходы', a?.clicks ?? null, 'arrowR'], ['Заявки', l?.ads ?? null, 'inbox'], ['Созвоны', l?.calls ?? null, 'phone']];
  const max = Math.max(1, ...steps.map(([, v]) => v || 0));
  const row = ([lab, v, ic], i) => {
    const prev = i ? steps[i - 1][1] : null, conv = v != null && prev ? `${Math.round((v / prev) * 1000) / 10}%`.replace('.', ',') : '';
    return `<li><span class="dtr-ic">${I(ic, 12)}</span><span class="dtr-l">${lab}</span><span class="dtr-b"><i style="width:${v ? Math.max(4, (v / max) * 100) : 0}%"></i></span><b class="num">${nf(v)}</b><small>${conv}</small></li>`;
  };
  const sub = a?.filled ? `внесено дней: ${a.filled} из ${a.days}` : 'цифры ещё не внесены';
  return `<section class="dw dtr" aria-label="Реклама за 30 дней"><div class="dw-h"><h2>Реклама, 30 дней</h2><span class="dw-c">${sub}</span></div><ul class="dtr-l0">${steps.map(row).join('')}</ul></section>`;
}

/* ---------- Агенты сегодня: точки = прогоны этапа из дневной нормы ---------- */
const STAGE_IC = { idea:'bulb', content:'doc', ads:'megaphone', clients:'users' };
function habits() {
  const p = S.data.pipeline;
  const body = !p ? (S.err.pipeline ? '<p class="dw-more">Конвейер не ответил</p>' : '<div class="sk" style="height:150px;border-radius:16px"></div>')
    : `<ul class="dhb">${p.stages.map((s) => {
      const cap = s.perDay || 0, done = Math.min(cap, s.today || 0);
      const who = !s.agent ? 'нет агента' : s.busy.length ? `${esc(s.agent.name)} работает` : s.last ? `${esc(s.agent.name)} · ${when(s.last.at)}` : `${esc(s.agent.name)} ждёт`;
      return `<li class="${s.busy.length ? 'live' : ''}"><span class="dhb-ic">${I(STAGE_IC[s.key] || 'grid', 12)}</span><span class="dhb-m"><b>${esc(s.name)}</b><small>${who}</small></span><span class="dhb-dots" title="${done} из ${cap} за сегодня">${[...Array(cap)].map((_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</span></li>`;
    }).join('')}</ul>`;
  const toggle = p ? `<button class="dw-plus" type="button" data-act="pipe-on" data-on="${p.on ? '0' : '1'}" aria-label="${p.on ? 'Пауза' : 'Запустить'}" title="${p.on ? 'Пауза' : 'Запустить'}">${I(p.on ? 'stop' : 'refresh', 13)}</button>` : '';
  return `<section class="dw dhb-w" aria-label="Агенты сегодня"><div class="dw-h"><h2>Агенты сегодня</h2><span class="dw-c">${p ? `${p.stages.reduce((a, s) => a + Math.min(s.perDay || 0, s.today || 0), 0)}/${p.stages.reduce((a, s) => a + (s.perDay || 0), 0)}` : ''}</span>${toggle}</div>${body}</section>`;
}

/* ---------- Конвейер канбаном: колонки этапов, карточки с кнопками ---------- */
const OPEN_STAGES = (st) => !['won', 'lost', 'dup'].includes(st);
function card({ title, sub, badge, btn, attr = '' }) {
  return `<article class="dkc" ${attr}><div class="dkc-t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="dkc-f">${badge ? `<span class="dkc-bd">${badge}</span>` : '<span></span>'}${btn || ''}</div></article>`;
}
function kanban() {
  const p = S.data.pipeline, c = p?.counts, mk = D.mkt?.content;
  const ideas = (mk?.videos || []).filter((v) => v.status === 'новая').slice(0, 3).map((v) => card({
    title: t(v.title, 70), sub: v.hook ? `Зацепка: ${t(v.hook, 60)}` : esc(v.author || 'банк идей'), badge: `${I('bulb', 11)}${when(v.at)}`,
    btn: `<a class="dkc-b" href="#marketing/ideas" data-nav="marketing/ideas">${I('arrowR', 12)}В пост</a>` }));
  const posts = (mk?.waiting || []).slice(0, 3).map((x) => card({
    title: t(x.topic || x.text, 70), sub: `${esc(x.network)}${x.style ? ` · ${esc(x.style)}` : ''}`, badge: `${I('clock', 11)}ждёт тебя`,
    btn: `<button class="dkc-b" type="button" data-mkt-post="${esc(x.id)}" data-to="одобрен">${I('check', 12)}Одобрить</button>` }));
  const camps = (p?.campaigns || []).filter((x) => ['ждёт Кая', 'одобрена', 'идёт'].includes(x.status)).slice(0, 3).map((x) => card({
    title: t(x.title, 70), sub: esc(x.network || ''), badge: esc(x.status),
    btn: x.status === 'ждёт Кая' ? `<button class="dkc-b" type="button" data-act="pipe-camp" data-id="${esc(x.id)}" data-to="одобрена">${I('check', 12)}Одобрить</button>`
      : x.status === 'одобрена' ? `<button class="dkc-b" type="button" data-act="pipe-camp" data-id="${esc(x.id)}" data-to="идёт">${I('send', 12)}Запущена</button>` : '' }));
  const leads = optionalAvailable('crm') && D.crm ? (D.crm.clients || []).filter((x) => OPEN_STAGES(x.stage)).sort((a, b) => (toTs(b.created_at) || 0) - (toTs(a.created_at) || 0)).slice(0, 3).map((x) => card({
    title: t(x.name, 50), sub: t(x.company || x.contact || '', 50), badge: when(toTs(x.created_at)),
    btn: `<button class="dkc-b" type="button" data-deal="${esc(x.id)}">${I('arrowR', 12)}Открыть</button>` })) : [];
  const cols = [
    ['idea', 'Идеи', c?.idea.unused, ideas, 'marketing/ideas', 'Банк идей пуст'],
    ['content', 'Контент', c ? c.content.draft + c.content.waiting + c.content.approved : null, posts, 'marketing/threads', 'Постов на одобрение нет'],
    ['ads', 'Реклама', c ? c.ads.waiting + c.ads.approved + c.ads.live : null, camps, 'marketing/analytics', c?.ads.adable ? `Постов без рекламы: ${c.ads.adable}` : 'Кампаний нет'],
    ['clients', 'Клиенты', p?.crm ? p.crm.open : c?.leads7, leads, 'crm', optionalAvailable('crm') ? 'Открытых заявок нет' : 'CRM не подключена'],
  ];
  const stage = (k) => p?.stages.find((s) => s.key === k);
  const col = ([k, name, n, items, nav, empty]) => {
    const s = stage(k), live = s?.busy.length;
    return `<div class="dkb-c${live ? ' live' : ''}"><a class="dkb-h" href="#${nav}" data-nav="${nav}"><i class="dkb-dot" data-k="${k}"></i><b>${name}</b><span class="dkb-n num">${n == null ? '…' : n}</span></a>
      <div class="dkb-l">${items.length ? items.join('') : `<div class="dkb-e">${esc(empty)}</div>`}</div>
      ${s?.stuck?.length ? `<p class="dkb-warn">${I('alert', 11)}${t(s.stuck[0], 70)}</p>` : ''}</div>`;
  };
  const body = !p && !S.err.pipeline ? '<div class="sk" style="height:240px;border-radius:18px"></div>' : `<div class="dkb">${cols.map(col).join('')}</div>`;
  return `<section class="dw dkb-w" aria-label="Конвейер"><div class="dw-h"><h2>${I('refresh', 14)}Конвейер</h2><span class="dw-c">Идеи → Контент → Реклама → Клиенты</span><a class="dw-link" href="#marketing" data-nav="marketing">${I('arrowR', 13)}</a></div>${body}</section>`;
}

export function renderDash() {
  const live = D.meet?.current ? meetPanel() : '';
  // Планер начинается с недели, как дневник; Стекло и Финансы с цифр, как панель управления.
  if (document.documentElement.dataset.theme === 'planner') {
    return `<div class="dash">${hello()}${live}${week()}${kpis()}
    <div class="dg dg-a">${tasks() || habits()}${decide()}</div>
    <div class="dg dg-c">${optionalAvailable('reminders') ? habits() : ''}${ads()}</div>
    ${kanban()}
  </div>`;
  }
  return `<div class="dash">${hello()}${live}${kpis()}
    <div class="dg dg-a">${decide()}${tasks() || habits()}</div>
    ${kanban()}
    <div class="dg dg-c">${week()}${optionalAvailable('reminders') ? habits() : ''}${ads()}</div>
  </div>`;
}
