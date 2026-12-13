// Pult: колокольчик уведомлений.
import { load } from './api.js';
import { D, asked } from './data.js';
import { openDrawer, renderDrawer } from './drawers/drawers.js';
import { clean, esc, txt, when } from './format.js';
import { I } from './icons.js';
import { skRows } from './parts.js';
import { setRoute, topbar } from './render.js';
import { chatName } from './views/chat.js';
import { LS, S } from './state.js';

/* ================= Notifications (the bell) ================= */
// Everything the pult rang about in the last 7 days, plus every decision still waiting.
export const notifs = () => D.notif?.items || [];
export const notifSeen = () => Number(LS.get('mf_notif_seen')) || 0;
export const notifNew = () => notifs().filter((n) => n.at > notifSeen() && n.kind !== 'ask').length;
export const NF_IC = { ask:'help', done:'check', urgent:'bell', inbox:'inbox', lead:'flame', post:'megaphone' };
export async function openNotif() {
  openDrawer({ type:'notif', seen: notifSeen() });
  await load(['notif', 'home']);
  if (S.drawer?.type === 'notif') renderDrawer();
  const top = notifs()[0]; if (top) LS.set('mf_notif_seen', String(top.at));
  topbar();
}
export function nfAsk(a) {
  const t = clean(a.title), q0 = clean(a.question), q = (q0 && q0 !== t ? `${t ? `${t}. ` : ''}${q0}` : t || q0) || 'Открой, чтобы посмотреть вопрос';
  return `<button class="nf" type="button" data-askopen="${esc(a.id)}"><span class="nf-ic k-ask">${I('help', 15)}</span><span class="nf-t"><b>${(() => { const ap = (D.projects || []).find((p) => p.id === a.project_id); return ap ? esc(chatName(ap)) : txt(a.project || 'ИИ'); })()}</b><small>${esc(q.slice(0, 160))}</small></span><span class="nf-w">${when(a.finished_at)}</span></button>`;
}
export function nfRow(n, seen) {
  const to = String(n.url || '').split('#')[1] || 'home';
  return `<button class="nf ${n.at > seen ? 'new' : ''}" type="button" data-nfgo="${esc(to)}"><span class="nf-ic k-${esc(n.kind)}">${I(NF_IC[n.kind] || 'bell', 15)}</span><span class="nf-t"><b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}</span><span class="nf-w">${n.at > seen ? '<i class="nf-dot" aria-label="новое"></i>' : ''}${when(n.at)}</span></button>`;
}
export function notifDrawer(d) {
  const as = asked(), seen = d.seen ?? notifSeen();
  // A question still waiting is listed once, at the top.
  const list = notifs().filter((n) => !(n.kind === 'ask' && as.some((a) => String(n.url || '').includes(`ask=${a.id}&`))));
  const loading = !D.notif;
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('bell', 12)}Уведомления</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${as.length ? `Ждут твоего решения: ${as.length}` : 'Всё, о чём сообщал пульт'}</h2><p>Вопросы ИИ, заявки, сообщения и итоги задач за 7 дней. Нажми, чтобы открыть</p></div>
    <div class="dr-body">
      ${as.length ? `<section class="dr-s"><h3>Ждёт твоего решения</h3><div class="nf-l">${as.map(nfAsk).join('')}</div></section>` : ''}
      <section class="dr-s"><h3>Недавние</h3>${loading ? skRows(3, 56) : list.length ? `<div class="nf-l">${list.map((n) => nfRow(n, seen)).join('')}</div>` : '<p class="muted" style="font-size:14px">Пока ничего. Сюда попадает всё, о чём пульт присылает уведомления</p>'}</section>
    </div>
  </aside>`;
}
export const go = (s) => { if (location.hash.slice(1) === s) setRoute(s, true); else location.hash = s; };
