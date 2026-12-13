// Pult: Школа (платная Telegram-школа, отдельная служба; данные из её базы, только чтение).
import { D } from '../data.js';
import { esc, money, plural, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, foldPanel, kc, kv, need, phPlace, skRows, stChip, tile } from '../parts.js';

const EVENTS = { new_subscription:['ok', 'новая подписка'], renewed_subscription:['ok', 'продление'], cancelled_subscription:['bad', 'отмена'] };
const SOURCES = { tribute:'Tribute', owner:'выдал ты' };
const n = (v, one, few, many) => `${Number(v) || 0} ${plural(Number(v) || 0, one, few, many)}`;
const row = (ic, title, sub, right = '') => `<div class="lrow"><span class="p-ic" style="width:30px;height:30px">${I(ic, 13)}</span><span class="grow"><b>${title}</b><small>${sub}</small></span>${right}</div>`;
const panel = (ic, title, sub, body, cnt = null) => `<section class="panel"><div class="p-h"><span class="p-ic">${I(ic, 12)}</span><div><h2>${title}</h2><div class="sub">${sub}</div></div>${cnt == null ? '' : `<div class="right"><span class="cnt num">${cnt}</span></div>`}</div>${body}</section>`;

export function renderSchool() {
  const s = D.school;
  if (s && !s.connected) return phPlace('Данные школы недоступны') + emptyBox('cap', 'Школа не подключена', 'Показатели неизвестны: база школы не найдена.');
  const t = s?.totals || {};
  const revenue = Object.entries(s?.revenue || {});
  const tiles = [
    tile({ lab:'Подписчики', ic:'users', icr:true, dark:true, val: kv(['school'], () => `<span class="num">${t.subscribers ?? '—'}</span>`), cap: kc(['school'], () => `${t.paying || 0} через Tribute${t.cancelled ? `, ${t.cancelled} ${plural(t.cancelled, 'не продлит', 'не продлят', 'не продлят')}` : ''}`) }),
    tile({ lab:'Оплаты за 30 дней', ic:'wallet', icr:true, val: kv(['school'], () => (revenue.length ? revenue.map(([cur, v]) => money(v, cur)).join(' + ') : Array.isArray(s.payments) ? 'Нет записей' : 'Нет данных')), cap: kc(['school'], () => `${n(t.newMonth, 'новая подписка', 'новые подписки', 'новых подписок')}`) }),
    tile({ lab:'Материалы', ic:'doc', icr:true, val: kv(['school'], () => `<span class="num">${t.posts ?? '—'}</span>`), cap: kc(['school'], () => `в ${n((s.rubrics || []).filter((r) => r.n).length, 'разделе', 'разделах', 'разделах')}`) }),
    tile({ lab:'Вопросы куратору', ic:'chat', icr:true, val: kv(['school'], () => `<span class="num">${t.questionsWeek ?? '—'}</span>`), cap: kc(['school'], () => `за 7 дней, всего в боте ${n(t.users, 'человек', 'человека', 'человек')}`) }),
  ].join('');

  const body = need(['school'], () => {
    if (!s.connected) return emptyBox('cap', 'Школа не найдена', 'На этом сервере нет базы школы (папка ~/ai-school/school)');
    const cancelled = (s.subscribers || []).filter((x) => x.status === 'cancelled');
    const exceptions = panel('bell', 'Требует внимания', 'Подтверждённые отмены продления', cancelled.length ? cancelled.map((x) => row('users', esc(x.who), `Продление отменено · доступ до ${when(x.until)}`)).join('') : '<p class="muted">Отмен продления в загруженных данных нет. Статусы ответов куратора и ошибок доставки API не передаёт.</p>');
    const subs = (s.subscribers || []).map((x) => row('users', esc(x.who), `${SOURCES[x.source] || txt(x.source)} · до ${when(x.until)}`, x.status === 'cancelled' ? stChip('bad', 'не продлит') : stChip('ok', 'активна'))).join('');
    const pays = (s.payments || []).map((p) => { const [k, lab] = EVENTS[p.event] || ['free', p.event];
      return row('card', esc(p.who || 'без имени'), `${when(p.at)}`, `${stChip(k, lab)}${p.amount != null && p.event !== 'cancelled_subscription' ? ` <span class="m">${money(p.amount, p.currency || 'USD')}</span>` : ''}`); }).join('');
    const qs = (s.questions || []).map((q) => row('chat', esc(q.who), `${when(q.at)} · ${txt(q.text)}`)).join('');
    const rubrics = (s.rubrics || []).map((r) => row('layers', `${esc(r.emoji)} ${esc(r.title)}`, n(r.n, 'материал', 'материала', 'материалов'))).join('');
    const posts = (s.posts || []).map((p) => row('doc', esc(p.title), `${when(p.at)}${p.free ? ' · открыт всем' : ''}`, `<span class="m num">${n(p.views, 'просмотр', 'просмотра', 'просмотров')}</span>`)).join('');
    return `${exceptions}<div class="fin-b gap">
      ${panel('users', 'Подписчики', 'У кого сейчас есть доступ', subs ? `<div class="scrollbox">${subs}</div>` : emptyBox('users', 'Подписчиков пока нет', 'Они появятся после первой оплаты в Tribute'), (s.subscribers || []).length)}
      ${panel('chat', 'Вопросы куратору', 'Последние вопросы; статус ответа не передаётся', qs ? `<div class="scrollbox">${qs}</div>` : emptyBox('chat', 'Вопросов пока нет', 'Любое сообщение подписчика боту уходит куратору'))}
    </div>
    <div class="fin-b gap">
      ${foldPanel(panel('card', 'Оплаты', 'События Tribute, последние 50; сумма сверху ограничена этой выборкой', pays ? `<div class="scrollbox">${pays}</div>` : emptyBox('card', 'Оплат пока нет', 'Tribute присылает их сюда сам')))}
      ${foldPanel(panel('doc', 'Материалы', 'Новые сверху и разделы', posts || rubrics ? `<div class="scrollbox">${posts}${rubrics}</div>` : emptyBox('doc', 'Материалов пока нет', 'Перешли пост боту школы, и он спросит раздел')))}
    </div>`;
  }, skRows(4, 60));

  const links = s?.url ? `<a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener">${I('link', 15)}Открыть школу</a>` : '';
  return `${phPlace(s ? `${txt(s.name)}${s.price ? `, ${txt(s.price)}` : ''}` : 'Платная школа в Telegram', links)}
  <section class="tiles" data-n="4" style="--n:4">${tiles}</section>${body}`;
}
