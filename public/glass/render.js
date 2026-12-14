// Pult: навигация и рендер страниц.
import { postTarget } from './context.js';
import { load, markBusy, pend } from './api.js';
import { D, asked, clients, optionalAvailable, ownerName, routeAvailable } from './data.js';
import { closeDrawer, openDrawer } from './drawers/drawers.js';
import { $, esc, initials, plural } from './format.js';
import { notifNew, openNotif } from './notify.js';
import { errBox, ph, placeOf } from './parts.js';
import { LS, OPTIONAL_FEATURES, S, TEAMK } from './state.js';
import { closeMenu, renderNavigation, toast } from './ui.js';
import { drawFlow } from './views/crm.js';
import { renderDeals } from './views/deals.js';
import { renderFinance } from './views/finance.js';
import { renderDash } from './views/dash.js';
import { renderHome } from './views/home.js';
import { inbAll, inboxBadge, openMsg, renderInbox } from './views/inbox.js';
import { pushStatus } from './views/install.js';
import { MKT, MKT_DEPT, renderMktPage } from './views/marketing.js';
import { SN_ROUTE } from './views/social-net.js';
import { renderSystem } from './views/system.js';
import { renderAI, renderMemory } from './views/team.js';
import { chatOpened, openDecision, openThread, patchChat, prepareChatRoute, renderChat, showThread } from './views/chat.js';
import { renderTrading } from './views/trading.js';

/* ================= Render ================= */
// The four places, in order, plus the pages from the avatar menu («Ещё» on the phone).
export const PLACES = {
  home:{ t:'Главная', ic:'home' },
  inbox:{ t:'Входящие', ic:'inbox' },
  marketing:{ t:'Маркетинг', ic:'megaphone', subs: MKT.map(([r, t]) => [r, t]) },
  crm:{ t:'Продажи', ic:'deals' },
  finance:{ t:'Деньги', ic:'finance', subs:[['finance', 'Доходы и расходы'], ['finance/trading', 'Трейдинг']] },
  team:{ t:'Команда', ic:'ai' },
  memory:{ t:'Память', ic:'brain' },
  system:{ t:'Система', ic:'settings' },
  chat:{ t:'Чаты', ic:'chat' },
};
export const MAIN = ['home', 'inbox', 'chat', 'marketing', 'crm', 'team', 'finance'];
// The phone bar keeps five buttons (four places and «Ещё»); the rest of the places open from «Ещё».
export const MAIN_PHONE = ['home', 'inbox', 'crm', 'chat'];
export const MENU = [['memory', 'Память', 'brain'], ['system', 'Система', 'settings']];
export const MORE_PHONE = [['team', 'Команда', 'ai'], ['marketing', 'Маркетинг', 'megaphone'], ['finance', 'Деньги', 'finance'], ...MENU];
export const goOf = (k) => PLACES[k]?.go || k;
// One renderer per place and sub-tab, with exactly the data it shows.
export const ROUTES = {
  inbox:{ t:'Входящие', r:renderInbox, needs:['inboxAll', 'wa', 'zalo', 'web', 'chats', 'crm'] },
  home:{ t:'Главная', r:() => (document.documentElement.dataset.theme ? renderDash() : renderHome()), needs:['home', 'state', 'crm', 'projects', 'team', 'meet', 'mkt', 'social', 'todos', 'pipeline'] },
  ...Object.fromEntries(MKT.map(([r, t]) => [r, { t, r: () => renderMktPage(MKT_DEPT[r]), needs:[...TEAMK, 'crm', 'memory', 'mkt', 'tasks', 'meet', ...(SN_ROUTE[r] ? [SN_ROUTE[r]] : [])] }])),
  crm:{ t:'Продажи', r:renderDeals, needs:['crm', 'inboxAll'] },
  finance:{ t:'Доходы и расходы', r:renderFinance, needs:['finance', 'meet', ...TEAMK] },
  'finance/trading':{ t:'Трейдинг', r:renderTrading, needs:['trading', ...TEAMK] },
  memory:{ t:'Память', r:renderMemory, needs:['memory'] },
  system:{ t:'Система', r:renderSystem, needs:['state', 'log', 'sessions', 'outbox', 'birthdays'], after:() => pushStatus() },
  team:{ t:'Сотрудники', r:renderAI, needs:[...TEAMK, 'worklog', 'state', 'tasks'] },
  // Новый чат (views/chat.js): живые обновления перерисовывают только изменившееся (patch).
  chat:{ t:'Чаты', r:renderChat, patch:patchChat, needs:[...TEAMK, 'state'], after:() => chatOpened() },
};
// Old addresses from the first version keep working.
export const REDIRECT = { app:'system', deals:'crm', clients:'crm', 'crm/clients':'crm', 'crm/messages':'inbox', 'crm/tasks':'home', 'crm/calendar':'home', projects:'team', 'team/projects':'team', todos:'home', calendar:'home', tasks:'home', 'tasks/calendar':'home', ai:'team', reports:'home', people:'inbox', messages:'inbox', growth:'home', 'marketing/factory':'marketing', 'marketing/smm':'marketing', 'marketing/studio':'marketing', 'marketing/plan':'marketing', 'marketing/ads':'marketing/analytics', 'marketing/growth':'marketing/analytics', 'marketing/crm':'marketing/analytics', 'marketing/product':'marketing', 'marketing/video':'marketing/shorts', more:'home' };
// A focused control, found again after a re-render by its data attributes.
export const FOCUS_ATTR = /^(id|data-(deal|proj|nav|act|ask|choice|hero|stage-set|id|day|cf|dview|mtype|note|recall|retry|todo|ignore|publish|stop|past|tl|close|expand|form|task-for|post|plan|unplan|net|pst|idea-use|idea-drop|calitem|calday|calnav|calview|calmonth|layer|qadd|back|todo-done|rem-done|menu|pref|push-rm|askopen|lead|lead-deal|post-raw|inb|inbch|inbst|inbpromo|inbread|inbsend|inbskip|inbclose|ign|ignt|ignchat|suggest|wa|wa-link|wa-unlink|mknet|mkday|mkt-take|mkt-topost|mkt-toscript|mkt-post|mkt-vid|mkt-mv))$/;
export function focusSel(el) {
  if (!el || el === document.body || el.id === 'page') return null;
  const a = [...el.attributes].filter((x) => FOCUS_ATTR.test(x.name));
  return a.length ? `${el.tagName.toLowerCase()}${a.map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('')}` : null;
}
// Where an element sits under root (child indexes), to find its twin in freshly rendered HTML.
export const pathOf = (el, root) => { const p = []; for (; el && el !== root; el = el.parentElement) p.unshift([...el.parentElement.children].indexOf(el)); return p; };
export const atPath = (p, root) => p.reduce((n, i) => n?.children[i], root);
// Everything a re-render must not lose: input values, caret and focus (by data-keep), the focused
// button, scroll inside lists and boards, and which folds are open.
export function keepInputs(root) {
  const out = { inputs:{}, scroll:[], folds:[], focus:null };
  root.querySelectorAll('[data-keep]').forEach((el) => { out.inputs[el.dataset.keep] = { v: el.value, f: el === document.activeElement, s: el.selectionStart, e: el.selectionEnd }; });
  root.querySelectorAll('*').forEach((el) => { if (el.scrollTop || el.scrollLeft) out.scroll.push([pathOf(el, root), el.className, el.scrollTop, el.scrollLeft]); });
  root.querySelectorAll('details').forEach((el) => out.folds.push([pathOf(el, root), el.open]));
  const a = document.activeElement;
  if (a && root.contains(a) && !a.dataset.keep) out.focus = focusSel(a);
  return out;
}
export function restoreInputs(root, kept) {
  root.querySelectorAll('[data-keep]').forEach((el) => {
    const k = kept.inputs[el.dataset.keep]; if (!k) return;
    // The chat draft is owned by its thread state; a saved list snapshot may be older.
    if (el.id !== 'c2msg') el.value = k.v;
    if (k.f) { el.focus({ preventScroll:true }); try { el.setSelectionRange(k.s, k.e); } catch { /* number inputs */ } }
  });
  for (const [p, open] of kept.folds) { const el = atPath(p, root); if (el?.tagName === 'DETAILS') el.open = open; }
  for (const [p, cls, t, l] of kept.scroll) { const el = atPath(p, root); if (el && el.className === cls) { el.scrollTop = t; el.scrollLeft = l; } }
  if (kept.focus) { try { root.querySelector(kept.focus)?.focus({ preventScroll:true }); } catch { /* selector from odd data */ } }
}
// Long how-it-works lines (audit 4.12.2026): shown on a page's first visit on this device, then hidden;
// the «?» where they were brings them back.
export const hintSeen = new Set((LS.get('mf_hints') || '').split(',').filter(Boolean));
export let hintFirst = null;
export const hintsOn = () => S.ui.hintsBy?.[S.route] ?? hintFirst === S.route;
export const hint = (t) => `<div class="sub hint"><button class="hint-q" type="button" data-hint aria-expanded="${hintsOn()}" aria-label="${hintsOn() ? 'Спрятать пояснение' : 'Как это работает'}">?</button><span class="hint-t">${t}</span></div>`;
export function renderPendingReplies() {
  const panel = $('#pendingReplies');
  if (!panel) return;
  const rows = S.data.pendingReplies || [];
  const html = rows.map((r) => `<div class="undo on"><span>В очереди · ${esc(r.name || 'Ответ №' + r.item_id)}</span><button type="button" data-cancel-reply="${Number(r.id)}">Отменить</button></div>`).join('');
  if (panel.innerHTML !== html) panel.innerHTML = html;
  markBusy(panel);
}
export function render({ calm = false } = {}) {
  renderPendingReplies();
  if (!hintSeen.has(S.route)) { hintSeen.add(S.route); LS.set('mf_hints', [...hintSeen].join(',')); hintFirst = S.route; }
  document.body.classList.toggle('r-chat', S.route === 'chat');
  if (calm && ROUTES[S.route].patch?.()) { topbar(); return; }
  const page = $('#page'), sc = $('#scroll'), top = sc.scrollTop;
  // A calm re-render keeps what the old DOM had; a section switch starts clean.
  const kept = calm ? keepInputs(page) : { inputs:{}, scroll:[], folds:[], focus:null };
  page.classList.toggle('calm', calm && S.route !== 'chat');
  page.classList.toggle('hints-off', !hintsOn());
  // A surprise in the data must not leave a blank page: the section shows its error state instead.
  try { page.innerHTML = ROUTES[S.route].r(); }
  catch { page.innerHTML = `${ph(PLACES[placeOf(S.route)].t, '')}${errBox(ROUTES[S.route].needs, 'Не получилось показать раздел')}`; }
  restoreInputs(page, kept);
  // Reveal the current subsection without moving the vertical reading position.
  if (!calm) for (const tab of page.querySelectorAll('.subs [aria-current="page"]')) {
    const nav = tab.parentElement;
    if (nav.scrollWidth > nav.clientWidth) {
      const offset = tab.getBoundingClientRect().left - nav.getBoundingClientRect().left;
      nav.scrollLeft += offset - (nav.clientWidth - tab.offsetWidth) / 2;
    }
  }
  markBusy(page);
  if (calm) sc.scrollTop = top;
  topbar();
  if (document.querySelector('.fl-board')) requestAnimationFrame(drawFlow);
}
export function topbar() {
  $('#nkFab')?.classList.toggle('has', asked().length > 0);
  const n = asked().length, f = notifNew(), bell = $('#bell');
  bell.classList.toggle('has', n + f > 0);
  const why = [n ? `${n} ${plural(n, 'вопрос ждёт', 'вопроса ждут', 'вопросов ждут')} тебя` : '', f ? `новых ${f}` : ''].filter(Boolean).join(', ');
  bell.setAttribute('aria-label', why ? `Уведомления: ${why}` : 'Уведомления');
  bell.title = bell.getAttribute('aria-label');
  $('#ownerName').textContent = ownerName();
  $('#user .ava').textContent = initials(ownerName())[0];
  renderNavigation();
  // The installed app's icon shows how many decisions wait.
  inboxBadge();
  if (D.home && navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
export function routeOf(h) {
  h = String(h || '').replace(/^#/, '');
  try { h = decodeURIComponent(h); } catch { /* odd hash */ }
  return REDIRECT[h] || (ROUTES[h] ? h : 'home');
}
// Which nav buttons light up: the place pill and rail icon, the phone tab (or «Ещё»), the menu item.
export function markNav() {
  const s = S.route, pl = placeOf(s);
  document.querySelectorAll('#tabs [data-nav], #rail [data-nav], #tabbar [data-nav], #menu [data-nav]').forEach((b) => {
    if (placeOf(b.dataset.nav) === pl) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  // «⋯» lights up when the open page lives in its list.
  const cur = (b, on) => (b ? (on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')) : null);
  cur($('#tabbar [data-menu]'), !MAIN_PHONE.filter(routeAvailable).includes(pl));
  cur($('#user[data-menu]'), MENU.some(([k]) => k === pl));
}
export const routeSnapshots = new Map();
let routeToken = 0;
export function setRoute(h, focus) {
  const [base, qs] = String(h || '').split('?');
  const want = new URLSearchParams(qs || '');
  const s = routeOf(base);
  const address = s + (want.size ? `?${want}` : '');
  if (S.address && S.address !== address) routeSnapshots.set(S.address, { ui:structuredClone(S.ui), kept:keepInputs($('#page')), top:$('#scroll').scrollTop, drawer:S.drawer ? { ...S.drawer } : null });
  const saved = S.address !== address ? routeSnapshots.get(address) : null;
  if (saved) S.ui = structuredClone(saved.ui);
  S.address = address;
  const token = ++routeToken;
  if (location.hash.slice(1) !== address && (h || location.hash)) history.replaceState(history.state, '', `#${address}`);
  S.ui.focusPost = null; S.ui.focusTask = null;
  if (s === 'crm' && (want.has('from') || want.has('source') || want.has('stage'))) S.ui.crmFilter = { from:want.get('from'), to:want.get('to'), sources:want.getAll('source'), stage:want.get('stage') };

  const changed = s !== S.route;
  S.route = s;
  if (s === 'chat') prepareChatRoute(want);
  closeDrawer(); closeMenu();
  render();
  const page = $('#page');
  if (changed) { page.classList.remove('in'); void page.offsetWidth; page.classList.add('in'); }
  markNav();
  if (saved) { restoreInputs(page, saved.kept); $('#scroll').scrollTop = saved.top; if (saved.drawer) openDrawer(saved.drawer); }
  else $('#scroll').scrollTop = 0;
  const pl = PLACES[placeOf(s)];
  document.title = `${PLACES[placeOf(s)].subs && ROUTES[s].t !== pl.t ? `${ROUTES[s].t} · ` : ''}${pl.t} · Пульт`;
  if (focus) page.focus({ preventScroll:true });
  const needs = ROUTES[s].needs.filter((k) => k !== 'state');
  const metadata = D.state ? Promise.resolve() : pend.state && S.busy.state ? pend.state : load(['state']);
  const refresh = () => { if (!S.authShown && token === routeToken) render({ calm:true }); };
  // The Mac calendar may take longer than the core feed; don't hold all of Home behind it.
  const optional = needs.filter((k) => OPTIONAL_FEATURES[k]);
  metadata.then(refresh);
  Promise.all([metadata, load(needs.filter((k) => !OPTIONAL_FEATURES[k]))]).then(() => {
    if (!S.authShown && token === routeToken) { refresh(); if (!saved || s !== 'chat') ROUTES[s].after?.(); }
  });
  for (const k of optional) metadata.then(() => S.authShown || token !== routeToken ? null : load([k])).then(refresh);
  if (want.size) metadata.then(() => token === routeToken ? deepOpen(want, token) : null).catch(() => { if (token === routeToken) toast('Не удалось открыть объект. Попробуй ещё раз', true); });
}
// What a notification is about opens on top of its section; if it is gone, the section stays and says so.
export async function deepOpen(q, token = routeToken) {
  const active = () => token === routeToken;
  const id = (k) => q.get(k);
  if (q.has('post') || q.has('task')) {
    await load(['mkt']); if (!active()) return;
    if (q.has('post')) {
      const c = D.mkt?.content || {}, rows = [...(c.posts || []), ...(c.waiting || []), ...(D.mkt?.overview?.launches || [])];
      const post = rows.find((p) => String(p.id) === id('post'));
      if (!post) return toast('Публикация недоступна в текущей выборке');
      const target = postTarget(post);
      if (S.address !== target) { history.replaceState(history.state, '', `#${target}`); return setRoute(target); }
      S.ui.focusPost = post.id;
    } else {
      const task = (D.mkt?.tasks || []).find((t) => String(t.id) === id('task'));
      if (!task) return toast('Эта задача больше недоступна');
      S.ui.focusTask = task.id;
    }
    render({ calm:true }); return;
  }
  if (q.has('notif')) return openNotif();
  if (q.has('msg')) {
    await load(['inboxAll']); if (!active()) return;
    if (inbAll().some((x) => String(x.id) === id('msg'))) return openMsg(id('msg'));
    return toast('Этого сообщения уже нет во «Входящих»');
  }
  if (q.has('ask')) {
    await load(['home', 'projects']); if (!active()) return;
    const a = asked().find((x) => String(x.id) === id('ask'));
    if (a || q.has('proj')) return openDecision(id('ask'), { projectId:id('proj'), replace:true });
    if (!q.has('proj')) return toast('На этот вопрос уже ответили');
  }
  if (q.has('proj')) {
    await load(['projects', 'state']); if (!active()) return;
    if ((D.projects || []).some((x) => x.id === Number(id('proj')))) {
      if (S.route === 'chat') return showThread(id('proj'), { runId:id('run'), returnTo:id('from') });
      return openThread(id('proj'), { runId:id('run'), replace:true });
    }
    return toast('Этого сотрудника больше нет');
  }
  if (q.has('deal')) {
    await load(['crm']); if (!active()) return;
    if (!optionalAvailable('crm')) return toast('CRM не подключена');
    if (clients().some((x) => String(x.id) === id('deal'))) return openDrawer({ type:'deal', id:id('deal') });
    return toast('Этой сделки уже нет в CRM');
  }
}
