// Pult: Главная. Kai 7.12.2026: только цифры и то, что ждёт его. Соцсети (подписчики и просмотры),
// воронка рекламы (показы → переходы → заявки → созвоны), дела на решение и его задачи. Остальное
// живёт на своих страницах.
import { asked, D, optionalAvailable } from '../data.js';
import { clean, esc, plural, scrub, toTs } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, need, ph, tile } from '../parts.js';
import { S } from '../state.js';
import { rvSrc } from './crm.js';
import { MKT_CALLED, MKT_WAIT } from './marketing.js';
import { meetBtn, meetPanel } from './meeting.js';
import { pipelinePanel } from './pipeline.js';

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

/* ---------- Соцсети ---------- */
function socialHtml() {
  const s = D.social;
  if (!s) return S.err.social ? '' : `<section class="tiles" style="--n:2">${tile({ lab:'Подписчики', ic:'users', icr:true, val:'<span class="sk sk-line" style="display:block;width:60%;height:22px"></span>', cap:'&nbsp;' })}${tile({ lab:`Просмотры за ${DAYS} дней`, ic:'eye', icr:true, val:'<span class="sk sk-line" style="display:block;width:60%;height:22px"></span>', cap:'&nbsp;' })}</section>`;
  const nets = s.nets || [];
  const by = (k) => nets.filter((n) => n[k] != null).map((n) => `${esc(n.name)} ${nf(n[k])}`).join(' · ');
  const none = s.followers == null && s.views == null;
  const tiles = `<section class="tiles" style="--n:2">
    ${tile({ lab:'Подписчики', ic:'users', icr:true, nav:'marketing/analytics', val: big(s.followers), cap: by('followers') || 'нет данных' })}
    ${tile({ lab:`Просмотры за ${DAYS} дней`, ic:'eye', icr:true, nav:'marketing/analytics', val: big(s.views), cap: by('views') || 'нет данных' })}
  </section>`;
  return `${tiles}${none && s.missing ? `<p class="muted home-note">${I('alert', 13)} Соцсети не подключены: ${esc(s.missing)}.</p>` : ''}`;
}

/* ---------- Реклама: показы → переходы → заявки → созвоны ---------- */
function adsHtml() {
  const a = D.social?.ads, crmOn = optionalAvailable('crm'), l = D.crm && crmOn ? adLeads(D.crm.clients) : null;
  const imp = a?.impressions ?? null, clk = a?.clicks ?? null;
  const v = (n, ready) => (!ready ? '<span class="sk sk-line" style="display:block;width:50%;height:22px"></span>' : big(n));
  const tiles = [
    tile({ lab:'Показы рекламы', ic:'megaphone', icr:true, val: v(imp, D.social || S.err.social), cap: a?.filled ? `внесено дней: ${a.filled} из ${a.days}` : 'цифры ещё не внесены' }),
    tile({ lab:'Переходы', ic:'arrowR', icr:true, val: v(clk, D.social || S.err.social), cap: pct(clk, imp) ? `${pct(clk, imp)} от показов` : '&nbsp;' }),
    tile({ lab:'Заявки с рекламы', ic:'inbox', icr:true, nav:'crm', val: v(l?.ads, l || !crmOn || S.err.crm), cap: !crmOn ? 'CRM не подключена' : l ? [pct(l.ads, clk) && `${pct(l.ads, clk)} от переходов`, `всего заявок ${l.all}`].filter(Boolean).join(' · ') : '&nbsp;' }),
    tile({ lab:'Дошли до созвона', ic:'phone', icr:true, nav:'crm', val: v(l?.calls, l || !crmOn || S.err.crm), cap: l?.ads ? `${pct(l.calls, l.ads)} заявок с рекламы` : '&nbsp;' }),
  ];
  return `<div class="sec-h"><h2>Реклама за ${DAYS} дней</h2></div><section class="tiles" style="--n:4" aria-label="Воронка рекламы">${tiles.join('')}</section>`;
}

/* ---------- Ждут твоего решения ---------- */
// Вопросы сотрудников с кнопками, задачи маркетинга в колонке «ждёт тебя» и посты на одобрение.
export function decisions() {
  const rows = asked().map((a) => ({ k:'ask', id:a.id, at:toTs(a.at) || 0, t:a.question || a.title || 'Нужно твоё решение', s:a.project || 'Помощник' }));
  const mkt = D.mkt;
  for (const t of (mkt?.tasks || []).filter((x) => x.status === MKT_WAIT)) rows.push({ k:'mkt', id:t.id, at:t.updated_at || 0, t:t.title, s:`Маркетинг${t.owner ? ` · ${t.owner}` : ''}` });
  const posts = (mkt?.content?.waiting || []).length;
  if (posts) rows.push({ k:'posts', id:'posts', at:Math.max(...mkt.content.waiting.map((p) => toTs(p.updated_at) || 0)), t:`${posts} ${plural(posts, 'пост ждёт', 'поста ждут', 'постов ждут')} одобрения`, s:'Маркетинг · контент' });
  return rows.sort((a, b) => b.at - a.at);
}
function decisionsHtml() {
  const row = (r) => {
    const attr = r.k === 'ask' ? `data-askopen="${esc(r.id)}"` : `data-nav="${r.k === 'posts' ? 'marketing/content' : 'marketing'}"`;
    return `<li class="it"><button type="button" class="it-btn" ${attr}><div class="it-m"><div class="it-t">${txt(r.t, 140)}</div><div class="it-s">${esc(r.s)}</div></div><span class="it-r">${I('chevR', 14)}</span></button></li>`;
  };
  const body = need(['home'], () => {
    const rows = decisions();
    return rows.length ? `<ul class="list">${rows.slice(0, 8).map(row).join('')}</ul>${rows.length > 8 ? `<p class="muted gap">И ещё ${rows.length - 8}</p>` : ''}` : emptyBox('check', 'Решений не ждут', 'Когда сотрудникам понадобится твоё слово, вопрос появится здесь');
  });
  const n = D.home ? decisions().length : null;
  return `<section class="panel" aria-labelledby="home-dec"><div class="p-h"><span class="p-ic">${I('help', 12)}</span><div><h2 id="home-dec">Ждут твоего решения${n ? ` <span class="muted num">${n}</span>` : ''}</h2></div></div>${body}</section>`;
}

/* ---------- Мои задачи (Напоминания на Маке, читаются при открытии Главной) ---------- */
function tasksHtml() {
  if (!optionalAvailable('reminders')) return '';
  const list = D.reminders, rows = Array.isArray(list) ? list.filter((r) => !S.gone.has(`r${r.id}`)) : null;
  const row = (r) => `<li class="it"><button type="button" class="rem-ck" data-rem-done="${esc(r.id)}" aria-label="Готово: ${esc(clean(r.title))}">${I('check', 13)}</button><div class="it-m"><div class="it-t">${txt(r.title, 160)}</div>${r.list ? `<div class="it-s">${esc(r.list)}</div>` : ''}</div></li>`;
  const body = need(['reminders'], () => (rows.length ? `<ul class="list rem-l">${rows.slice(0, 12).map(row).join('')}</ul>${rows.length > 12 ? `<p class="muted gap">И ещё ${rows.length - 12}</p>` : ''}` : emptyBox('tasks', 'Задач нет', 'Напоминания без галочки появятся здесь')));
  return `<section class="panel" aria-labelledby="home-tasks"><div class="p-h"><span class="p-ic">${I('tasks', 12)}</span><div><h2 id="home-tasks">Мои задачи${rows?.length ? ` <span class="muted num">${rows.length}</span>` : ''}</h2></div></div>${body}</section>`;
}

export function renderHome() {
  const date = new Date().toLocaleDateString('ru', { weekday:'long', day:'numeric', month:'long' });
  // Идущее собрание видно сразу, итог прошлого живёт в Telegram и на странице отдела.
  const live = D.meet?.current ? meetPanel() : '';
  return `${ph('Главная', esc(date.charAt(0).toUpperCase() + date.slice(1)), meetBtn())}${live}
  ${socialHtml()}
  ${adsHtml()}
  ${pipelinePanel()}
  <div class="home-2">${decisionsHtml()}${tasksHtml()}</div>`;
}
