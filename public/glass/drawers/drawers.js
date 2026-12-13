// Pult: открытие и закрытие панелей, панель сделки.
import { contactMatches } from '../context.js';
import { openChatList, openDecision, openThread } from '../views/chat.js';
import { markBusy } from '../api.js';
import { inTG, tg } from '../base.js';
import { CLOSED, D, G, NEG, SRC_IC, clients, stageOf, stages } from '../data.js';
import { editDrawer, newDealDrawer, stagesDrawer, whyDrawer } from './edit.js';
import { backBtn, docDrawer, itemDrawer, noteDrawer } from './items.js';
import { askDrawer, messDrawer, projDrawer } from './project.js';
import { $, dayWord, esc, money, toTs, txt, txtLines, when } from '../format.js';
import { I } from '../icons.js';
import { notifDrawer } from '../notify.js';
import { focusSel, keepInputs, restoreInputs } from '../render.js';
import { S } from '../state.js';
import { postLabel, postRef } from '../views/crm.js';
import { lostWhy, tgOf } from '../views/deals.js';
import { ignoreDrawer, msgDrawer, waDrawer, zaloDrawer } from '../views/inbox.js';
import { meetDrawer } from '../views/meeting.js';

/* ================= Drawers ================= */
// Focus goes back to the control that opened the drawer. The page may have been re-rendered meanwhile,
// so the control is remembered by its data attributes, not as a DOM node.
export let lastFocus = null;
export function openDrawer(d) {
  if (d.type === 'ask') return openDecision(d.id);
  if (d.type === 'proj') return openThread(d.id);
  if (d.type === 'mess') return openChatList();
  if (!S.drawer) { const el = document.activeElement; lastFocus = { el, sel: focusSel(el) }; }
  S.drawer = d; renderDrawer(true);
  document.body.classList.add('drawer-open');
  if (inTG) try { tg.BackButton?.show(); } catch { /* old client */ }
}
export function closeDrawer() {
  if (!S.drawer) return;
  S.drawer = null; $('#drawerHost').innerHTML = '';
  document.body.classList.remove('drawer-open');
  if (inTG) try { tg.BackButton?.hide(); } catch { /* old client */ }
  const f = lastFocus; lastFocus = null;
  const el = f?.el?.isConnected ? f.el : f?.sel ? document.querySelector(f.sel) : null;
  (el || $('#page')).focus?.({ preventScroll:true });
}
export function renderDrawer(first = false) {
  const host = $('#drawerHost');
  if (!S.drawer) { host.innerHTML = ''; return; }
  const kept = keepInputs(host);
  const d = S.drawer;
  let html;
  const R = { deal:() => dealDrawer(d.id), mess:() => messDrawer(), edit:() => editDrawer(), stages:() => stagesDrawer(), notif:() => notifDrawer(d), wa:() => waDrawer(), zl:() => zaloDrawer(), msg:() => msgDrawer(d.id), ign:() => ignoreDrawer(), ask:() => askDrawer(d.id), proj:() => projDrawer(d.id), note:() => noteDrawer(d.id), doc:() => docDrawer(d), item:() => itemDrawer(d), new:() => newDealDrawer(d.pre), why:() => whyDrawer(d.id), meet:() => meetDrawer(d.place || '') };
  try { html = (R[d.type] || R.new)(); }
  catch { html = ''; }
  if (!html) { closeDrawer(); return; }
  host.innerHTML = `<div class="scrim" data-close></div>${html}`;
  if (!first) { host.querySelector('.drawer').style.animation = 'none'; host.querySelector('.scrim').style.animation = 'none'; }
  restoreInputs(host, kept);
  markBusy(host);
  const chat = host.querySelector('#chatBody'); if (chat && (first || S.drawer.stick)) chat.scrollTop = chat.scrollHeight;
  if (first) (host.querySelector(d.focus || '[data-autofocus]') || host.querySelector('.drawer [data-close]'))?.focus();
}
// A drawer opened from a day goes back to that day; any other closes.
export function backOrClose() { if (S.drawer?.back) openDrawer(S.drawer.back); else closeDrawer(); }
export function dealDrawer(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return '';
  const s = stageOf(c.stage), g = G[clients().indexOf(c) % G.length];
  const tgUser = tgOf(c), why = NEG.includes(c.stage) ? lostWhy(c) : null;
  const messages = (D.inboxAll || []).filter((i) => contactMatches(i, c)).sort((a,b) => b.created_at - a.created_at);
  const originalMessage = messages.find((i) => String(i.id) === String(S.drawer?.originMsg));
  const sourceMessage = originalMessage || messages[0];
  const notes = [...(c.notes || [])].sort((a, b) => (toTs(b.at) || 0) - (toTs(a.at) || 0));
  return `<aside class="drawer g-${g}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero">
      <div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I(SRC_IC(c.source), 12)}${esc(s.name)}</span></span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${txt(c.name)}</h2>
      <p>${[c.company, c.contact].filter(Boolean).map(txt).join(' · ') || 'Контакт не указан'}</p>
      <div class="acts"><button class="btn" type="button" data-deal-edit="${esc(c.id)}">${I('settings', 15)}Изменить</button>${tgUser ? `<a class="btn" href="https://t.me/${encodeURIComponent(tgUser)}" target="_blank" rel="noopener">${I('send', 15)}Написать</a>` : ''}<span class="btn" style="cursor:default">${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'без суммы'}</span></div>
    </div>
    <div class="dr-body">
      ${messages.length ? `<section class="dr-s"><h3>${originalMessage ? 'Исходное сообщение' : 'Переписка контакта'}</h3><button type="button" class="btn" data-nav="inbox?msg=${esc(sourceMessage.id)}">Открыть сообщение</button></section>` : ''}
      <section class="dr-s"><h3>Этап</h3><div class="stgs" role="group" aria-label="Перенести на этап">${stages().map((x) => `<button type="button" data-stage-set="${esc(x.id)}" data-id="${esc(c.id)}" aria-pressed="${x.id === c.stage}">${esc(x.name)}</button>`).join('')}</div></section>
      ${why !== null ? `<section class="dr-s"><h3>Почему не сложилось</h3><div class="why-cur"><b>${esc(why || 'Причина не указана')}</b><button class="pill-sm" type="button" data-why-open="${esc(c.id)}">${why ? 'Изменить' : 'Указать причину'}</button></div></section>` : ''}
      <section class="dr-s"><h3>Детали</h3><div class="kv">
        <span class="k">${I('users', 14)}Контакт</span><span>${txt(c.contact) || 'не указано'}</span>
        <span class="k">${I('briefcase', 14)}Компания</span><span>${txt(c.company) || 'не указано'}</span>
        <span class="k">${I('wallet', 14)}Сумма</span><span>${c.amount ? money(Number(c.amount), c.currency || 'RUB') : 'не указано'}</span>
        <span class="k">${I(SRC_IC(c.source), 14)}Источник</span><span>${txt(c.source) || 'не указано'}</span>
        <span class="k">${I('calendar', 14)}Следующий шаг</span><span>${txt(c.next_step) || 'не указано'}${c.next_at ? `, ${dayWord(c.next_at)}` : ''}${CLOSED.includes(c.stage) ? '' : ` <button class="lnk" type="button" data-step="${esc(c.id)}">${c.next_at ? 'перенести' : 'назначить'}</button>`}</span>
        ${c.post_id ? `<span class="k">${I('link', 14)}С поста</span><span>${c.post ? postRef(c.post, esc(postLabel(c.post))) : `пост №${esc(c.post_id)}, удалён`}</span>` : ''}
        <span class="k">${I('clock', 14)}Создана</span><span>${when(c.created_at) || 'не указано'}</span>
      </div></section>
      <section class="dr-s"><h3>Заметки · ${notes.length}</h3>
        <form class="form" data-form="note" data-id="${esc(c.id)}" style="margin-bottom:14px"><label class="vh" for="noteNew">Новая заметка</label><textarea class="inp" id="noteNew" name="text" data-keep="note-${esc(c.id)}" placeholder="Что было на созвоне, о чём договорились" required maxlength="2000"></textarea><div><button class="btn pri sm" type="submit">${I('plus', 14)}Сохранить заметку</button></div></form>
        ${notes.length ? `<ul class="tl">${notes.map((n) => `<li><small>${when(n.at)}</small>${txtLines(n.text)}</li>`).join('')}</ul>` : '<p class="muted" style="font-size:12px">Заметок пока нет.</p>'}
      </section>
    </div>
  </aside>`;
}
