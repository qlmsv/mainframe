// Pult: Входящие.
import { contactMatches, queueState } from '../context.js';
import { AuthError, api, load } from '../api.js';
import { D, hashG, optionalAvailable } from '../data.js';
import { closeDrawer, openDrawer, renderDrawer } from '../drawers/drawers.js';
import { linkify } from '../drawers/items.js';
import { cap1, clean, dayWord, esc, hm, initials, isoDay, plural, scrub, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, need, ph, skRows, stChip } from '../parts.js';
import { render } from '../render.js';
import { S } from '../state.js';
import { toast } from '../ui.js';
import { okLine, step } from './install.js';

/* ================= Входящие ================= */
// Everything people sent: Telegram chats and groups, mail, Zalo, WhatsApp, Instagram and Threads comments.
// Since 11.11 the mainframe takes them in quietly (no cards in the bot), so the feed shows all of them, newest
// first. Since 7.12.2026 the list shows no message text (who, when, where, status): it opens on a tap.
export const CH = { telegram:['Telegram', 'send'], group:['Группы', 'users'], mail:['Почта', 'inbox'], zalo:['Zalo', 'chat'], whatsapp:['WhatsApp', 'chat'], instagram:['Instagram', 'camera'], threads:['Threads', 'chat'] };
export const CHANNEL_NAMES = Object.fromEntries(Object.entries(CH).map(([k, [name]]) => [k, name]));
export const WAIT_ST = ['new', 'routed', 'error', 'forwarded', 'send_uncertain'];
export const INB_ST = { send_uncertain:['bad', 'доставка не подтверждена'], new:['wait', 'ждёт ответа'], routed:['wait', 'ждёт ответа'], error:['bad', 'ошибка'], forwarded:['wait', 'у ИИ'], done:['ok', 'ИИ сделал'], replied:['ok', 'отвечено'], ignored:['free', 'пропущено'], noted:['', ''] };
export const AUTO_MAIL = /(^|[._+-])(no-?reply|do-?not-?reply|notifications?|notify|mailer|news(letter)?|digest|marketing|promo|info|support|billing|receipts?|updates?|alerts?|hello|team|offers?|deals?)([._+-]|@)|@[^@\s]*\b(news|mail|em|email|e|mkt|marketing|info|notify|notifications?)\.[a-z]/i;
export const metaOf = (i) => { try { return typeof i.meta === 'string' ? JSON.parse(i.meta || '{}') : i.meta || {}; } catch { return {}; } };
export const isPromo = (i) => i.source === 'mail' && AUTO_MAIL.test(String(metaOf(i).email || ''));
export const inbAll = () => (Array.isArray(D.inboxAll) ? D.inboxAll : []).filter((i) => !S.gone.has(`i${i.id}`));
// Unread: not opened in the pult yet (read_at on the server, so phone and computer agree).
export const isUnread = (i) => !i.read_at && !isPromo(i) && i.status !== 'ignored';
export function inboxNew() { return convs(inbAll()).filter((c) => c.unread).length; }
export function inboxBadge() {
  const n = inboxNew(), lab = n ? `Входящие, непрочитанных ${n}` : 'Входящие';
  document.querySelectorAll('[data-nav="inbox"]').forEach((b) => {
    let c = b.querySelector('.cnt-b');
    if (!n) { c?.remove(); } else { if (!c) { c = document.createElement('span'); c.className = 'cnt-b num'; b.appendChild(c); } c.textContent = n > 99 ? '99+' : String(n); }
    b.setAttribute('aria-label', lab);
  });
}
// One row per conversation, like a messenger: a chat, a mail sender, a Threads commenter under one post.
export const convKey = (i) => i.source === 'threads' ? `threads|${i.chat_id}|${metaOf(i).post_id || ''}` : `${i.source}|${i.chat_id}`;
export function convs(list) {
  const by = new Map();
  for (const i of [...list].sort((a, b) => b.created_at - a.created_at || b.id - a.id)) {
    const k = convKey(i);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(i);
  }
  return [...by.values()].map((items) => {
    const waiting = items.filter((i) => WAIT_ST.includes(i.status));
    return { key: convKey(items[0]), items, last: items[0], waiting, open: waiting[0] || items[0], unread: items.some(isUnread) };
  });
}
// The computer shows the conversation beside the list; the phone opens it in a drawer.
const WIDE = typeof matchMedia === 'function' ? matchMedia('(min-width: 1141px)') : null;
export const paneOn = () => Boolean(WIDE?.matches) && S.route === 'inbox';
WIDE?.addEventListener?.('change', () => { if (S.route === 'inbox') { if (paneOn() && S.drawer?.type === 'msg') { S.ui.inb.sel = S.drawer.id; closeDrawer(); } render({ calm:true }); } });
const convOf = (id) => convs(inbAll()).find((c) => c.items.some((i) => String(i.id) === String(id)));
export function openMsg(id) {
  if (paneOn()) { S.ui.inb.sel = String(id); render({ calm:true }); }
  else openDrawer({ type:'msg', id });
  const c = convOf(id), ids = (c?.items || []).filter((i) => !i.read_at).map((i) => i.id);
  if (ids.length) {
    for (const i of c.items) i.read_at ||= Date.now();
    inboxBadge(); if (paneOn()) render({ calm:true });
    api('/api/inbox/read', { method:'POST', body:{ ids } }).catch(() => { /* stays read here; the server catches up on the next open */ });
  }
  return loadMsgHistory(id);
}
export function readAll() {
  for (const i of inbAll()) i.read_at ||= Date.now();
  inboxBadge(); render({ calm:true });
  return api('/api/inbox/read', { method:'POST', body:{ all:true } });
}
export const refreshMsg = () => { if (S.drawer?.type === 'msg') renderDrawer(); else if (paneOn() && S.ui.inb.sel) render({ calm:true }); };
export function inbText(i) {
  const m = metaOf(i), subj = m.subject || '';
  return clean(subj && String(i.text || '').startsWith(subj) ? String(i.text).slice(subj.length) : i.text);
}
const whoOf = (i) => { const m = metaOf(i); return i.source === 'group' || m.group ? (m.lastSender ? `${m.lastSender} в «${m.title || i.name}»` : i.name) : i.name; };
const timeOf = (at) => isoDay(at) === isoDay(Date.now()) ? hm(at) : `${dayWord(at)}, ${hm(at)}`;
// The AI's gist instead of the text (the list shows no message text since 7.12.2026).
const gistOf = (i) => i.decision && !i.decision.auto && i.decision.summary ? clean(i.decision.summary) : '';
export function inbRow(c) {
  const i = c.open, [k, lab] = INB_ST[i.status] || ['', ''], [cn, ic] = CH[i.source] || [i.source, 'chat'];
  const wait = c.waiting.length > 0, sel = paneOn() && c.items.some((x) => String(x.id) === String(S.ui.inb.sel)), gist = gistOf(i);
  const canSend = !queued(i) && wait && i.draft && !i.draftCut && ['new', 'routed', 'error'].includes(i.status);
  const canReview = !queued(i) && wait && i.draftCut && ['new', 'routed', 'error'].includes(i.status);
  const skip = c.waiting.filter((x) => !queued(x) && !['send_uncertain', 'sending'].includes(x.status)).map((x) => x.id);
  return `<div class="inb-row ${wait ? 'wait' : 'quiet'} ${c.unread ? 'fresh' : ''} ${sel ? 'sel' : ''}">
    <button class="inb-open" type="button" data-inb="${esc(i.id)}" ${sel ? 'aria-current="true"' : ''}>
      <span class="ava g-${hashG(i.name || i.chat_id)}" style="--s:36px" aria-hidden="true">${esc(initials(i.name || i.chat_id))}</span>
      <span class="grow"><span class="r1"><b class="clamp1">${c.unread ? '<span class="vh">Не прочитано. </span>' : ''}${txt(whoOf(i)) || 'Без имени'}</b><small class="num">${timeOf(c.last.created_at)}</small></span>
        ${gist ? `<span class="gist clamp1">${txt(gist)}</span>` : ''}
        <span class="r2"><span class="chip gl">${I(ic, 11)}${esc(cn)}</span>${lab ? stChip(k, lab) : ''}${c.waiting.length > 1 ? `<span class="chip gl num">${c.waiting.length} ${plural(c.waiting.length, 'сообщение', 'сообщения', 'сообщений')}</span>` : ''}</span></span>
    </button>
    ${wait && (canSend || canReview || skip.length) ? `<span class="inb-acts">${canSend ? `<button class="pill-sm" type="button" data-inbsend="${esc(i.id)}">${I('send', 13)}Отправить черновик</button>` : canReview ? `<button class="pill-sm" type="button" data-inb="${esc(i.id)}">${I('chat', 13)}Открыть черновик</button>` : ''}${skip.length ? `<button class="pill-sm" type="button" data-inbskip="${esc(skip.join(','))}">${I('x', 13)}Пропустить</button>` : ''}</span>` : ''}
  </div>`;
}
export const fresh15 = (x) => Boolean(x?.at && Date.now() - x.at < 15 * 60000);
export const waWeb = () => fresh15(D.web?.whatsapp);
export const waOn = () => D.wa?.state === 'open' || (D.wa?.linked && D.wa?.state === 'connecting') || waWeb();
export function renderInbox() {
  const u = S.ui.inb, all = inbAll();
  const base = all.filter((i) => u.promo || !isPromo(i));
  const channels = ['telegram', 'group', 'mail'];
  if (optionalAvailable('zalo') || all.some((i) => i.source === 'zalo')) channels.push('zalo');
  if (optionalAvailable('web') || all.some((i) => i.source === 'instagram')) channels.push('instagram');
  if (D.state?.threads?.enabled || all.some((i) => i.source === 'threads')) channels.push('threads');
  if (waOn() || all.some((i) => i.source === 'whatsapp')) channels.push('whatsapp');
  const current = channels.includes(u.ch) ? u.ch : 'all';
  const byCh = (ch) => convs(base.filter((i) => ch === 'all' || i.source === ch));
  const conversations = byCh(current), list = conversations.filter((c) => u.st === 'all' || queueState(c.items) === u.st), waiting = list.filter((c) => c.waiting.length), rest = list.filter((c) => !c.waiting.length);
  const unread = convs(all).filter((c) => c.unread).length, promo = all.filter(isPromo).length;
  const chip = (id, name, n) => `<button class="fp" type="button" data-inbch="${id}" aria-pressed="${current === id}">${id !== 'all' ? I((CH[id] || [0, 'chat'])[1], 13) : ''}${esc(name)}<span class="num">${n}</span></button>`;
  const feed = need(['inboxAll'], () => {
    if (!list.length) return emptyBox('inbox', 'Сообщений нет', current === 'all' ? 'Новые сообщения и комментарии появятся здесь' : 'В этом канале пока пусто');
    let day = '';
    const older = rest.slice(0, 150).map((c) => { const d = isoDay(c.last.created_at), h = d !== day ? `<div class="dayh">${cap1(dayWord(c.last.created_at))}</div>` : ''; day = d; return h + inbRow(c); }).join('');
    return `<div class="inb-list">${waiting.length ? `<div class="dayh wait-h">Ждут ответа · ${waiting.length}</div>${waiting.map(inbRow).join('')}` : `<div class="dayh">Ответа никто не ждёт</div>`}${older ? `<div class="inb-rest">${older}</div>` : ''}</div>`;
  }, skRows(8, 64));
  const waBtn = optionalAvailable('wa') && D.wa ? `<button type="button" data-wa>${I('chat', 15)}<span>${waOn() ? 'Настройки WhatsApp' : 'Подключить WhatsApp'}</span></button>` : '';
  const zlBtn = optionalAvailable('zalo') && D.zalo ? `<button type="button" data-zl>${I('chat', 15)}<span>${D.zalo.state === 'open' ? 'Настройки Zalo' : 'Подключить Zalo'}</span></button>` : '';
  const sel = paneOn() ? inbAll().find((i) => String(i.id) === String(u.sel)) : null;
  const pane = paneOn() ? `<section class="inb-pane ${sel ? 'g-blue' : 'empty-pane'}" aria-label="Переписка">${sel ? msgView(sel, 'data-inbclose') : emptyBox('chat', 'Выбери чат', 'Переписка откроется здесь')}</section>` : '';
  return `${ph('Входящие', D.inboxAll ? `${waiting.length ? `${waiting.length} ${plural(waiting.length, 'ждёт', 'ждут', 'ждут')} ответа` : 'Ответа никто не ждёт'}${unread ? ` · ${unread} ${plural(unread, 'непрочитанный', 'непрочитанных', 'непрочитанных')}` : ''}` : 'Почта, мессенджеры и комментарии в одной ленте')}
  <div class="inb-bar"><div class="filters" role="group" aria-label="Канал">${chip('all', 'Все каналы', convs(base).length)}${channels.map((ch) => chip(ch, CH[ch][0], byCh(ch).length)).join('')}</div>
    ${unread ? `<button class="pill-sm" type="button" data-inbread aria-label="Прочитать все">${I('check', 13)}<span class="lbl">Прочитать все</span></button>` : ''}
    <details class="inb-more"><summary class="ibtn sm" aria-label="Ещё">${I('dots', 16)}</summary><div class="menu">
      <button type="button" data-ign>${I('eyeoff', 15)}<span>Игнорируемые чаты${D.chats?.ignored?.length ? ` · ${D.chats.ignored.length}` : ''}</span></button>
      <button type="button" data-inbpromo aria-pressed="${u.promo}">${I('inbox', 15)}<span>${u.promo ? 'Скрыть рассылки' : `Показать рассылки · ${promo}`}</span></button>${waBtn}${zlBtn}
    </div></details></div>
  <div class="filters" role="group" aria-label="Очередь">${[['all','Все статусы'], ['needs','Нужен ответ'], ['working','В работе у ИИ'], ['done','Завершённые']].map(([id,t]) => `<button class="fp" type="button" data-inbst="${id}" aria-pressed="${u.st === id}">${t}<span class="num">${id === 'all' ? conversations.length : conversations.filter((c) => queueState(c.items) === id).length}</span></button>`).join('')}</div>
  <div class="inb-wrap ${paneOn() ? 'two' : ''}"><section class="panel inb-panel">${feed}</section>${pane}</div>`;
}
// Chats the owner ignores: nothing from them comes in. Recent chats with a switch each.
export function ignoreDrawer() {
  const c = D.chats, row = (x) => `<button class="ps-pref ign-row" type="button" role="switch" aria-checked="${x.ignored}" data-ignt="${esc(x.chat_id)}" data-on="${x.ignored ? '0' : '1'}">
      <span class="grow"><span class="ign-name">${I((CH[x.source] || [0, 'chat'])[1], 13)} ${txt(x.name) || 'Без имени'}</span></span><i aria-hidden="true"></i></button>`;
  const body = !c ? skRows(6, 44) : (() => {
    const recent = (c.recent || []).filter((x) => x.source !== 'mail');
    return `${c.ignored?.length ? `<section class="dr-s"><h3>Игнорируются · ${c.ignored.length}</h3><div class="ps-prefs">${c.ignored.map(row).join('')}</div></section>` : ''}
      <section class="dr-s"><h3>Недавние чаты</h3>${recent.length ? `<div class="ps-prefs">${recent.map(row).join('')}</div>` : '<p class="muted">Чатов с сообщениями за месяц нет</p>'}</section>`;
  })();
  return `<aside class="drawer g-blue" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('inbox', 12)}Входящие</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">Игнорируемые чаты</h2><p>Включи переключатель, и сообщения из чата перестанут приходить: ни карточек в боте, ни черновиков</p></div>
    <div class="dr-body">${body}</div>
  </aside>`;
}
export let waPoll = null;
export function waDrawer() {
  const w = D.wa || { state:'off' };
  const body = w.state === 'qr' && w.qr ? `<div class="wa-qr"><img src="${esc(w.qr)}" alt="QR-код для привязки WhatsApp" width="260" height="260"></div>
      <ol class="ps-steps">${step(1, 'Открой WhatsApp на телефоне')}${step(2, 'Настройки → Связанные устройства → Привязка устройства')}${step(3, 'Наведи камеру на этот код. Он обновляется сам')}</ol>`
    : w.state === 'open' ? `${okLine('check', `WhatsApp на связи${w.me ? `: ${esc(w.me)}` : ''}`, 'Новые сообщения складываются во «Входящие» тихо. Ответить можно прямо из пульта')}
      <button class="btn danger gap" type="button" data-wa-unlink>${I('x', 15)}Отвязать WhatsApp</button>`
    : w.state === 'connecting' ? `<div class="wa-wait">${skRows(1, 44)}<p class="muted">Подключаюсь к WhatsApp…</p></div>`
    : `<p class="ps-p">Пульт станет связанным устройством твоего WhatsApp, как WhatsApp Web. Он будет только складывать новые сообщения во «Входящие», а отвечать будет только то, что ты сам напишешь здесь.</p>
      <p class="ps-p">Это неофициальный способ: WhatsApp его не запрещает явно, но и не поддерживает. Отвязать можно в любой момент здесь или в телефоне.</p>
      ${w.error ? `<p class="down" style="font-size:12px;margin-bottom:10px">${esc(w.error)}</p>` : ''}
      <button class="btn pri" type="button" data-wa-link>${I('chat', 15)}Подключить и показать QR</button>`;
  return `<aside class="drawer g-emerald" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('chat', 12)}WhatsApp</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${w.state === 'open' ? 'WhatsApp подключён' : 'Подключить WhatsApp'}</h2><p>Сообщения во «Входящие», ответы из пульта</p></div>
    <div class="dr-body"><section class="dr-s">${body}</section></div>
  </aside>`;
}
export let zlPoll = null;
export function zaloDrawer() {
  const z = D.zalo || { state:'off' };
  const body = z.state === 'qr' && z.qr ? `<div class="wa-qr"><img src="${esc(z.qr)}" alt="QR-код для входа в Zalo" width="260" height="260"></div>
      <ol class="ps-steps">${step(1, 'Открой Zalo на телефоне')}${step(2, 'Нажми значок QR в поиске сверху')}${step(3, 'Наведи камеру на этот код и подтверди вход')}</ol>`
    : z.state === 'open' ? `${okLine('check', `Zalo на связи${z.me ? `: ${esc(z.me)}` : ''}`, 'Новые сообщения складываются во «Входящие» тихо. Ответить можно прямо из пульта. Не открывай Zalo в браузере: тогда Zalo отключит пульт')}
      <button class="btn danger gap" type="button" data-zl-unlink>${I('x', 15)}Отвязать Zalo</button>`
    : z.state === 'connecting' ? `<div class="wa-wait">${skRows(1, 44)}<p class="muted">Подключаюсь к Zalo…</p></div>`
    : `<p class="ps-p">Пульт войдёт в твой Zalo как Zalo Web, прямо на сервере, Mac для этого не нужен. Он будет только складывать новые сообщения во «Входящие», а отвечать будет только то, что ты сам напишешь здесь.</p>
      <p class="ps-p">Это неофициальный способ, Zalo его не поддерживает. Zalo Web может быть открыт только в одном месте: если открыть его в браузере, пульт отключится.</p>
      ${z.error ? `<p class="down" style="font-size:12px;margin-bottom:10px">${esc(z.error)}</p>` : ''}
      <button class="btn pri" type="button" data-zl-link>${I('chat', 15)}Подключить и показать QR</button>`;
  return `<aside class="drawer g-emerald" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('chat', 12)}Zalo</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${z.state === 'open' ? 'Zalo подключён' : 'Подключить Zalo'}</h2><p>Сообщения во «Входящие», ответы из пульта</p></div>
    <div class="dr-body"><section class="dr-s">${body}</section></div>
  </aside>`;
}
export function zlWatch() {
  clearInterval(zlPoll);
  zlPoll = setInterval(async () => {
    if (S.drawer?.type !== 'zl') { clearInterval(zlPoll); return; }
    await load(['zalo']); renderDrawer();
    if (D.zalo?.state === 'open') { clearInterval(zlPoll); toast('Zalo подключён'); render({ calm:true }); }
  }, 3000);
}
// While pairing, the status is asked every 3 seconds (the QR changes about every 20).
export function waWatch() {
  clearInterval(waPoll);
  waPoll = setInterval(async () => {
    if (S.drawer?.type !== 'wa') { clearInterval(waPoll); return; }
    await load(['wa']); renderDrawer();
    if (D.wa?.state === 'open') { clearInterval(waPoll); toast('WhatsApp подключён'); render({ calm:true }); }
  }, 3000);
}

export function msgDrawer(id) {
  const i = inbAll().find((x) => String(x.id) === String(id)) || (Array.isArray(D.inbox) ? D.inbox : []).find((x) => String(x.id) === String(id)); if (!i) return '';
  return `<aside class="drawer g-blue" role="dialog" aria-modal="true" aria-labelledby="dr-t">${msgView(i, 'data-close')}</aside>`;
}
// The message, its chat and the reply form: in the drawer, or beside the list on a computer.
export function msgView(i, closeAttr) {
  const m = metaOf(i), [cn, ic] = CH[i.source] || [i.source, 'chat'], [k, lab] = INB_ST[i.status] || ['', ''];
  const h = S.past[`inb${i.id}`];
  const hist = i.source === 'mail' ? '' : !h ? skRows(3, 40) : h.err ? `<p class="muted" style="font-size:12px">${esc(h.err)}</p>` : h.items.length ? `<div class="chat">${h.items.map((x) => `<div class="bub ${x.out ? 'me' : 'ai'}"><div>${esc(scrub(clean(x.text, true)))}</div><small class="muted">${when(x.date)}</small></div>`).join('')}</div>` : '<p class="muted" style="font-size:12px">Других сообщений нет</p>';
  const related = (D.crm?.clients || []).filter((c) => contactMatches(i, c));
  const draft = S.past[`draft${i.id}`];
  const draftBlocked = WAIT_ST.includes(i.status) && i.draftCut && !draft?.text;
  return `<div class="dr-hero">
      <div class="r1"><span class="r1l"><span class="chip">${I(ic, 12)}${esc(cn)}</span>${lab ? stChip(k, lab) : ''}</span><button class="btn sm" type="button" ${closeAttr} aria-label="К списку входящих">${I('arrowL', 16)}<span>К списку</span></button></div>
      <h2 id="dr-t">${txt(i.source === 'group' && m.title ? m.title : i.name) || 'Без имени'}</h2>
      <p>${m.email ? `${esc(m.email)} · ` : ''}${when(i.created_at)}</p>
    </div>
    <div class="dr-body">
      ${related.length ? `<section class="dr-s"><h3>${related.length === 1 ? 'Сделка в CRM' : 'Связанные сделки'}</h3>${related.map((c) => `<button type="button" class="btn sm" data-inb-deal="${esc(c.id)}" data-msg="${esc(i.id)}">${txt(c.name)} · ${txt(c.stage)}</button>`).join('')}</section>` : ''}
      ${m.subject ? `<section class="dr-s"><h3>Тема</h3><b>${txt(m.subject)}</b></section>` : ''}
      ${i.decision?.summary && !i.decision.auto ? `<section class="dr-s"><h3>Коротко</h3><p>${txt(i.decision.summary)}</p></section>` : ''}
      ${i.source === 'threads' && m.post_text ? `<section class="dr-s"><h3>Под постом</h3><p class="muted clamp2">${txt(m.post_text)}</p>${/^https:\/\//.test(m.url || '') ? `<a class="linkbtn" href="${esc(m.url)}" target="_blank" rel="noopener">Открыть в Threads</a>` : ''}</section>` : ''}
      <section class="dr-s"><h3>Сообщение</h3><div class="ask-text">${linkify(inbText(i)) || 'Без текста'}</div></section>
      ${i.source === 'mail' ? '' : `<section class="dr-s"><h3>Переписка</h3>${hist}</section>`}
      ${queued(i) ? `<section class="dr-s"><h3>Ответ в очереди</h3><button type="button" class="btn" data-cancel-reply="${Number(queued(i).id)}">Отменить отправку</button></section>` : i.status === "send_uncertain" ? `<section class="dr-s"><h3>Доставка не подтверждена</h3><p>Проверь, появился ли ответ в исходной переписке. Повторная отправка заблокирована.</p><div class="r2 wrap"><button type="button" class="btn" data-reconcile="yes" data-id="${esc(i.id)}">Ответ уже ушёл</button><button type="button" class="btn" data-reconcile="no" data-id="${esc(i.id)}">Проверил: не ушёл</button></div></section>` : `<section class="dr-s"><h3>Ответить от твоего имени</h3>
        <form class="form" data-form="reply" data-id="${esc(i.id)}"><label class="vh" for="rpm${esc(i.id)}">Ответ</label><textarea class="inp" enterkeyhint="send" id="rpm${esc(i.id)}" name="text" ${draftBlocked ? 'disabled' : `data-keep="rpm-${esc(i.id)}"`} placeholder="${i.source === 'mail' ? 'Ответ письмом, в той же цепочке' : 'Твой ответ'}" style="min-height:84px">${draft?.text ? esc(draft.text) : WAIT_ST.includes(i.status) && i.draft ? esc(i.draft) : ''}</textarea>
        <div class="r2" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" type="submit" ${draftBlocked ? 'disabled' : ''}>${I('send', 15)}Отправить</button><button class="btn" type="button" data-suggest="${esc(i.id)}" ${draft?.busy ? 'disabled' : ''}>${I('ai', 15)}${draft?.busy ? 'Пишу черновик…' : 'Черновик от ИИ'}</button>${['ignored', 'replied'].includes(i.status) ? '' : `<button class="btn" type="button" data-ignore="${esc(i.id)}">${I('x', 15)}Пропустить</button>`}${i.source === 'mail' ? '' : `<button class="btn" type="button" data-ignchat="${esc(i.chat_id)}">${I('eyeoff', 15)}Игнорировать чат</button>`}</div></form>
        ${draftBlocked ? `<p class="muted" role="status">Полный черновик ещё не загружен. <button class="btn sm" type="button" data-inb="${esc(i.id)}">Загрузить снова</button></p>` : ''}
        <small class="muted" style="display:block;margin-top:8px">Ответ уходит сразу от твоего имени${i.source === 'whatsapp' ? ' в WhatsApp' : i.source === 'zalo' ? ' в Zalo' : i.source === 'threads' ? ' публичным ответом под комментарием в Threads' : ''}.</small></section>`}
    </div>`;
}
// The list carries the first 400 characters: a long message is fetched whole when its drawer opens.
export async function loadMsgFull(id) {
  const i = inbAll().find((x) => String(x.id) === String(id)); if (!i || !(i.cut || i.draftCut)) return;
  try {
    const full = await api(`/api/inbox/${encodeURIComponent(id)}`);
    const current = inbAll().find((x) => String(x.id) === String(id));
    if (!current) return;
    Object.assign(current, full, { cut:false, draftCut:false }); refreshMsg();
  }
  catch { /* the short text stays */ }
}
export async function loadMsgHistory(id) {
  loadMsgFull(id);
  const i = inbAll().find((x) => String(x.id) === String(id)); if (!i || i.source === 'mail' || S.past[`inb${id}`]) return;
  try { const items = await api(`/api/inbox/${id}/history`); S.past[`inb${id}`] = { items: (Array.isArray(items) ? items : []).slice(-12) }; }
  catch (e) { if (e instanceof AuthError) return; S.past[`inb${id}`] = { err: e.message }; }
  refreshMsg();
}

function queued(item) { return D.pendingReplies?.find((r) => String(r.item_id) === String(item.id)); }
