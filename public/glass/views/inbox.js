// Pult: Входящие.
import { AuthError, api, load } from '../api.js';
import { D, hashG, optionalAvailable } from '../data.js';
import { renderDrawer } from '../drawers/drawers.js';
import { linkify } from '../drawers/items.js';
import { cap1, clean, dayWord, esc, hm, initials, isoDay, plural, scrub, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, need, ph, skRows, stChip } from '../parts.js';
import { render } from '../render.js';
import { LS, S } from '../state.js';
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
export const seenAt = () => Number(LS.get('mf_inbox_seen')) || 0;
export function markInboxSeen() { const top = inbAll()[0]; if (top) LS.set('mf_inbox_seen', String(top.created_at)); inboxBadge(); }
export function inboxNew() { const t = seenAt(); return inbAll().filter((i) => i.created_at > t && !isPromo(i)).length; }
export function inboxBadge() {
  const n = S.route === 'inbox' ? 0 : inboxNew(), lab = n ? `Входящие, новых ${n}` : 'Входящие';
  document.querySelectorAll('[data-nav="inbox"]').forEach((b) => {
    let c = b.querySelector('.cnt-b');
    if (!n) { c?.remove(); } else { if (!c) { c = document.createElement('span'); c.className = 'cnt-b num'; b.appendChild(c); } c.textContent = n > 99 ? '99+' : String(n); }
    b.setAttribute('aria-label', lab);
  });
}
export function inbText(i) {
  const m = metaOf(i), subj = m.subject || '';
  return clean(subj && String(i.text || '').startsWith(subj) ? String(i.text).slice(subj.length) : i.text);
}
export function inbRow(i) {
  const [k, lab] = INB_ST[i.status] || ['', ''], m = metaOf(i), [cn, ic] = CH[i.source] || [i.source, 'chat'];
  const who = i.source === 'group' || m.group ? (m.lastSender ? `${m.lastSender} в «${m.title || i.name}»` : i.name) : i.name;
  return `<button class="inb-row ${WAIT_ST.includes(i.status) ? 'wait' : ''} ${i.created_at > seenAt() ? 'fresh' : ''}" type="button" data-inb="${esc(i.id)}">
    <span class="ava g-${hashG(i.name || i.chat_id)}" style="--s:36px" aria-hidden="true">${esc(initials(i.name || i.chat_id))}</span>
    <span class="grow"><span class="r1"><b class="clamp1">${txt(who) || 'Без имени'}</b><small class="num">${hm(i.created_at)}</small></span>
      <span class="r2"><span class="chip gl">${I(ic, 11)}${esc(cn)}</span>${lab ? stChip(k, lab) : ''}</span></span>
  </button>`;
}
export const fresh15 = (x) => Boolean(x?.at && Date.now() - x.at < 15 * 60000);
export const waWeb = () => fresh15(D.web?.whatsapp);
export const igOn = () => fresh15(D.web?.instagram);
export const waOn = () => D.wa?.state === 'open' || (D.wa?.linked && D.wa?.state === 'connecting') || waWeb();
// Zalo runs on the server like WhatsApp since 6.12.2026: linked once by a QR from the pult.
export function zaloLine() {
  if (!optionalAvailable('zalo') || !D.zalo) return '';
  const z = D.zalo;
  if (z?.state === 'open') return `Zalo на связи${z.me ? ` (${esc(z.me)})` : ''}. <button class="linkbtn" type="button" data-zl>Настройки Zalo</button>`;
  return `Zalo не подключён. <button class="linkbtn" type="button" data-zl>Подключить Zalo</button>`;
}
export function renderInbox() {
  const u = S.ui.inb, all = inbAll();
  const base = all.filter((i) => u.promo || !isPromo(i));
  const channels = ['telegram', 'group', 'mail'];
  if (optionalAvailable('zalo') || all.some((i) => i.source === 'zalo')) channels.push('zalo');
  if (optionalAvailable('web') || all.some((i) => i.source === 'instagram')) channels.push('instagram');
  if (D.state?.threads?.enabled || all.some((i) => i.source === 'threads')) channels.push('threads');
  const waCanLink = optionalAvailable('wa') && Boolean(D.wa);
  const waShow = waOn() || all.some((i) => i.source === 'whatsapp');
  const current = channels.includes(u.ch) || u.ch === 'whatsapp' && waShow ? u.ch : 'all';
  const byCh = (c) => base.filter((i) => c === 'all' || i.source === c);
  const list = byCh(current).filter((i) => u.st === 'all' || (u.st === 'wait' ? WAIT_ST.includes(i.status) : u.st === 'replied' ? i.status === 'replied' : !WAIT_ST.includes(i.status)));
  const wait = all.filter((i) => WAIT_ST.includes(i.status)).length, today = all.filter((i) => isoDay(i.created_at) === isoDay(Date.now()) && !isPromo(i)).length;
  const promo = all.filter(isPromo).length;
  const chip = (id, name, n, soon) => `<button class="fp" type="button" ${soon ? 'disabled aria-disabled="true"' : `data-inbch="${id}" aria-pressed="${current === id}"`}>${id !== 'all' ? I((CH[id] || [0, 'chat'])[1], 13) : ''}${esc(name)}<span class="num">${soon ? 'скоро' : n}</span></button>`;
  const feed = need(['inboxAll'], () => {
    if (!list.length) return emptyBox('inbox', u.st === 'wait' ? 'Никто не ждёт ответа' : 'Сообщений нет', current === 'all' ? 'Новые сообщения и комментарии появятся здесь' : 'В этом канале пока пусто');
    let day = '';
    return `<div class="inb-list">${list.slice(0, 150).map((i) => { const d = isoDay(i.created_at), h = d !== day ? `<div class="dayh">${cap1(dayWord(i.created_at))}</div>` : ''; day = d; return h + inbRow(i); }).join('')}</div>`;
  }, skRows(8, 64));
  return `${ph('Входящие', D.inboxAll ? `${today} за сегодня · ${wait} ${plural(wait, 'ждёт', 'ждут', 'ждут')} ответа · рассылки ${u.promo ? 'показаны' : 'скрыты'}` : 'Почта и мессенджеры в одной ленте')}
  <div class="filters" role="group" aria-label="Канал">${chip('all', 'Все', base.length)}${channels.map((c) => chip(c, CH[c][0], byCh(c).length)).join('')}${waShow ? chip('whatsapp', 'WhatsApp', byCh('whatsapp').length) : waCanLink ? `<button class="fp fp-add" type="button" data-wa>${I('plus', 13)}Подключить WhatsApp</button>` : ''}</div>
  <div class="toolbar"><div class="seg" role="group" aria-label="Что показать">${[['all', 'Все'], ['wait', 'Ждут ответа'], ['replied', 'Отвечено']].map(([id, n]) => `<button type="button" data-inbst="${id}" aria-pressed="${u.st === id}">${n}</button>`).join('')}</div>
    <button class="pill-sm" type="button" data-ign>${I('eyeoff', 13)}Игнорируемые чаты${D.chats?.ignored?.length ? ` · ${D.chats.ignored.length}` : ''}</button>
    <div class="right"><button class="pill-sm" type="button" data-inbpromo aria-pressed="${u.promo}">${u.promo ? 'Скрыть рассылки' : `Показать рассылки · ${promo}`}</button></div></div>
  <p class="muted inb-note">Здесь собраны сообщения из подключённых каналов. ${zaloLine()} ${(() => { const l = [waWeb() && 'WhatsApp', igOn() && 'Instagram'].filter(Boolean); return l.length ? `${l.join(' и ')} читаю из Chrome на Mac, переписки не открываю.` : ''; })()} ${D.wa?.state === 'open' ? `WhatsApp на связи${D.wa?.me ? ` (${esc(D.wa.me)})` : ''}. <button class="linkbtn" type="button" data-wa>Настройки WhatsApp</button>` : ''}</p>
  <section class="panel inb-panel">${feed}</section>`;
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
  const m = metaOf(i), [cn, ic] = CH[i.source] || [i.source, 'chat'], [k, lab] = INB_ST[i.status] || ['', ''];
  const h = S.past[`inb${i.id}`];
  const hist = i.source === 'mail' ? '' : !h ? skRows(3, 40) : h.err ? `<p class="muted" style="font-size:12px">${esc(h.err)}</p>` : h.items.length ? `<div class="chat">${h.items.map((x) => `<div class="bub ${x.out ? 'me' : 'ai'}"><div>${esc(scrub(clean(x.text, true)))}</div><small class="muted">${when(x.date)}</small></div>`).join('')}</div>` : '<p class="muted" style="font-size:12px">Других сообщений нет</p>';
  const draft = S.past[`draft${i.id}`];
  return `<aside class="drawer g-blue" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="r1l"><span class="chip">${I(ic, 12)}${esc(cn)}</span>${lab ? stChip(k, lab) : ''}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(i.source === 'group' && m.title ? m.title : i.name) || 'Без имени'}</h2>
      <p>${m.email ? `${esc(m.email)} · ` : ''}${when(i.created_at)}</p>
    </div>
    <div class="dr-body">
      ${m.subject ? `<section class="dr-s"><h3>Тема</h3><b>${txt(m.subject)}</b></section>` : ''}
      ${i.decision?.summary && !i.decision.auto ? `<section class="dr-s"><h3>Коротко</h3><p>${txt(i.decision.summary)}</p></section>` : ''}
      ${i.source === 'threads' && m.post_text ? `<section class="dr-s"><h3>Под постом</h3><p class="muted clamp2">${txt(m.post_text)}</p>${/^https:\/\//.test(m.url || '') ? `<a class="linkbtn" href="${esc(m.url)}" target="_blank" rel="noopener">Открыть в Threads</a>` : ''}</section>` : ''}
      <section class="dr-s"><h3>Сообщение</h3><div class="ask-text">${linkify(inbText(i)) || 'Без текста'}</div></section>
      ${i.source === 'mail' ? '' : `<section class="dr-s"><h3>Переписка</h3>${hist}</section>`}
      ${i.status === "send_uncertain" ? `<section class="dr-s"><h3>Доставка не подтверждена</h3><p>Проверь, появился ли ответ в исходной переписке. Повторная отправка заблокирована.</p><div class="r2 wrap"><button type="button" class="btn" data-reconcile="yes" data-id="${esc(i.id)}">Ответ уже ушёл</button><button type="button" class="btn" data-reconcile="no" data-id="${esc(i.id)}">Проверил: не ушёл</button></div></section>` : `<section class="dr-s"><h3>Ответить от твоего имени</h3>
        <form class="form" data-form="reply" data-id="${esc(i.id)}"><label class="vh" for="rpm${esc(i.id)}">Ответ</label><textarea class="inp" enterkeyhint="send" id="rpm${esc(i.id)}" name="text" data-keep="rpm-${esc(i.id)}" placeholder="${i.source === 'mail' ? 'Ответ письмом, в той же цепочке' : 'Твой ответ'}" style="min-height:84px">${draft?.text ? esc(draft.text) : WAIT_ST.includes(i.status) && i.draft ? esc(i.draft) : ''}</textarea>
        <div class="r2" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" type="submit">${I('send', 15)}Отправить</button><button class="btn" type="button" data-suggest="${esc(i.id)}" ${draft?.busy ? 'disabled' : ''}>${I('ai', 15)}${draft?.busy ? 'Пишу черновик…' : 'Черновик от ИИ'}</button>${['ignored', 'replied'].includes(i.status) ? '' : `<button class="btn" type="button" data-ignore="${esc(i.id)}">${I('x', 15)}Пропустить</button>`}${i.source === 'mail' ? '' : `<button class="btn" type="button" data-ignchat="${esc(i.chat_id)}">${I('eyeoff', 15)}Игнорировать чат</button>`}</div></form>
        <small class="muted" style="display:block;margin-top:8px">Ответ уходит сразу от твоего имени${i.source === 'whatsapp' ? ' в WhatsApp' : i.source === 'zalo' ? ' в Zalo' : i.source === 'threads' ? ' публичным ответом под комментарием в Threads' : ''}.</small></section>`}
    </div>
  </aside>`;
}
// The list carries the first 400 characters: a long message is fetched whole when its drawer opens.
export async function loadMsgFull(id) {
  const i = inbAll().find((x) => String(x.id) === String(id)); if (!i || !i.cut) return;
  try { const full = await api(`/api/inbox/${id}`); Object.assign(i, full, { cut:false }); if (S.drawer?.type === 'msg' && String(S.drawer.id) === String(id)) renderDrawer(); }
  catch { /* the short text stays */ }
}
export async function loadMsgHistory(id) {
  loadMsgFull(id);
  const i = inbAll().find((x) => String(x.id) === String(id)); if (!i || i.source === 'mail' || S.past[`inb${id}`]) return;
  try { const items = await api(`/api/inbox/${id}/history`); S.past[`inb${id}`] = { items: (Array.isArray(items) ? items : []).slice(-12) }; }
  catch (e) { if (e instanceof AuthError) return; S.past[`inb${id}`] = { err: e.message }; }
  if (S.drawer?.type === 'msg') renderDrawer();
}
