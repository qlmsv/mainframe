// Dashboard shell on live Mainframe data. No build step: native ES modules, app.js is the entry.
// Every part, in the order the single file used to run (each adds its own listeners):
import './base.js';
import './icons.js';
import './format.js';
import './state.js';
import './api.js';
import './data.js';
import './parts.js';
import './views/home.js';
import './views/deals.js';
import './views/schedule.js';
import './views/finance.js';
import './views/marketing.js';
import './views/team.js';
import './views/inbox.js';
import './views/crm.js';
import './views/system.js';
import './views/install.js';
import './views/trading.js';
import './drawers/items.js';
import './drawers/drawers.js';
import './drawers/edit.js';
import './drawers/project.js';
import './render.js';
import './notify.js';
import './live.js';
import './auth.js';
import './undo.js';
import './ui.js';
import './events.js';
import './fab.js';
import { load } from './api.js';
import { inTG, tg } from './base.js';
import { D } from './data.js';
import { backOrClose } from './drawers/drawers.js';
import { nekitFab } from './fab.js';
import { $ } from './format.js';
import { stream } from './live.js';
import { notifs } from './notify.js';
import { setRoute, topbar } from './render.js';
import { LS, S } from './state.js';
import { buildNav, setEye, toast } from './ui.js';
import { inboxBadge, markInboxSeen } from './views/inbox.js';
import { standalone, swReady } from './views/install.js';


/* ================= Start ================= */
// Telegram's Back button (and Android's back) closes an open drawer instead of the Mini App.
if (inTG) try { tg.BackButton?.onClick(() => backOrClose()); } catch { /* old client */ }
import('/spark.js').catch(() => { /* the cat is optional */ });
// iOS gives an installed web app a layout height shorter than the screen (fixed layers stop above the
// bottom), so on an iPhone home-screen app the window takes its height from the real screen size.
export function fitIOSApp() {
  if (!standalone() || !/iPhone/.test(navigator.userAgent)) return;
  const port = innerHeight >= innerWidth, a = Math.max(screen.height, screen.width), b = Math.min(screen.height, screen.width);
  document.documentElement.style.setProperty('--app-h', `${Math.max(innerHeight, port ? a : b)}px`);
  document.documentElement.classList.add('ios-app');
}
fitIOSApp();
addEventListener('resize', fitIOSApp);
// When the on-screen keyboard opens, the visible part of the screen (visualViewport) gets shorter while the
// page does not (iOS). The window is then sized and placed to that part: the input stays right above the keys.
export function fitKeyboard() {
  const vv = window.visualViewport; if (!vv) return;
  const root = document.documentElement, full = root.clientHeight;
  const open = innerWidth <= 760 && full - vv.height > 120;
  root.classList.toggle('kb-open', open);
  if (open) { root.style.setProperty('--vv-h', `${vv.height}px`); root.style.setProperty('--vv-top', `${vv.offsetTop}px`); }
  const c = open ? $('#chatBody') : null; if (c && document.activeElement?.id === 'pmsg') c.scrollTop = c.scrollHeight;
}
window.visualViewport?.addEventListener('resize', fitKeyboard);
window.visualViewport?.addEventListener('scroll', fitKeyboard);
addEventListener('focusout', () => setTimeout(fitKeyboard, 120));
addEventListener('orientationchange', () => setTimeout(fitIOSApp, 300));
buildNav();
nekitFab();
setEye(S.money, false);
setRoute(location.hash.slice(1) || 'home');
stream();
// The Входящие counter works on every page: the feed loads once at start, then with live events.
// On the first visit everything counts as already seen, so the counter starts at zero.
load(['inboxAll']).then(() => { if (!LS.get('mf_inbox_seen')) markInboxSeen(); inboxBadge(); });
load(['notif']).then(() => { if (!LS.get('mf_notif_seen')) { const top = notifs()[0]; LS.set('mf_notif_seen', String(top?.at || Date.now())); } topbar(); });
// The service worker makes the pult installable and carries push notifications (not inside Telegram).
swReady().catch(() => { /* no service workers here */ });

document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (!f.matches?.('[data-form="attribution-link"]')) return;
  e.preventDefault();
  const id = Number(new FormData(f).get('post'));
  const post = (D.crmPosts?.posts || []).find((x) => Number(x.id) === id);
  if (!post || !D.state?.postUrl) return;
  try {
    const url = new URL(D.state.postUrl);
    if (!['https:','http:'].includes(url.protocol)) throw new Error();
    url.searchParams.set('utm_source', post.network);
    url.searchParams.set('utm_medium', 'social');
    url.searchParams.set('utm_campaign', 'mf');
    url.searchParams.set('utm_content', 'p' + id);
    await navigator.clipboard.writeText(url.href);
    toast('Ссылка поста скопирована');
  } catch { toast('Не удалось скопировать ссылку', true); }
});
