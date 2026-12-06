// Pult: Воронка: сделки.
import { CLOSED, D, NEG, SRC_IC, clients, dealSum, openDeals, optionalAvailable, stageOf, stages } from '../data.js';
import { clean, dayWord, esc, isoDay, money, plural, toTs, txt, when } from '../format.js';
import { I } from '../icons.js';
import { btn, emptyBox, need, ph, phPlace } from '../parts.js';
import { S } from '../state.js';
import { netName, riverHtml, rvSrc } from './crm.js';

/* ================= Сделки ================= */
// An empty column says what comes here and what to do, not just «Пусто» (audit 4.12.2026).
export const COL_EMPTY = {
  new:['inbox', 'Заявок нет', 'Заявки с сайта, из рекламы и постов появятся тут сами'],
  booking:['send', 'Не с кем договариваться', 'Перетащи сюда заявку, когда написал человеку'],
  talk:['calendar', 'Созвонов нет', 'Перетащи сюда сделку, когда созвон назначен'],
  offer:['doc', 'Предложений нет', 'Сюда после созвона, когда отправил цену'],
  thinking:['clock', 'Никто не думает', 'Сюда, если человек взял время подумать'],
  invoice:['card', 'Счетов нет', 'Сюда, когда отправил счёт'],
  won:['coins', 'Оплат пока нет', 'Сюда, когда деньги пришли'],
  lost:['check', 'Пока всё в работе', 'Сюда сделки, которые не сложились, с причиной'],
};
export const colEmpty = (s) => { const [ic, b, t] = COL_EMPTY[s.id] || COL_EMPTY[s.kind === 'won' ? 'won' : s.kind === 'lost' ? 'lost' : ''] || ['plus', 'Пусто', 'Перетащи сюда карточку'];
  return `<div class="empty"><span class="e-ic">${I(ic, 15)}</span><b>${b}</b><span>${t}</span></div>`; };
// Audit 4.12.2026 (sales): every open deal has a next step with a date, a refusal has a reason,
// a new lead shows how long it waits, and «не ответили» is a mark on the card, not a column.
export const TAG_ST = ['noanswer'];
export const DAY = 864e5;
export const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
export function ago(ts) {
  const m = Math.max(0, Math.floor((Date.now() - ts) / 6e4));
  return m < 60 ? `${m || 1} мин назад` : m < 1440 ? `${Math.floor(m / 60)} ч назад` : `${Math.floor(m / 1440)} ${plural(Math.floor(m / 1440), 'день', 'дня', 'дней')} назад`;
}
// The plain «Отказ» keeps its reason in a note («Причина отказа: …»); the other closed stages are the reason.
export const WHY_RE = /^Причина отказа:\s*(.+)/i;
export function lostWhy(c) {
  if (c.stage !== 'lost') return stageOf(c.stage).name;
  const n = (c.notes || []).map((x) => WHY_RE.exec(String(x.text || ''))).find(Boolean);
  return n ? n[1].trim() : '';
}
export function dealFlags(c) {
  const at = toTs(c.next_at), born = toTs(c.created_at), up = toTs(c.updated_at) || born || Date.now(), idle = Math.floor((Date.now() - up) / DAY);
  return { at, born, late: at && at < dayStart() ? Math.ceil((dayStart() - at) / DAY) : 0, today: Boolean(at) && isoDay(at) === isoDay(Date.now()),
    none: !at, stale: c.stage !== 'new' && idle >= 7 ? idle : 0, noans: TAG_ST.includes(c.stage) };
}
export const tgOf = (c) => (/^@?[a-z0-9_]{4,}$/i.test(String(c.contact || '').trim()) && !/^\+?\d+$/.test(c.contact) ? String(c.contact).trim().replace(/^@/, '') : null);
export const isWon = (c) => CLOSED.includes(c.stage) && !NEG.includes(c.stage);
export function dealCard(c) {
  const lost = NEG.includes(c.stage), open = !CLOSED.includes(c.stage), f = open ? dealFlags(c) : {}, why = lost ? lostWhy(c) : '', sc = stageOf(c.stage).c;
  const marks = [
    f.noans && '<span class="mk red">не ответил</span>',
    c.stage === 'new' && f.born && `<span class="mk ${Date.now() - f.born > DAY ? 'red' : 'gold'}">пришла ${ago(f.born)}</span>`,
    f.stale && `<span class="mk gold">${f.stale} ${plural(f.stale, 'день', 'дня', 'дней')} без движения</span>`,
  ].filter(Boolean).join('');
  const nx = open
    ? (c.next_step || c.next_at ? `<span class="nx${f.late ? ' late' : ''}">${I('calendar', 13)}<span class="clamp1">${txt(c.next_step || 'Следующий шаг')}${c.next_at ? `, ${dayWord(c.next_at)}` : ', без даты'}${f.late ? ', просрочено' : ''}</span></span>` : `<span class="nx none">${I('calendar', 13)}Назначь следующий шаг</span>`)
    : c.next_step ? `<span class="nx">${I('calendar', 13)}<span class="clamp1">${txt(c.next_step)}</span></span>` : '';
  return `<div class="dc" role="button" tabindex="0" draggable="true" data-deal="${esc(c.id)}" aria-label="Сделка ${esc(c.name)}, этап ${esc(stageOf(c.stage).name)}">
    <span class="r1"><b>${txt(c.name)}</b>${c.source ? `<span class="src" title="Источник: ${txt(c.source)}">${I(SRC_IC(c.source), 12)}<span class="vh">Источник: ${txt(c.source)}</span></span>` : ''}</span>
    ${c.company ? `<span class="prod">${txt(c.company)}</span>` : ''}
    ${lost ? `<span class="st dc-why${why ? '' : ' ask'}" style="color:${sc};background:color-mix(in oklab,${sc} 16%,transparent)">${esc(why || 'Причина не указана')}</span>` : ''}
    ${marks ? `<span class="mks">${marks}</span>` : ''}
    <span class="sum">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : '<span class="muted" style="font-size:12px;font-weight:500">сумма не указана</span>'}</span>
    ${nx}
    <span class="ft">${c.contact ? `<span class="clamp1">${txt(c.contact)}</span>` : '<span class="muted">без контакта</span>'}<span class="p">${when(c.updated_at || c.created_at)}</span></span>
  </div>`;
}
// Whom to write today: new leads first, then overdue steps, today's steps, deals without a step, stuck ones.
export function todayList() {
  return openDeals().map((c) => {
    const f = dealFlags(c);
    const w = c.stage === 'new' ? { p:0, t: f.born ? `новая заявка, пришла ${ago(f.born)}` : 'новая заявка', hot: !f.born || Date.now() - f.born > 2 * 36e5 }
      : f.late ? { p:1, t:`шаг просрочен на ${f.late} ${plural(f.late, 'день', 'дня', 'дней')}`, hot:true }
        : f.today ? { p:2, t:'шаг на сегодня' }
          : f.noans ? { p:3, t:'не ответил, напомнить о себе', hot:true }
            : f.none ? { p:4, t: c.next_step ? 'у шага нет даты' : 'шаг не назначен' }
              : f.stale ? { p:5, t:`${f.stale} ${plural(f.stale, 'день', 'дня', 'дней')} без движения` } : null;
    return w && { c, f, ...w };
  }).filter(Boolean).sort((a, b) => a.p - b.p || (a.f.at || 0) - (b.f.at || 0));
}
export function todayPanel() {
  const L = todayList(), next = openDeals().filter((c) => toTs(c.next_at) > Date.now()).sort((a, b) => toTs(a.next_at) - toTs(b.next_at))[0];
  const row = (x) => { const c = x.c, tg = tgOf(c); return `<div class="tw-r${x.hot ? ' urgent' : ''}">
    <button class="tw-m" type="button" data-deal="${esc(c.id)}"><span class="tw-n"><b class="clamp1">${txt(c.name)}</b><span class="tw-why">${esc(x.t)}</span></span><small class="clamp1">${esc(stageOf(c.stage).name)}${c.next_step ? ` · ${txt(c.next_step)}` : ''}</small></button>
    ${tg ? `<a class="ibtn sm" href="https://t.me/${encodeURIComponent(tg)}" target="_blank" rel="noopener" aria-label="Написать ${esc(clean(c.name))} в Telegram">${I('send', 15)}</a>` : ''}
    <button class="pill-sm tw-b" type="button" data-step="${esc(c.id)}" aria-label="${x.f.none ? 'Назначить шаг' : 'Перенести шаг'}: ${esc(clean(c.name))}">${I('calendar', 13)}<span>${x.f.none ? 'Назначить шаг' : 'Перенести'}</span></button></div>`; };
  return `<section class="panel tw" aria-labelledby="tw-h"><div class="p-h"><span class="p-ic">${I('send', 12)}</span><div><h2 id="tw-h">Кому написать сегодня${L.length ? ` · ${L.length}` : ''}</h2><div class="sub">Новые заявки, просроченные шаги и сделки без шага</div></div></div>
    ${L.length ? `<div class="tw-l">${L.map(row).join('')}</div>` : `<div class="empty"><span class="e-ic">${I('check', 15)}</span><b>Сегодня писать никому не нужно</b><span>${next ? `Следующий шаг: ${txt(clean(next.name))}, ${dayWord(next.next_at)}` : 'У всех сделок в работе есть шаг с датой'}</span></div>`}
  </section>`;
}
// Where the paying people come from: leads, in work, paid and lost per source, and one plain conclusion.
export function srcPanel() {
  const all = clients().filter((c) => c.stage !== 'dup'); if (!all.length) return '';
  const by = new Map();
  for (const c of all) { const [id, name, col] = rvSrc(c.source); if (!by.has(id)) by.set(id, { name, col, ppl: [] }); by.get(id).ppl.push(c); }
  const rows = [...by.values()].map((s) => ({ ...s, n: s.ppl.length, work: s.ppl.filter((c) => !CLOSED.includes(c.stage)).length, paid: s.ppl.filter(isWon).length, lost: s.ppl.filter((c) => NEG.includes(c.stage)) })).sort((a, b) => b.n - a.n || b.paid - a.paid);
  const top = rows[0], best = [...rows].sort((a, b) => b.paid - a.paid)[0];
  const noWhy = top.lost.filter((c) => !lostWhy(c)).length;
  const say = best?.paid ? `Платят чаще всего из источника «${best.name}»: ${best.paid} из ${best.n}.`
    : top.n >= 3 ? `${top.name}: ${top.n} ${plural(top.n, 'заявка', 'заявки', 'заявок')}, оплат пока нет${top.lost.length ? `, не сложилось ${top.lost.length}${noWhy ? ` (у ${noWhy} нет причины)` : ''}` : ''}.` : 'Оплат пока нет.';
  return `<section class="panel sp" aria-labelledby="sp-h"><div class="p-h"><span class="p-ic">${I('wallet', 12)}</span><div><h2 id="sp-h">Откуда платят</h2><div class="sub">${esc(say)}</div></div></div>
    <table class="tbl sp-t"><thead><tr><th>Откуда</th><th class="r">Заявок</th><th class="r">В работе</th><th class="r">Оплатили</th><th class="r">Не сложилось</th></tr></thead><tbody>${rows.map((s) => `<tr><td><span class="st-dot" style="--c:${s.col}"></span>${esc(s.name)}</td><td class="r num">${s.n}</td><td class="r num">${s.work || '<span class="muted">0</span>'}</td><td class="r num">${s.paid ? `<b class="ok">${s.paid}</b>` : '<span class="muted">0</span>'}</td><td class="r num">${s.lost.length || '<span class="muted">0</span>'}</td></tr>`).join('')}</tbody></table>
  </section>`;
}
export function postAttribution() {
  const rows = clients().filter((c) => c.stage !== 'dup'), posts = new Map();
  const paid = new Set(['won', 'paid', ...(D.crm?.stageList || []).filter((x) => x.kind === 'won').map((x) => x.id)]);
  for (const c of rows) {
    if (!c.post || !c.post_id) continue;
    const x = posts.get(c.post_id) || { post:c.post, leads:0, paid:0 };
    x.leads++; if (paid.has(c.stage)) x.paid++;
    posts.set(c.post_id,x);
  }
  const ranked = [...posts.values()].sort((a,b) => b.paid-a.paid || b.leads-a.leads);
  const publishable = (D.crmPosts?.posts || []).slice(0, 30);
  const tools = publishable.length && D.state?.postUrl ? `<form class="addbar gap" data-form="attribution-link"><label for="attrPost" class="vh">Опубликованный пост</label><select id="attrPost" class="inp" name="post" required><option value="">Выбери опубликованный пост</option>${publishable.map((x) => `<option value="${esc(x.id)}">${esc(netName(x.network)+' · '+(x.title || 'Пост'))}</option>`).join('')}</select><button class="btn" type="submit">Скопировать ссылку</button></form>` : '';
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('chart',12)}</span><div><h2>От публикации до оплаты</h2><div class="sub">${rows.length-ranked.reduce((n,x) => n+x.leads,0)} без подтверждённой связи с постом</div></div></div>${ranked.length ? ranked.slice(0,20).map((x) => `<div class="lrow"><span class="grow"><b>${txt(x.post.title || 'Публикация')}</b><small>${txt(netName(x.post.network))}</small></span><span class="chip">${x.leads} заявок</span><span class="chip">${x.paid} оплат</span></div>`).join('') : '<p class="muted">Пока нет связанных заявок. Для новых постов используй помеченную ссылку на форму, а для существующих сделок можно выбрать пост вручную.</p>'}${tools}</section>`;
}
export function renderDeals() {
  if (!optionalAvailable('crm')) return ph('Продажи', '') + emptyBox('deals', 'CRM не подключена', 'Воронка появится после подключения модуля.');
  const all = clients(), open = openDeals();
  const none = Boolean(D.crm) && !all.length;
  const head = phPlace(D.crm ? (none ? 'Воронка продаж: сделок пока нет' : `Воронка: ${all.length} ${plural(all.length, 'сделка', 'сделки', 'сделок')}, ${open.length} в работе`) : 'Воронка продаж', none ? '' : btn('Новая сделка', 'plus', 'data-act="new-deal"', true));
  if (none) return `${head}<div class="banner big"><span class="xi">${I('deals', 18)}</span><span><b>Сделок пока нет</b><small>Добавь первую заявку, и здесь появится доска по этапам: ${stages().filter((x) => !NEG.includes(x.id)).map((x) => esc(x.name)).join(', ')}. Помощник будет напоминать о следующем шаге.</small></span>${btn('Новая сделка', 'plus', 'data-act="new-deal"', true)}</div>`;
  const body = need(['crm'], () => {
    const st = stages();
    const banner = all.length ? '' : `<div class="banner"><span class="xi">${I('deals', 18)}</span><span><b>Сделок пока нет</b><small>Добавь первую заявку. Помощник будет напоминать о следующем шаге.</small></span>${btn('Новая сделка', 'plus', 'data-act="new-deal"', true)}</div>`;
    if (S.ui.dview === 'list') {
      if (!all.length) return banner;
      return `<div class="panel" style="padding:6px 8px;overflow-x:auto"><table class="tbl"><thead><tr><th>Клиент</th><th>Этап</th><th class="r">Сумма</th><th class="hm">Следующий шаг</th><th class="hm">Источник</th><th class="hm">Обновлено</th></tr></thead><tbody>${
        all.map((c) => { const s = stageOf(c.stage); return `<tr data-deal="${esc(c.id)}" tabindex="0"><td><b>${txt(c.name)}</b><small>${txt(c.company)}</small></td><td><span class="st" style="color:${s.c};background:color-mix(in oklab,${s.c} 16%,transparent)">${esc(s.name)}</span></td><td class="r"><b>${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</b></td><td class="hm">${txt(c.next_step)}<small>${dayWord(c.next_at)}</small></td><td class="hm">${c.source ? `<span class="who">${I(SRC_IC(c.source), 14)}${txt(c.source)}</span>` : ''}</td><td class="hm">${when(c.updated_at || c.created_at)}</td></tr>`; }).join('')
      }</tbody></table></div>`;
    }
    // «Не ответили» has no column: its deals stay in the stage before it with a red mark.
    const open = st.filter((x) => !NEG.includes(x.id) && !TAG_ST.includes(x.id));
    const host = (id) => { for (let j = st.findIndex((x) => x.id === id) - 1; j >= 0; j--) if (open.includes(st[j])) return st[j].id; return open[0]?.id; };
    const cols = [...open, { id:'lost', name:'Не сложилось', c:'#ff8d8d', group: NEG }];
    const whyCount = (ds) => { const m = new Map(); for (const c of ds) { const w = (lostWhy(c) || 'без причины').toLowerCase(); m.set(w, (m.get(w) || 0) + 1); } return [...m].map(([w, n]) => `${esc(w)} ${n}`).join(', '); };
    return `${banner}<div class="board" role="list" aria-label="Воронка по этапам" style="grid-template-columns:repeat(${cols.length},minmax(196px,1fr))">${cols.map((s) => {
      const ds = all.filter((c) => (s.group || [s.id]).includes(c.stage) || (TAG_ST.includes(c.stage) && host(c.stage) === s.id)), sm = dealSum(ds);
      return `<section class="col" role="listitem" style="--top:${s.c}" aria-label="${esc(s.name)}" data-stage="${esc(s.id)}"><div class="col-h"><div class="r1"><h3>${esc(s.name)}</h3><span class="cnt num">${ds.length}</span><button class="ibtn xs col-ed" type="button" ${s.group ? 'data-stage-list' : `data-stage-edit="${esc(s.id)}"`} aria-label="${s.group ? 'Этапы «Не сложилось»' : `Изменить этап «${esc(s.name)}»`}">${I(s.group ? 'dots' : 'settings', 13)}</button></div><small>${s.group ? (ds.length ? whyCount(ds) : 'пусто') : ds.length ? money(sm.v, sm.cur, { approx: sm.mixed }) : 'пусто'}</small></div>
      <div class="col-list">${ds.length ? ds.map(dealCard).join('') : `${colEmpty(s)}`}</div></section>`;
    }).join('')}<button class="col col-add" type="button" data-stage-add aria-label="Новый этап">${I('plus', 18)}<b>Новый этап</b><span>Добавить колонку в воронку</span></button></div>`;
  }, `<div class="board">${[...Array(5)].map(() => '<div class="sk" style="height:300px;border-radius:20px"></div>').join('')}</div>`);
  return `${head}${need(['crm'], () => `<div class="crm-top">${todayPanel()}${srcPanel()}</div>`, '<div class="crm-top"><div class="sk" style="height:260px;border-radius:24px"></div><div class="sk" style="height:260px;border-radius:24px"></div></div>')}
  <div class="toolbar"><div class="seg" role="group" aria-label="Вид"><button type="button" data-dview="board" aria-pressed="${S.ui.dview === 'board'}">Доска</button><button type="button" data-dview="list" aria-pressed="${S.ui.dview === 'list'}">Список</button></div><button class="pill-sm" type="button" data-stage-list>${I('settings', 12)}Этапы</button><div class="right legend">${['Telegram', 'Instagram', 'Сайт', 'Реклама', 'Рекомендация'].map((s) => `<span>${I(SRC_IC(s), 13)}${s}</span>`).join('')}</div></div>${body}${need(['crm'], postAttribution, '')}
  <div class="rv-after">${need(['crm'], riverHtml, '')}</div>`;
}
