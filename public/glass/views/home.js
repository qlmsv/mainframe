// Pult: Главная. Kai 7.12.2026: только цифры и то, что ждёт его. Соцсети и реклама виджетами
// (views/social.js), заявки и созвоны с рекламы, дела на решение и его задачи. Остальное
// живёт на своих страницах.
import { postTarget } from '../context.js';
import { asked, D, optionalAvailable } from '../data.js';
import { clean, esc, scrub, toTs } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, need, ph, tile } from '../parts.js';
import { S } from '../state.js';
import { rvSrc } from './crm.js';
import { MKT_CALLED, MKT_WAIT } from './marketing.js';
import { meetBtn, meetPanel } from './meeting.js';
import { pipelinePanel } from './pipeline.js';
import { socialRow } from './social.js';
import { todosWidget } from './todos.js';

const DAYS = 30, DAY = 864e5;
const nf = (v) => (v == null ? '—' : Math.round(v).toLocaleString('ru'));
const pct = (a, b) => (a != null && b ? `${Math.round((a / b) * 1000) / 10}%`.replace('.', ',') : '');
const txt = (s, n = 120) => esc(scrub(clean(s).slice(0, n)));
const dash = '<span class="muted">—</span>';
const big = (v) => (v == null ? dash : `<span class="num">${nf(v)}</span>`);

/** Заявки за 30 дней: все и с рекламы; созвон = этап «Созвон назначен» и дальше (MKT_CALLED). */
export function adLeads(clients, at = Date.now()) {
  const since = at - DAYS * DAY;
  const all = (clients || []).filter((c) => c.stage !== 'dup' && (toTs(c.created_at) ?? 0) >= since);
  const ads = all.filter((c) => rvSrc(c.source)[0] === 'meta');
  return { all: all.length, ads: ads.length, calls: ads.filter((c) => MKT_CALLED.includes(c.stage)).length };
}

/* ---------- Заявки с рекламы: показы и переходы в виджете «Реклама» (views/social.js) ---------- */
function adsHtml() {
  const a = D.social?.ads, crmOn = optionalAvailable('crm'), l = D.crm && crmOn ? adLeads(D.crm.clients) : null;
  const clk = a?.clicks ?? null;
  const v = (n, ready) => (!ready ? '<span class="sk sk-line" style="display:block;width:50%;height:22px"></span>' : big(n));
  const tiles = [
    tile({ lab:'Заявки с рекламы', ic:'inbox', icr:true, nav:'crm', val: v(l?.ads, l || !crmOn || S.err.crm), cap: !crmOn ? 'CRM не подключена' : l ? [pct(l.ads, clk) && `${pct(l.ads, clk)} от переходов`, `всего заявок ${l.all}`].filter(Boolean).join(' · ') : '&nbsp;' }),
    tile({ lab:'Дошли до созвона', ic:'phone', icr:true, nav:'crm', val: v(l?.calls, l || !crmOn || S.err.crm), cap: l?.ads ? `${pct(l.calls, l.ads)} заявок с рекламы` : '&nbsp;' }),
  ];
  return `<section class="tiles" style="--n:2" aria-label="Заявки с рекламы за ${DAYS} дней">${tiles.join('')}</section>`;
}

/* ---------- Ждут твоего решения ---------- */
// Вопросы сотрудников с кнопками, задачи маркетинга в колонке «ждёт тебя» и посты на одобрение.
export function decisions() {
  const rows = asked().map((a) => ({ k:'ask', id:a.id, at:toTs(a.at) || 0, t:a.question || a.title || 'Нужно твоё решение', s:a.project || 'Помощник' }));
  const mkt = D.mkt;
  for (const t of (mkt?.tasks || []).filter((x) => x.status === MKT_WAIT)) rows.push({ k:'mkt', nav:`marketing?task=${t.id}`, id:t.id, at:t.updated_at || 0, t:t.title, s:`Маркетинг${t.owner ? ` · ${t.owner}` : ''}` });
  for (const p of mkt?.content?.waiting || []) rows.push({ k:'posts', id:p.id, nav:postTarget(p), at:toTs(p.updated_at) || 0, t:p.topic || p.text || `Публикация #${p.id}`, s:`Маркетинг · ${p.network}` });
  // The feed has no shared priority field. Only explicit urgency outranks recency.
  const urgent = (r) => /^(?:срочно|важно|urgent)(?:[!:.\s]|$)/iu.test(String(r.t || "").trim());
  return rows.sort((a, b) => Number(urgent(b)) - Number(urgent(a)) || b.at - a.at);
}
export function decisionLabel(r) {
  if (r.k === 'posts') return 'К посту';
  if (r.k === 'mkt') return 'К задаче';
  return /(?:^|\s)(?:оплатить\s+)?сч[её]т(?:[.,?!:]|\s|$)/iu.test(r.t) ? 'К счёту' : 'К вопросу';
}

export function decisionList(rows, className, row) {
  const expanded = Boolean(S.ui.allDecisions);
  const toggle = rows.length > 3 ? `<button type="button" class="decision-toggle" data-decisions aria-controls="decision-list" aria-expanded="${expanded}">${expanded ? 'Свернуть' : 'Все ' + rows.length}</button>` : '';
  return `<ul id="decision-list" class="${className} ${expanded ? 'expanded' : ''}">${rows.map(row).join('')}</ul>${toggle}`;
}
function decisionsHtml() {
  const row = (r) => {
    const attr = r.k === 'ask' ? `data-askopen="${esc(r.id)}"` : `data-nav="${esc(r.nav)}"`;
    return `<li class="it"><button type="button" class="it-btn" ${attr}><div class="it-m"><div class="it-t">${txt(r.t, 140)}</div><div class="it-s">${esc(r.s)}</div></div><span class="it-r">${decisionLabel(r)}</span></button></li>`;
  };
  const body = need(['home'], () => {
    const rows = decisions();
    return rows.length ? decisionList(rows, 'list', row) : emptyBox('check', 'Решений не ждут', 'Когда сотрудникам понадобится твоё слово, вопрос появится здесь');
  });
  const n = D.home ? decisions().length : null;
  return `<section class="panel" aria-labelledby="home-dec"><div class="p-h"><span class="p-ic">${I('help', 12)}</span><div><h2 id="home-dec">Ждут твоего решения${n ? ` <span class="muted num">${n}</span>` : ''}</h2></div></div>${body}</section>`;
}

export function renderHome() {
  const date = new Date().toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' });
  // Идущее собрание видно сразу, итог прошлого живёт в Telegram и на странице отдела.
  const live = D.meet?.current ? meetPanel() : '';
  return `${ph('Главная', esc(date.charAt(0).toUpperCase() + date.slice(1)), meetBtn())}${live}
  <div class="home-2">${decisionsHtml()}${todosWidget()}</div>
  ${pipelinePanel()}
  ${socialRow('tile')}
  ${adsHtml()}`;
}
