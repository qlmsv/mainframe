// Pult: живые обновления.
import { headers, load } from './api.js';
import { showLogin } from './auth.js';
import { renderDrawer } from './drawers/drawers.js';
import { loadTimeline } from './drawers/project.js';
import { loadThread } from './views/chat.js';
import { ROUTES, render } from './render.js';
import { EV_KEYS, S, TEAMK } from './state.js';

/* ================= Live updates ================= */
export let evTimer = null; export const evKeys = new Set(); export let evRun = false;
export function onEvent(e) {
  if (!e || !e.type) return;
  (EV_KEYS[e.type] || []).forEach((k) => evKeys.add(k));
  if (e.type === 'run' || e.type === 'run_event' || e.type === 'gpt') evRun = true;
  clearTimeout(evTimer);
  evTimer = setTimeout(async () => {
    // Only what the open section (and an open drawer) shows is refetched.
    const DR = { mess:[...TEAMK, 'state'], notif:['notif', 'home'], wa:['wa'], zl:['zalo'], deal:['crm'], proj:['projects', 'state'], note:['memory'], post:['content'], item:['agenda', 'tasks'], meet:['meet'] };
    const dr = DR[S.drawer?.type] || [];
    const keys = [...evKeys].filter((k) => ROUTES[S.route].needs.includes(k) || dr.includes(k) || k === 'pendingReplies' || k === 'inboxAll' || k === 'notif'); evKeys.clear();
    const tlId = evRun && S.drawer?.type === 'proj' ? S.drawer.id : null, evRunChat = evRun;
    evRun = false;
    if (keys.length) { await load(keys); render({ calm:true }); if (S.drawer && S.drawer.type !== 'proj') renderDrawer(); }
    if (evRunChat && S.route === 'chat' && S.chat?.sel) loadThread(S.chat.sel);
    if (tlId) loadTimeline(tlId);
    else if (keys.includes('projects') && S.drawer?.type === 'proj') renderDrawer();
  }, 400);
}
export function stream() {
  // A streamed fetch, not EventSource: the server wants the x-mf-client header (and inside Telegram
  // the init data header) on every API call, and EventSource cannot send headers.
  (async () => {
    for (;;) {
      if (S.authShown) return; // signed out: the sign-in screen reloads the page after login
      try {
        const res = await fetch('/api/events', { headers: headers(), credentials:'same-origin' });
        if (res.status === 401 || res.status === 403) { showLogin(); return; }
        if (!res.ok) throw new Error(String(res.status));
        const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream:true });
          const parts = buf.split('\n\n'); buf = parts.pop();
          for (const p of parts) if (p.startsWith('data:')) { try { onEvent(JSON.parse(p.slice(5))); } catch { /* skip */ } }
        }
      } catch { /* reconnect */ }
      await new Promise((r) => setTimeout(r, 3000));
    }
  })();
}
