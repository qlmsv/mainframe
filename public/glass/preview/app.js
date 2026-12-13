import {
  $,
  state,
  data,
  synthetic,
  request,
  esc,
  I,
  button,
  icon,
  row,
  section,
  page,
  empty,
  resetActions,
  preserveForms,
  notice,
} from './core.js';
import { listen } from './transport.js';
import { today, notifications, decisionLink } from './today.js';
import { chats, inbox, loadTimeline, updateComposer, updateImages } from './messages.js';
import { business, searchAll } from './business.js';
import { operations, prepare, login } from './operations.js';
const titles = {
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
  notifications: ['Уведомления', 'bell'],
  search: ['Поиск', 'search'],
};
const primary = ['home', 'inbox', 'chat', 'crm'];
const secondary = ['marketing', 'finance', 'team', 'memory', 'system'];
const legacy = {
  app: 'system',
  messages: 'inbox',
  people: 'inbox',
  deals: 'crm',
  clients: 'crm',
  'crm/clients': 'crm',
  'crm/messages': 'inbox',
  'crm/tasks': 'home',
  projects: 'team',
  'team/projects': 'team',
  ai: 'team',
  todos: 'home',
  tasks: 'home',
  calendar: 'home',
  'tasks/calendar': 'home',
  reports: 'home',
  growth: 'home',
  'marketing/factory': 'marketing',
  'marketing/smm': 'marketing',
  'marketing/studio': 'marketing',
  'marketing/plan': 'marketing',
  'marketing/video': 'marketing/shorts',
  'marketing/ads': 'marketing/analytics',
  'marketing/growth': 'marketing/analytics',
  'marketing/crm': 'marketing/analytics',
};
const views = {
  home: today,
  chat: chats,
  inbox,
  notifications,
  ...business,
  ...operations,
  search: searchAll,
  more: () =>
    page(
      section(
        'Разделы',
        secondary
          .filter(available)
          .map((k) => row(titles[k][0], '', k, I(titles[k][1], 20)))
          .join(''),
      ) + section('Личное', row('Профиль', 'Оформление и суммы', 'profile')),
    ),
};
const endpoints = {
  home: 'home',
  state: 'state',
  projects: 'projects',
  team: 'team',
  crm: 'crm',
  crmPosts: 'crm/posts',
  inbox: 'inbox?filter=all&limit=300&lite=1',
  mkt: 'mkt',
  todos: 'todos',
  meet: 'meetings',
  notifications: 'push/feed',
  finance: 'finance',
  trading: 'trading',
  social: 'social',
  pipeline: 'pipeline',
  tasks: 'tasks',
  memory: 'memory',
  outbox: 'outbox/uncertain',
  worklog: 'worklog',
  log: 'log',
  sessions: 'sessions',
  birthdays: 'birthdays',
  wa: 'whatsapp/status',
  zalo: 'zalo/status',
  web: 'webchats/status',
  ignored: 'chats',
};
const needs = {
  home: ['crm', 'mkt', 'todos', 'meet'],
  chat: [],
  inbox: ['inbox', 'crm'],
  crm: ['crm', 'inbox', 'crmPosts'],
  marketing: ['mkt', 'crm', 'social', 'pipeline'],
  finance: ['finance'],
  team: ['tasks', 'meet', 'worklog'],
  memory: ['memory'],
  system: ['outbox', 'log', 'birthdays', 'wa', 'zalo', 'web', 'ignored'],
  profile: ['sessions'],
  notifications: ['notifications'],
  search: ['crm', 'mkt'],
};
const feature = (k) =>
  ({
    mkt: 'marketing',
    crmPosts: 'crm',
    pipeline: 'marketing',
    social: 'marketing',
    wa: 'whatsapp',
    web: 'webchats',
  })[k] || k;
const available = (k) => data.state?.dashboard?.features?.[feature(k)] !== false;
state.icons = { send: I('send', 20) };
state.login = login;
let address = '',
  lastDraw = '',
  scheduled;
try {
  state.showMoney =
    synthetic || localStorage.getItem('mf_preview_money') === '1' || localStorage.getItem('mf_money') === '1';
  document.documentElement.dataset.theme =
    localStorage.getItem('mf_preview_theme') || localStorage.getItem('pult-theme') || 'glass';
} catch {
  /* Private browsing. */
}
function remember() {
  if (!address) return;
  const record = {
    filter: { ...state.filters },
    folds: [...document.querySelectorAll('details[open]>summary')].map((s) => s.textContent),
    positions: {},
    feedBottom: false,
  };
  document.querySelectorAll('[data-scroll]').forEach((el) => {
    record.positions[el.dataset.scroll] = [el.scrollTop, el.scrollLeft];
    if (el.dataset.scroll === 'feed') record.feedBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  });
  state.scroll.set(address, record);
}
function parse(raw) {
  let [path, query = ''] = raw.split('?');
  path = Object.hasOwn(legacy, path) ? legacy[path] : path || 'home';
  const q = new URLSearchParams(query);
  let key = path.split('/')[0];
  if (key === 'school') return { key, path, q };
  if (q.has('notif')) return { key: 'notifications', path: 'notifications', q: new URLSearchParams() };
  if (q.has('ask')) {
    const a = (data.home?.asked || []).find((x) => String(x.id) === q.get('ask'));
    if (a) return parse(decisionLink(a));
    if (!q.has('proj')) return { key: 'answered', path, q };
    q.set('run', q.get('ask'));
    q.delete('ask');
  }
  if (q.has('post') || q.has('task')) key = 'marketing';
  else if (q.has('msg')) key = 'inbox';
  else if (q.has('deal')) key = 'crm';
  else if (q.has('proj')) key = 'chat';
  return { key, path, q };
}
function go(raw, replace = false) {
  if (raw === location.hash.slice(1)) return;
  remember();
  history[replace ? 'replaceState' : 'pushState']({ pvFrom: address }, '', '#' + raw);
  state.chatMenu = false;
  state.forward = null;
  notice('');
  return load();
}
state.navigate = go;
state.back = () => {
  $('#pv-message')?.blur();
  if (history.state?.pvFrom) return history.back();
  const { key, q } = state.route;
  const target =
    q.get('from') === 'home'
      ? 'home'
      : q.size && ['chat', 'inbox', 'crm', 'marketing', 'team', 'memory'].includes(key)
        ? key
        : 'home';
  go(target, true);
};
window.addEventListener('popstate', () => {
  remember();
  state.chatMenu = false;
  state.forward = null;
  load();
});
window.addEventListener('hashchange', () => {
  if (address !== location.hash.slice(1)) load();
});
function fit() {
  const viewport = window.visualViewport;
  const zoom = viewport?.scale > 1.05;
  const height = viewport && !zoom ? Math.min(viewport.height, innerHeight) : innerHeight;
  document.documentElement.style.setProperty('--pv-height', height + 'px');
  document.documentElement.style.setProperty('--pv-top', viewport && !zoom ? viewport.offsetTop + 'px' : '0px');
  document.body.classList.toggle('pv-keyboard', innerHeight - height > 110);
}
window.addEventListener('resize', fit);
window.visualViewport?.addEventListener('resize', fit);
window.visualViewport?.addEventListener('scroll', fit);
function restore(record) {
  if (!record) return;
  document.querySelectorAll('[data-scroll]').forEach((el) => {
    const p = record.positions[el.dataset.scroll];
    if (p) {
      el.scrollTop = p[0];
      el.scrollLeft = p[1];
    }
  });
  document.querySelectorAll('summary').forEach((el) => {
    if (record.folds.includes(el.textContent)) el.parentElement.open = true;
  });
}
function draw(first = false) {
  const { key, q, path } = state.route;
  if (!first) remember();
  const saved = state.scroll.get(address);
  if (first) state.filters = { ...saved?.filter };
  const oldComposer = $('.pv-compose');
  const focus = document.activeElement?.id === 'pv-message';
  const caret = focus && [$('#pv-message').selectionStart, $('#pv-message').selectionEnd];
  resetActions();
  const fn = Object.hasOwn(views, key) && available(key) ? views[key] : null;
  let body;
  try {
    body = fn
      ? fn(q, path)
      : page(
          empty(
            key === 'school'
              ? 'Школа убрана из нового варианта. Данные сохранены.'
              : key === 'answered'
                ? 'Вопрос уже закрыт или недоступен.'
                : 'Раздел недоступен.',
          ) + button('К сегодняшним делам', 'home', 'pv-primary'),
        );
  } catch (error) {
    console.error(error);
    body = page(empty('Не удалось показать раздел') + button('Повторить', () => load(true)));
  }
  const detail =
    ['proj', 'msg', 'deal', 'task', 'post', 'member', 'edit', 'note', 'ref'].some((k) => q.has(k)) || !fn;
  const label = titles[key]?.[0] || 'Пульт';
  const tab = (k) =>
    button(
      I(titles[k][1], 20) + '<span>' + titles[k][0] + '</span>',
      k,
      (key === k || (k === 'more' && secondary.includes(key)) ? 'pv-selected' : '') + ' pv-navitem',
    );
  const homeBack = key === 'chat' && q.get('from') === 'home';
  const back =
    detail || path.includes('/') || ['notifications', 'search'].includes(key)
      ? button(I('arrowL', 18) + (homeBack ? 'Решения' : 'Назад'), state.back, 'pv-back')
      : '';
  const html = `<div data-address="${esc(address)}" class="pv-shell ${detail ? 'pv-open' : ''}"><aside class="pv-sidebar"><div class="pv-brand">${I('ai', 24)}<b>Пульт</b></div>${primary.filter(available).map(tab).join('')}<hr>${secondary.filter(available).map(tab).join('')}<div class="pv-sidebar-end">${button(I('clients', 20) + '<span>Профиль</span>', 'profile', 'pv-navitem')}${synthetic ? '<span class="pv-old">Отдельное демо</span>' : '<a class="pv-old" href="/app" target="_blank" rel="noopener" title="Открыть текущий Пульт в новой вкладке">Текущий Пульт ' + I('arrowR', 15) + '</a>'}</div></aside><main class="pv-main"><header class="pv-topbar ${['notifications', 'search'].includes(key) ? 'pv-auxiliary' : ''}">${back}<h1>${esc(label)}</h1><span class="pv-version">${synthetic ? 'Демо · вымышленные данные' : 'Новый вариант'}</span><div class="pv-top-actions">${icon(
    'eye',
    'Показать или скрыть суммы',
    () => {
      state.showMoney = !state.showMoney;
      try {
        if (!synthetic) localStorage.setItem('mf_preview_money', state.showMoney ? '1' : '0');
      } catch {
        /* Optional storage. */
      }
      draw();
    },
  )}${!detail && !['search', 'notifications'].includes(key) ? icon('search', 'Поиск', 'search') : ''}${key === 'notifications' ? '' : icon('bell', 'Уведомления', 'notifications')}</div></header>${Object.keys(state.errors).length ? button('Часть данных недоступна · Повторить', () => load(true), 'pv-warning') : ''}<div class="pv-page">${body}</div></main><nav class="pv-mobile-nav">${[...primary.filter(available), 'more'].map(tab).join('')}</nav></div>`;
  const mount = $('#preview');
  if (!first && lastDraw === address && oldComposer) {
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const nextComposer = temp.querySelector('.pv-compose');
    if (nextComposer?.dataset.key === oldComposer.dataset.key) {
      const thread = oldComposer.parentElement,
        newThread = nextComposer.parentElement;
      for (const el of [...thread.children]) if (el !== oldComposer) el.remove();
      for (const el of [...newThread.children]) if (el !== nextComposer) thread.insertBefore(el, oldComposer);
      const list = $('.pv-list'),
        nextList = temp.querySelector('.pv-list');
      if (list && nextList) list.replaceWith(nextList);
      for (const selector of ['.pv-topbar', '.pv-sidebar', '.pv-mobile-nav']) {
        const old = document.querySelector(selector),
          fresh = temp.querySelector(selector);
        if (old && fresh) old.replaceWith(fresh);
      }
    } else mount.innerHTML = html;
  } else mount.innerHTML = html;
  lastDraw = address;
  fit();
  preserveForms();
  restore(saved);
  updateComposer();
  updateImages();
  const feed = $('#pv-feed');
  if (
    feed &&
    !first &&
    (saved?.feedBottom || (state.jumpBottom && state.jumpBottom === $('.pv-compose')?.dataset.key))
  ) {
    feed.scrollTop = feed.scrollHeight;
    state.jumpBottom = null;
  }
  if (first && feed) {
    const target = $('.pv-target');
    if (target)
      feed.scrollTop = feed.scrollTop + target.getBoundingClientRect().top - feed.getBoundingClientRect().top - 12;
    else if (!saved) feed.scrollTop = feed.scrollHeight;
  }
  if (focus && !first && $('#pv-message')) {
    $('#pv-message').focus({ preventScroll: true });
    $('#pv-message').setSelectionRange(...caret);
  }
  if (first && key === 'search') $('[data-filter="global"]')?.focus();
  document.title = label + ' · Пульт';
}
state.render = draw;
async function load(refresh = false) {
  if (state.auth) return;
  const ticket = ++state.ticket,
    raw = location.hash.slice(1) || 'home';
  address = raw;
  if (!refresh) {
    notice('');
    $('#preview').innerHTML = '<div class="pv-loading" role="status">Открываю…</div>';
  }
  const next = {},
    errors = {};
  let auth = false;
  const get = async (key, path = endpoints[key]) => {
    try {
      return await request('/api/' + path);
    } catch (error) {
      if (error.auth) auth = true;
      else errors[key] = error.message;
      return null;
    }
  };
  const batch = async (keys) =>
    Promise.all(
      [...new Set(keys)]
        .filter((k) => endpoints[k])
        .map(async (k) => {
          next[k] = await get(k);
        }),
    );
  await batch(['state', 'home', 'projects', 'team']);
  if (ticket !== state.ticket) return;
  if (auth) return login();
  Object.assign(data, next);
  const route = parse(raw),
    { key, q, path } = route;
  if (key === 'chat' && q.has('proj') && raw !== 'chat?' + q) {
    address = 'chat?' + q;
    history.replaceState(history.state, '', '#' + address);
  }
  const list = (Object.hasOwn(needs, key) ? needs[key] : []).filter(available);
  for (const k of Object.keys(endpoints)) if (!available(k)) next[k] = null;
  if (key === 'finance' && path === 'finance/trading' && available('trading')) list.push('trading');
  const jobs = [batch(list)];
  if (key === 'chat' && q.has('proj') && byIdSafe(data.projects, q.get('proj')))
    jobs.push(
      loadTimeline(q.get('proj'), q.get('run'), ticket).catch((error) => {
        errors.chat = error.message;
      }),
    );
  if (key === 'inbox') {
    next.message = next.history = null;
    if (/^\d+$/.test(q.get('msg')))
      jobs.push(
        get('message', 'inbox/' + q.get('msg')).then((x) => (next.message = x)),
        get('history', 'inbox/' + q.get('msg') + '/history').then((x) => (next.history = x)),
      );
  }
  jobs.push(prepare(route, get, next));
  await Promise.all(jobs);
  if (ticket !== state.ticket) return;
  if (auth) return login();
  Object.assign(data, next);
  if (key === 'marketing' && q.has('post')) {
    const content = data.mkt?.content || {};
    const post = [
      ...(content.posts || []),
      ...(content.waiting || []),
      ...(data.mkt?.overview?.launches || []),
    ].find((p) => String(p.id) === q.get('post'));
    if (post) {
      route.path = ['threads', 'instagram', 'telegram', 'linkedin'].includes(post.network)
        ? 'marketing/' + post.network
        : 'marketing/content';
      address = route.path + '?' + q;
      history.replaceState(history.state, '', '#' + address);
    }
  }
  state.errors = errors;
  state.route = route;
  if (next.finance) state.financeAt = Date.now();
  draw(!refresh);
}
function byIdSafe(list, id) {
  return list?.some((x) => String(x.id) === String(id));
}
state.refresh = () => load(true);
state.start = () => load();
load().catch((error) => notice(error.message));
listen(() => {
  clearTimeout(scheduled);
  scheduled = setTimeout(() => {
    if (
      !document.hidden &&
      !state.auth &&
      !state.pending.size &&
      !document.querySelector('form:not([data-form="composer"]):focus-within,input[data-filter]:focus')
    )
      load(true);
  }, 400);
});

navigator.serviceWorker?.addEventListener('message', (event) => {
  if (typeof event.data?.nav === 'string') go(event.data.nav);
});
if (!synthetic && window.Telegram?.WebApp?.initData) {
  const tg = window.Telegram.WebApp;
  tg.ready();
  tg.expand();
  tg.disableVerticalSwipes?.();
  tg.BackButton?.onClick(state.back);
}
