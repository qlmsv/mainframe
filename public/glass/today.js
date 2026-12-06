// Today's attention feed and calendar. The view model takes a single clock value and the
// dashboard's time zone so ordering, counts and the day boundary agree on every client.
const TYPES = {
  all: { label:'Все', icon:'home' },
  deal: { label:'Шаги по сделкам', icon:'deals', key:'crm', attr:'data-deal', action:'Открыть сделку' },
  inbox: { label:'Ждут ответа', icon:'chat', key:'inboxAll', attr:'data-inb', action:'Открыть переписку' },
  approval: { label:'На согласовании', icon:'help', key:'home', attr:'data-askopen', action:'Посмотреть запрос' },
  automation: { label:'Сбои', icon:'clock', key:'tasks', attr:'data-calitem', action:'Открыть задачу' },
};
const GROUPS = ['Просрочено', 'Сегодня и решения', 'Без срока'];
const CALENDAR_TYPES = {
  meet: { label:'Встречи', icon:'users', color:'#86aaff' },
  deal: { label:'Сделки', icon:'deals', color:'#f6b955' },
};
const CLOSED = new Set(['won', 'paid', 'lost', 'expensive', 'unfit', 'wrongnum', 'dup']);
const REPLY_STATES = new Set(['new', 'routed', 'error', 'send_uncertain']);
const FAILED_TASKS = new Set(['error', 'failed', 'stopped']);
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dateOnlyLabel = new Intl.DateTimeFormat('ru', { day:'numeric', month:'short', timeZone:'UTC' }).format;
const rowsOf = (v) => Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && x.id != null && x.id !== '') : [];
const ts = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Date.parse(v) : NaN;
  return Number.isFinite(n) && Number.isFinite(new Date(n).getTime()) ? n : null;
};

function dateTools(timeZone) {
  const options = { year:'numeric', month:'2-digit', day:'2-digit', timeZone };
  let calendar;
  try { calendar = new Intl.DateTimeFormat('en-CA', options); }
  catch { calendar = new Intl.DateTimeFormat('en-CA', { ...options, timeZone:'UTC' }); }
  const zone = calendar.resolvedOptions().timeZone;
  const day = (at) => {
    const parts = Object.fromEntries(calendar.formatToParts(at).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  const ru = (opts) => new Intl.DateTimeFormat('ru', { ...opts, timeZone:zone }).format;
  return {
    day,
    long: ru({ weekday:'long', day:'numeric', month:'long' }),
    short: ru({ day:'numeric', month:'short' }),
    hm: ru({ hour:'2-digit', minute:'2-digit' }),
    dateTime: ru({ day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }),
  };
}
const stageClosed = (stage, stages) => {
  if (stage === 'paid') return true;
  const kind = stages.get(stage);
  return kind ? kind === 'won' || kind === 'lost' : CLOSED.has(stage);
};
function dealDates(crm, dates) {
  const stages = new Map(rowsOf(crm?.stageList).map((s) => [s.id, s.kind]));
  return rowsOf(crm?.clients).flatMap((c) => {
    const at = ts(c.next_at);
    if (at == null || stageClosed(c.stage, stages)) return [];
    const allDay = DATE_ONLY.test(c.next_at);
    if (allDay && new Date(at).toISOString().slice(0, 10) !== c.next_at) return [];
    return [{ c, at, allDay, day: allDay ? c.next_at : dates.day(at) }];
  });
}
const textOrder = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function idOrder(a, b) {
  const left = String(a.id), right = String(b.id);
  if (/^\d+$/.test(left) && /^\d+$/.test(right)) return left.length - right.length || textOrder(left, right);
  return textOrder(left, right);
}
const byDue = (a, b) => textOrder(a.day, b.day) || Number(b.allDay) - Number(a.allDay) || a.at - b.at || idOrder(a, b);
const newest = (a, b) => (b.at ?? Number.MIN_SAFE_INTEGER) - (a.at ?? Number.MIN_SAFE_INTEGER) || idOrder(b, a);
function feedOrder(a, b) {
  if (a.group !== b.group) return a.group - b.group;
  if (a.group === 0 || a.group === 1 && a.k === 'deal' && b.k === 'deal') return byDue(a, b);
  // Today's upcoming steps stay chronological; decisions follow newest-first. Do not compare
  // a deal ascending with two other kinds descending (that produced a non-transitive order).
  if (a.group === 1 && a.k !== b.k) return a.k === 'deal' ? -1 : 1;
  return newest(a, b) || textOrder(a.k, b.k);
}
function runWhen(at, now, dates) {
  const age = (now - at) / 1000;
  if (age >= 0 && age < 60) return 'только что';
  if (age >= 60 && age < 3600) return `${Math.floor(age / 60)} мин назад`;
  if (dates.day(at) === dates.day(now)) return `сегодня в ${dates.hm(at)}`;
  const yesterday = new Date(Date.parse(dates.day(now)) - 86_400_000).toISOString().slice(0, 10);
  if (dates.day(at) === yesterday) return `вчера в ${dates.hm(at)}`;
  return dates.short(at);
}
function inboxItems(inbox, { isPromo, hiddenInbox, inboxDetail, channelNames }) {
  const seen = new Set(), out = [];
  const ranked = rowsOf(inbox).map((i) => ({ i, id:i.id, at:ts(i.created_at) })).sort(newest);
  for (const { i, id, at } of ranked) {
    const key = JSON.stringify([i.source, i.chat_id || id]);
    if (seen.has(key) || isPromo(i)) continue;
    seen.add(key); // A newer terminal row (reply, ignore, note) supersedes older waiting rows.
    if (hiddenInbox(id) || !REPLY_STATES.has(i.status) && !(i.status === 'done' && i.draft)) continue;
    out.push({ k:'inbox', id, at, group:2, title:i.name || 'Входящее сообщение',
      detail:`${channelNames[i.source] || i.source || 'Входящие'} · ${i.status === 'send_uncertain' ? 'Проверить доставку' : inboxDetail(i)}` });
  }
  return out;
}

const sourceStates = (keys, data, err) => ({
  pending: keys.filter((k) => data[k] === undefined && !err[k]),
  failed: keys.filter((k) => err[k]),
});

/** Build the whole Today view without accessing the DOM, the network, or mutable app state. */
export function buildToday({ data = {}, err = {}, now, timeZone = 'UTC', agendaEnabled = true, dealsEnabled = true,
  focus = 'all', more = false, hiddenInbox = () => false, hiddenApproval = () => false,
  isPromo = () => false, inboxDetail = (i) => i.text || '', channelNames = {} }) {
  const dates = dateTools(timeZone), today = dates.day(now), date = dates.long(now);
  const deals = dealsEnabled ? dealDates(data.crm, dates) : [];
  const items = deals.filter((x) => x.day <= today).map(({ c, at, day, allDay }) => ({
    k:'deal', id:c.id, at, day, allDay, group:day < today || !allDay && at < now ? 0 : 1,
    title:c.next_step || 'Уточнить следующий шаг',
    detail:[c.name, c.company, allDay ? dateOnlyLabel(at) : dates.dateTime(at)].filter(Boolean).join(' · '),
  }));
  for (const a of rowsOf(data.home?.asked)) if (!hiddenApproval(a.id)) items.push({
    k:'approval', id:a.id, at:ts(a.at ?? a.finished_at), group:1,
    title:a.question || a.title || a.prompt || 'Нужно твоё решение', detail:a.project || 'Помощник',
  });
  items.push(...inboxItems(data.inboxAll, { isPromo, hiddenInbox, inboxDetail, channelNames }));
  for (const t of rowsOf(data.tasks)) if (t.enabled && FAILED_TASKS.has(t.last_status)) {
    const at = ts(t.last_run_at);
    items.push({ k:'automation', id:t.id, at, group:2, title:t.name || 'Задача по расписанию',
      detail:`${t.last_status === 'stopped' ? 'Запуск прерван' : 'Последний запуск с ошибкой'}${at == null ? '' : ' · ' + runWhen(at, now, dates)}` });
  }
  items.sort(feedOrder);

  const types = Object.keys(TYPES).filter((k) => dealsEnabled || k !== 'deal');
  if (!types.includes(focus)) focus = 'all';
  const keys = types.flatMap((k) => TYPES[k].key ? [TYPES[k].key] : []);
  const attention = sourceStates(keys, data, err);
  const counts = Object.fromEntries(types.map((k) => {
    const key = TYPES[k].key;
    if (!key) return [k, attention.failed.length || attention.pending.length ? null : items.length];
    return [k, data[key] === undefined ? null : items.filter((x) => x.k === k).length];
  }));
  const matches = items.filter((x) => focus === 'all' || x.k === focus);
  const cap = more ? Infinity : focus === 'all' ? 4 : 8;
  const groups = GROUPS.map((label, i) => {
    const group = matches.filter((x) => x.group === i);
    return { label, rows:group.slice(0, cap), rest:Math.max(0, group.length - cap) };
  }).filter((g) => g.rows.length);
  const relevant = focus === 'all' ? keys : [TYPES[focus].key];
  const focusState = sourceStates(relevant, data, err);
  const empty = focusState.pending.length ? 'Загружаю дела…' : focusState.failed.length ?
    'Нет данных из части источников' : 'На сегодня здесь ничего не требует внимания';

  const calendar = sourceStates([...(agendaEnabled ? ['agenda'] : []), ...(dealsEnabled ? ['crm'] : [])], data, err);
  const meetings = agendaEnabled ? rowsOf(data.agenda?.events).flatMap((e) => {
    const at = ts(e.start);
    if (at == null || dates.day(at) !== today) return [];
    return [{ k:'meet', id:e.id, at, day:today, allDay:/^(весь\s*день|all[- ]?day)$/i.test(e.time),
      time:e.time ? String(e.time).replace('-', '–') : dates.hm(at), title:e.title || 'Встреча' }];
  }) : [];
  const schedule = [
    ...meetings,
    ...deals.filter((x) => x.day === today).map(({ c, at, day, allDay }) => ({
      k:'deal', id:c.id, at, day, allDay, time:allDay ? 'весь день' : dates.hm(at), title:c.name || 'Сделка', sub:c.next_step,
    })),
  ].sort((a, b) => byDue(a, b) || textOrder(a.k, b.k));
  return { date, attention:{ ...attention, focus, types, counts, groups, empty },
    calendar:{ ...calendar, agendaEnabled, dealsEnabled, rows:schedule.slice(0, 8), rest:Math.max(0, schedule.length - 8) },
    overdueDeals:items.filter((x) => x.k === 'deal' && x.day < today).length };
}

function warning(keys, labels, { css, lead, icon = '' }) {
  return keys.length ? `<p class="${css}">${icon}${lead}: ${keys.map((k) => labels[k]).join(', ')}. <button type="button" class="linkbtn" data-retry="${keys.join(',')}">Повторить</button></p>` : '';
}

export function renderToday(model, { icon, esc, text, emptyBox }) {
  const { date, attention, calendar } = model;
  const counts = attention.types.map((k) => {
    const t = TYPES[k];
    return `<button type="button" class="fd-filter" data-attention="${k}" aria-pressed="${k === attention.focus}"><span>${icon(t.icon, 15)}${t.label}</span><b>${attention.counts[k] ?? '—'}</b></button>`;
  }).join('');
  const row = (x) => {
    const t = TYPES[x.k], id = x.k === 'automation' ? `ai:${x.id}` : x.id;
    return `<button type="button" class="fd-row fd-${x.k}" ${t.attr}="${esc(id)}"><span class="fd-icon" aria-hidden="true">${icon(t.icon, 17)}</span><span class="fd-copy"><b>${text(x.title, 115)}</b><small>${text(x.detail, 137)}</small></span><span class="fd-action">${t.action}${icon('chevR', 14)}</span></button>`;
  };
  const groups = attention.groups.map((g) =>
    `<div class="fd-group"><h3>${g.label}</h3>${g.rows.map(row).join('')}${g.rest ? `<button type="button" class="btn fd-more" data-attention-more>Показать остальные · ${g.rest}</button>` : ''}</div>`).join('');
  const feedWarn = warning(attention.failed, Object.fromEntries(Object.values(TYPES).map((t) => [t.key, t.label.toLowerCase()])),
    { css:'fd-warning', lead:'Не удалось обновить' });
  const feedHtml = `<section class="fd" aria-labelledby="fd-title"><div class="fd-head"><div><p>ЛИЧНЫЙ ПУЛЬТ <span> / </span> ${esc(date)}</p><h1 id="fd-title">Сегодня</h1><div>Что требует твоего внимания</div></div><span class="fd-mark" aria-hidden="true">${icon('calendar', 29)}</span></div><div class="fd-filters" aria-label="Фильтр по типу дела">${counts}</div>${feedWarn}${groups || `<div class="fd-empty">${attention.empty}</div>`}</section>`;

  const calRow = (x) => {
    const t = CALENDAR_TYPES[x.k], sub = text(x.sub);
    return `<button class="cal-row" type="button" data-calitem="${x.k}:${esc(x.id)}" style="--c:${t.color}"><span class="cr-ic" aria-hidden="true">${icon(t.icon, 14)}</span><span class="cr-t num">${esc(x.time)}</span><span class="cr-b"><b class="clamp1">${text(x.title) || (x.k === 'meet' ? 'Встреча' : 'Сделка')}</b><small class="clamp1">${t.label}${sub ? ` · ${sub}` : ''}</small></span></button>`;
  };
  const calWarn = warning(calendar.failed, { agenda:'встречи', crm:'сделки' },
    { css:'muted today-warn', lead:'Не загрузилось', icon:`${icon('alert', 13)} ` });
  const calBody = calendar.rows.length ?
    `<div class="today-l">${calendar.rows.map(calRow).join('')}</div>${calendar.rest ? `<p class="muted gap">И ещё ${calendar.rest}</p>` : ''}` :
    calendar.pending.length ? `<div class="today-l" aria-label="Загружаю">${'<div class="sk" style="height:64px;border-radius:14px"></div>'.repeat(3)}</div>` :
    calendar.failed.length ? '' : emptyBox('calendar', 'Свободный день', calendar.agendaEnabled ? 'Встреч и звонков на сегодня нет' : 'По сделкам на сегодня ничего не запланировано');
  const calendarHtml = calendar.agendaEnabled || calendar.dealsEnabled ? `<section class="panel today-p" aria-labelledby="today-h"><div class="p-h"><span class="p-ic">${icon('calendar', 12)}</span><div><h2 id="today-h">Календарь на сегодня</h2><div class="sub">${esc(date.charAt(0).toUpperCase() + date.slice(1))}</div></div></div>${calBody}${calWarn}</section>` : '';
  return { feedHtml, calendarHtml };
}
