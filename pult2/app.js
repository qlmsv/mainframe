import {
  $,
  s,
  d,
  I,
  icon,
  btn,
  empty,
  clearHandlers,
  notice,
  request,
  offline,
  back,
  row,
  group,
  find,
} from './core.js';
import { subscribe } from './transport.js';
import { today, notifications, chatLink } from './today.js';
import { chat, inbox, timeline, syncComposer } from './chat.js';
import { views } from './business.js';
import { extra, init } from './operations.js';
import { lookup } from './search.js';
const nav = {
  lookup: ['Поиск', 'search'],
  home: ['Сегодня', 'home'],
  inbox: ['Входящие', 'inbox'],
  chat: ['Чаты', 'chat'],
  crm: ['Продажи', 'deals'],
  marketing: ['Маркетинг', 'megaphone'],
  finance: ['Деньги', 'finance'],
  team: ['Команда', 'users'],
  memory: ['Память', 'brain'],
  system: ['Система', 'settings'],
  profile: ['Профиль', 'clients'],
  more: ['Ещё', 'grid'],
  bell: ['Уведомления', 'bell'],
};
const screens = {
  lookup,
  home: today,
  inbox,
  chat,
  bell: notifications,
  ...views,
  ...extra,
  more: () =>
    '<div class="content scroll">' +
    group(
      'Разделы',
      secondary()
        .map((k) => row(nav[k][0], '', k, I(nav[k][1])))
        .join(''),
    ) +
    '</div>',
};
const paths = {
  finance: 'finance',
  trading: 'trading',
  social: 'social',
  pipeline: 'pipeline',
  crmPosts: 'crm/posts',
  home: 'home',
  state: 'state',
  projects: 'projects',
  team: 'team',
  crm: 'crm',
  inbox: 'inbox?filter=all&limit=300&lite=1',
  mkt: 'mkt',
  todos: 'todos',
  meet: 'meetings',
  notif: 'push/feed',
};
const needs = {
  lookup: ['crm', 'mkt'],
  home: ['crm', 'mkt', 'todos', 'meet'],
  inbox: ['crm', 'inbox'],
  crm: ['crm', 'crmPosts', 'inbox'],
  marketing: ['mkt', 'social', 'pipeline', 'crm'],
  finance: ['finance'],
  bell: ['notif'],
};
init(paths, needs, screens);
const main = ['home', 'inbox', 'chat', 'crm'];
const available = (k) => screens[k] && d.state?.dashboard?.features?.[k] !== false;
const secondary = () =>
  Object.keys(nav).filter((k) => available(k) && !main.includes(k) && !['more', 'bell', 'lookup'].includes(k));
const aliases = {
  'crm/tasks': 'home',
  'crm/calendar': 'home',
  'team/projects': 'team',
  'tasks/calendar': 'home',
  growth: 'home',
  messages: 'inbox',
  people: 'inbox',
  deals: 'crm',
  clients: 'crm',
  'crm/messages': 'inbox',
  'crm/clients': 'crm',
  projects: 'team',
  ai: 'team',
  app: 'system',
  tasks: 'home',
  todos: 'home',
  calendar: 'home',
  reports: 'home',
};
const marks = new Map();

s.ticket = 0;
function remember() {
  const m = {};
  document.querySelectorAll('.scroll').forEach((el, i) => {
    m[i] = [el.scrollTop, el.scrollLeft];
  });
  m.filters = { ...s.filters };
  m.folds = [...document.querySelectorAll('details[open] summary')].map((el) => el.textContent);
  marks.set(s.addr, m);
  return m;
}
function route(raw) {
  const [path, query] = raw.split('?'),
    q = new URLSearchParams(query);
  let key = Object.hasOwn(aliases, path) ? aliases[path] : path.split('/')[0] || 'home';
  if (key === 'school') return { key, path, q };
  if (q.has('notif')) return { key: 'bell', path: 'bell', q: new URLSearchParams() };
  if (q.has('ask')) {
    const a = find(d.home?.asked, q.get('ask'));
    if (a) return route(chatLink(a));
    if (!q.has('proj')) return { key: 'answered', path, q };
    q.set('run', q.get('ask'));
    q.delete('ask');
  }
  if (q.has('proj')) key = 'chat';
  else if (q.has('msg')) key = 'inbox';
  else if (q.has('deal')) key = 'crm';
  else if (q.has('post') || q.has('task')) key = 'marketing';
  return { key, path, q };
}
const root = () => location.hash.slice(1) || 'home';
function enter(address, replace = false, from = s.addr) {
  remember();
  history[replace ? 'replaceState' : 'pushState']({ from }, '', '#' + address);
  s.chatMenu = false;
  s.forward = null;
  load();
}
s.go = (address) => {
  if (address !== root()) enter(address);
};
s.back = () => {
  if (history.state?.from) history.back();
  else
    enter(
      s.page.q.get('from') === 'home'
        ? 'home'
        : s.page.key === 'chat'
          ? 'chat'
          : s.page.key === 'inbox'
            ? 'inbox'
            : 'home',
      true,
      null,
    );
};
window.addEventListener('popstate', () => {
  remember();
  s.chatMenu = false;
  s.forward = null;
  load();
});
window.addEventListener('hashchange', () => {
  if (s.addr !== root()) load();
});
function viewport() {
  const v = window.visualViewport;
  const zoom = v?.scale > 1.05;
  const height = v && !zoom ? Math.min(v.height, innerHeight) : innerHeight;
  document.documentElement.style.setProperty('--vh', height + 'px');
  document.documentElement.style.setProperty('--pan', (v && !zoom ? v.offsetTop : 0) + 'px');
  document.body.classList.toggle('typing', innerHeight - height > 110);
}
for (const target of [window, window.visualViewport])
  for (const event of ['resize', 'scroll']) target?.addEventListener(event, viewport);
function draw(reset = false, first = false) {
  const { key, q, path } = s.page;
  const pos = first ? marks.get(s.addr) : remember();
  if (first) s.filters = { ...pos?.filters };
  const end = $('#feed')?.dataset.end === '1';
  const focus = document.activeElement?.id === 'message';
  const caret = focus && [$('#message').selectionStart, $('#message').selectionEnd];
  clearHandlers();
  const fn = Object.hasOwn(screens, key) && available(key) ? screens[key] : null;
  const missing =
    key === 'school'
      ? 'Этот раздел убран из Пульта. Данные сохранены.'
      : key === 'answered'
        ? 'Вопрос уже закрыт или недоступен.'
        : 'Раздел недоступен.';
  let body;
  try {
    body = fn ? fn(q, path) : empty(missing) + btn('К сегодняшним делам', 'home', 'primary');
  } catch (error) {
    console.error(error);
    body = empty('Не удалось показать раздел') + btn('Повторить', () => load(true), 'soft');
  }
  const detail =
    q.has('proj') ||
    q.has('msg') ||
    q.has('deal') ||
    q.has('post') ||
    q.has('task') ||
    q.has('member') ||
    q.has('note') ||
    q.has('ref') ||
    q.has('edit') ||
    !fn;
  const tab = (k) =>
    btn(
      I(nav[k][1], 21) + '<span>' + nav[k][0] + '</span>',
      k,
      key === k || (k === 'more' && secondary().includes(key)) ? 'active' : '',
    );
  const label = Object.hasOwn(nav, key) ? nav[key][0] : 'Пульт';
  const returnText = q.get('from') === 'home' && history.state?.from === 'home' ? 'Решения' : 'Назад';
  const prev =
    key === 'lookup' ||
    key === 'bell' ||
    path.includes('/') ||
    detail ||
    (history.state?.from && !main.includes(key) && key !== 'more')
      ? btn(I('arrowL', 20) + returnText, back, 'back')
      : '';
  const errors = Object.keys(s.errors);
  $('#app').innerHTML =
    `<aside><div class="brand"><span class="mark">◒</span>Пульт</div>${main.filter(available).map(tab).join('')}<hr>${secondary().map(tab).join('')}</aside>
 <main class="${detail ? 'detail' : ''} ${offline ? 'offline' : ''}"><header class="top">${prev}<h1>${label}</h1>${offline ? '<span class="demo">Демо</span>' : ''}${!detail && !['lookup', 'bell'].includes(key) ? icon('search', 'Поиск', 'lookup') : ''}${key === 'bell' ? '' : icon('bell', 'Уведомления', 'bell')}</header>
 ${errors.length ? btn('Часть данных недоступна · Повторить', () => load(true), 'warn') : ''}
 <div class="body">${body}</div></main><nav>${[...main.filter(available), 'more'].map(tab).join('')}</nav>`;
  viewport();
  syncComposer();
  if (first && key === 'lookup') $('[data-search=all]')?.focus();
  if (!offline && window.Telegram?.WebApp?.initData) {
    const button = window.Telegram.WebApp.BackButton;
    if (prev) button?.show();
    else button?.hide();
  }
  if (pos && !reset) {
    document.querySelectorAll('summary').forEach((x) => {
      if (pos.folds.includes(x.textContent)) x.parentNode.open = true;
    });
    document.querySelectorAll('.scroll').forEach((el, i) => {
      if (pos[i]) {
        el.scrollTop = pos[i][0];
        el.scrollLeft = pos[i][1];
      }
    });
  }
  const feed = $('#feed');
  if (feed) {
    const target = $('.target');
    if (first && target)
      feed.scrollTop = target.getBoundingClientRect().top - feed.getBoundingClientRect().top + feed.scrollTop - 14;
    else if ((first && !pos) || end) feed.scrollTop = feed.scrollHeight;
  }
  if (focus && !first && $('#message')) {
    $('#message').focus({ preventScroll: true });
    $('#message').setSelectionRange(...caret);
  }
}
s.redraw = draw;
s.refresh = () => load(true);
async function load(refresh = false) {
  const ticket = ++s.ticket,
    addr = (s.addr = root());
  if (s.auth) return;
  if (!refresh) {
    s.chatMenu = false;
    s.forward = null;
    notice('');
    $('#app').innerHTML = '<div class="loading" role="status">Открываю…</div>';
    s.page = route(addr);
  }
  const errors = {};
  let auth = false;
  async function get(key, path = paths[key]) {
    try {
      return await request('/api/' + path);
    } catch (err) {
      if (err.auth) auth = true;
      else errors[key] = err.message;
      return null;
    }
  }
  const next = {};
  const batch = (keys) =>
    Promise.all(
      [...new Set(keys)]
        .filter((k) => paths[k])
        .map(async (k) => {
          next[k] = await get(k);
        }),
    );
  await batch(['state', 'home', 'projects', 'team']);
  if (ticket !== s.ticket) return;
  if (auth) return s.login();
  Object.assign(d, next);
  const page = route(addr),
    { key, q } = page;
  if (key === 'chat' && q.has('proj') && addr !== 'chat?' + q) {
    s.addr = 'chat?' + q;
    history.replaceState(history.state, '', '#' + s.addr);
  }
  const enabled = (k) =>
    d.state?.dashboard?.features?.[
      { mkt: 'marketing', pipeline: 'marketing', crmPosts: 'crm', wa: 'whatsapp', web: 'webchats' }[k] || k
    ] !== false;
  const keys = (Object.hasOwn(needs, key) ? needs[key] : []).filter(enabled);
  for (const k of Object.keys(paths)) if (!enabled(k)) next[k] = null;
  if (key === 'inbox') next.message = next.history = null;
  if (page.path === 'finance/trading' && enabled('trading')) keys.push('trading');
  const jobs = [batch(keys)];
  if (key === 'chat' && q.has('proj') && find(d.projects, q.get('proj')))
    jobs.push(
      timeline(q.get('proj'), q.get('run'), ticket).catch((err) => {
        errors.chat = err.message;
      }),
    );
  if (key === 'inbox' && /^\d+$/.test(q.get('msg'))) {
    const path = 'inbox/' + q.get('msg');
    jobs.push(
      get('message', path).then((x) => (next.message = x)),
      get('history', path + '/history').then((x) => (next.history = x)),
    );
  }
  if (key === 'marketing' && enabled('mkt')) {
    const network = {
      instagram: 'instagram',
      threads: 'threads',
      telegram: 'telegram',
      analytics: 'ads',
      shorts: 'youtube',
    }[page.path.split('/')[1]];
    next.details = null;
    if (typeof network === 'string')
      jobs.push(get('details', 'social/' + network).then((x) => (next.details = x)));
  }
  if (s.prepare) jobs.push(s.prepare(page, get, next));
  await Promise.all(jobs);
  if (ticket !== s.ticket) return;
  if (auth) return s.login();
  if (next.finance) s.financeAt = Date.now();
  Object.assign(d, next);
  s.errors = errors;
  s.page = page;
  if (!offline && navigator.setAppBadge && d.home?.asked) {
    const count = d.home.asked.length;
    (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
  }
  draw(false, !refresh);
}
s.login ??= () => {
  $('#app').innerHTML = empty('Требуется вход');
};
s.reload = load;
s.start = () => load().catch((err) => notice(err.message));
if (!offline && window.Telegram?.WebApp?.initData) {
  const tg = window.Telegram.WebApp;
  tg.ready();
  tg.expand();
  tg.disableVerticalSwipes?.();
  tg.BackButton?.onClick(back);
}
s.start();
let liveTimer;
subscribe(() => {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    if (
      !document.hidden &&
      !document.querySelector('form:focus-within,form[data-dirty],.login,input:focus,select:focus') &&
      !s.busy.size &&
      !s.auth &&
      $('#app main')
    )
      s.refresh();
  }, 450);
});
document.addEventListener('input', (ev) => {
  if (ev.target.form && ev.target.id !== 'message') ev.target.form.dataset.dirty = '1';
});
