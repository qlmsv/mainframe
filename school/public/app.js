// The school's Mini App: a feed of everything new, rubrics, search, a post page and the profile.
// Plain ES module, no build step. Post HTML is produced by the server's own formatter; every
// other string is escaped here before it reaches the page.

const tg = window.Telegram?.WebApp;
const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
const toastEl = document.getElementById('toast');

const state = { me: null, rubrics: null, up: '#/' };
// Deep link from the bot (?open=post-12); read once, Telegram owns the URL hash at launch.
const openParam = new URLSearchParams(location.search).get('open') || '';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};

/** "сегодня", "вчера", "3 дня назад", then a date. */
function when(ms) {
  const day = 24 * 3600 * 1000;
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  if (ms >= startOfToday) return 'сегодня';
  if (ms >= startOfToday - day) return 'вчера';
  const days = Math.ceil((startOfToday - ms) / day);
  if (days < 7) return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
  const sameYear = new Date(ms).getFullYear() === new Date().getFullYear();
  return new Date(ms).toLocaleDateString('ru-RU', sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { Authorization: `tma ${tg?.initData || ''}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body;
}

function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

function openLink(url) {
  if (/^https:\/\/t\.me\//.test(url) && tg?.openTelegramLink) tg.openTelegramLink(url);
  else if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

function openPay() {
  const url = state.me?.school?.payUrl;
  if (!url) return toast('Оплата скоро появится');
  openLink(url);
}

async function loadRubrics() {
  state.rubrics ??= (await api('/api/rubrics')).rubrics;
  return state.rubrics;
}

// ── Pieces ──────────────────────────────────────────────
const MEDIA_ICON = { video: '▶️', video_note: '▶️', animation: '▶️', audio: '🎧', voice: '🎧', photo: '🖼', document: '📎' };

function postCard(p) {
  const tag = p.rubric ? `<span class="tag">${esc(p.rubric.emoji)} ${esc(p.rubric.title)}</span><span class="dot">·</span>` : '';
  const marks = [
    p.media ? `<span class="mark">${MEDIA_ICON[p.media] || '📎'}</span>` : '',
    p.locked ? '<span class="mark">🔒</span>' : '',
    p.free && !state.me?.access ? '<span class="badge">бесплатно</span>' : '',
  ].join('');
  return `<a class="post-card" href="#/post/${p.id}">
    <div class="meta">${tag}<span>${esc(when(p.createdAt))}</span>${marks}</div>
    <div class="title">${esc(p.title)}</div>
    ${p.summary ? `<div class="sub">${esc(p.summary)}</div>` : ''}
  </a>`;
}

function paywallCard(title = 'Открой всю школу') {
  return `<div class="card hero">
    <h3>${esc(title)}</h3>
    <p class="muted small" style="margin:0 0 12px">Все материалы про ИИ, новое каждую неделю и ИИ-куратор в чате. ${esc(state.me.school.price)}.</p>
    <button class="btn white" data-action="pay">Оформить подписку</button>
  </div>`;
}

const empty = (icon, text) => `<div class="empty"><span class="big">${icon}</span>${esc(text)}</div>`;

function head(p) {
  const tag = p.rubric ? `<a class="tag" href="#/rubric/${encodeURIComponent(p.rubric.slug)}">${esc(p.rubric.emoji)} ${esc(p.rubric.title)}</a><span class="dot">·</span>` : '';
  return `<div class="page-head"><div class="meta">${tag}<span>${esc(when(p.createdAt))}</span></div><h1>${esc(p.title)}</h1></div>`;
}

// ── Screens ─────────────────────────────────────────────
async function feedScreen(rubric = null) {
  const rubrics = await loadRubrics();
  const current = rubric ? rubrics.find((r) => r.slug === rubric) : null;
  if (rubric && !current) return { tab: 'feed', html: empty('🤷', 'Рубрика не найдена'), back: '#/' };
  const page = await api(`/api/feed${rubric ? `?rubric=${encodeURIComponent(rubric)}` : ''}`);
  const me = state.me;

  let html = current
    ? `<div class="page-head"><h1>${esc(current.emoji)} ${esc(current.title)}</h1>${current.description ? `<p class="muted" style="margin:4px 0 0">${esc(current.description)}</p>` : ''}</div>`
    : `<h1>${me.user.firstName ? `Привет, ${esc(me.user.firstName)}!` : 'Привет!'}</h1>`;
  if (!me.access && !current) html += paywallCard();
  html += '<div class="chips">';
  html += `<a class="chip ${current ? '' : 'on'}" href="#/">Всё новое</a>`;
  for (const r of rubrics) html += `<a class="chip ${current?.slug === r.slug ? 'on' : ''}" href="#/rubric/${encodeURIComponent(r.slug)}">${esc(r.emoji)} ${esc(r.title)}</a>`;
  html += '</div>';
  html += page.posts.length
    ? `<div id="posts">${page.posts.map(postCard).join('')}</div>`
    : empty('🌱', current ? 'В этой рубрике пока пусто, скоро появится' : 'Скоро здесь появятся материалы');
  if (page.next) html += `<button class="btn light" data-action="more" data-next="${esc(page.next)}" data-rubric="${esc(rubric || '')}">Показать ещё</button>`;
  return { tab: current ? 'rubrics' : 'feed', html, back: current ? '#/rubrics' : null };
}

async function rubricsScreen() {
  const rubrics = await loadRubrics();
  const row = (r) => `<a class="row" href="#/rubric/${encodeURIComponent(r.slug)}"><span class="ico">${esc(r.emoji || '📁')}</span><span class="body"><span class="title">${esc(r.title)}</span><span class="sub">${r.count ? `${r.count} ${plural(r.count, 'материал', 'материала', 'материалов')}` : 'скоро'}${r.description ? ` · ${esc(r.description)}` : ''}</span></span><span class="chev">›</span></a>`;
  const html = `<h1>Рубрики</h1>${rubrics.length ? `<div class="list">${rubrics.map(row).join('')}</div>` : empty('📁', 'Рубрики скоро появятся')}`;
  return { tab: 'rubrics', html };
}

function searchScreen() {
  const html = '<h1>Поиск</h1><input class="search" id="search" type="search" placeholder="Что ищем? Например, промпты" autocomplete="off" enterkeyhint="search"><div id="results"></div>';
  return { tab: 'search', html, after: bindSearch };
}

function bindSearch() {
  const input = document.getElementById('search');
  const results = document.getElementById('results');
  let timer;
  let seq = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = input.value.trim();
      const id = ++seq;
      if (q.length < 2) {
        results.innerHTML = '';
        return;
      }
      try {
        const { results: found } = await api(`/api/search?q=${encodeURIComponent(q)}`);
        if (id === seq) results.innerHTML = found.length ? found.map(postCard).join('') : empty('🔍', 'Ничего не нашлось');
      } catch {
        if (id === seq) results.innerHTML = empty('⚠️', 'Поиск не ответил, попробуй ещё раз');
      }
    }, 250);
  });
  input.focus();
}

async function postScreen(id) {
  let data;
  try {
    data = await api(`/api/posts/${id}`);
  } catch (error) {
    if (error.status === 402) {
      const p = error.body.post;
      return {
        tab: 'feed', back: p.rubric ? `#/rubric/${encodeURIComponent(p.rubric.slug)}` : '#/',
        html: `${head(p)}${p.summary ? `<div class="prose"><p>${esc(p.summary)}</p></div>` : ''}${paywallCard('Материал для участников школы')}`,
      };
    }
    if (error.status === 404) return { tab: 'feed', html: empty('🤷', 'Материал не найден или удалён'), back: '#/' };
    throw error;
  }
  const { post: p, more } = data;
  let html = head(p);
  if (p.media) {
    const label = { video: '▶️ Смотреть видео', video_note: '▶️ Смотреть видео', animation: '▶️ Смотреть', audio: '🎧 Слушать', voice: '🎧 Слушать', photo: '🖼 Открыть картинку' }[p.media] || '📎 Получить файл';
    html += `<button class="btn" data-action="media" data-id="${p.id}" style="margin-bottom:12px">${label} в чате</button>`;
  }
  if (p.html.trim()) html += `<article class="prose">${p.html}</article>`;
  if (state.me.access && state.me.curator) html += '<button class="btn light" data-action="close">🤖 Спросить куратора</button>';
  if (more.length) html += `<h2 class="group">Ещё в рубрике</h2>${more.map(postCard).join('')}`;
  return { tab: 'feed', html, back: p.rubric ? `#/rubric/${encodeURIComponent(p.rubric.slug)}` : '#/' };
}

async function meScreen() {
  const me = state.me;
  const sub = me.subscription;
  let html = '<h1>Профиль</h1>';
  if (me.owner) html += '<div class="card"><h3>👑 Ты автор школы</h3><p class="muted small" style="margin:0">Чтобы опубликовать, перешли боту любой пост или пришли видео: он спросит рубрику. Набранный текст: /post. Цифры: /stats.</p></div>';
  if (sub && sub.expiresAt > Date.now()) {
    const until = new Date(sub.expiresAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    html += sub.status === 'cancelled'
      ? `<div class="card"><h3>Доступ до ${esc(until)}</h3><p class="muted small" style="margin:0 0 12px">Продление выключено. Включи снова, чтобы не потерять доступ.</p><button class="btn" data-action="pay">Продлить подписку</button></div>`
      : `<div class="card"><h3>✅ Подписка активна</h3><p class="muted small" style="margin:0 0 12px">Оплачено до ${esc(until)}</p><button class="btn light" data-action="pay">Управлять подпиской</button></div>`;
  } else if (!me.owner) {
    html += paywallCard('Подписки пока нет');
  }
  html += '<div class="list">';
  if (me.school.channelUrl) html += `<a class="row" href="${esc(me.school.channelUrl)}" data-action="link"><span class="ico">📣</span><span class="body"><span class="title">Канал школы</span></span><span class="chev">›</span></a>`;
  html += '<a class="row" href="#" data-action="close"><span class="ico">🤖</span><span class="body"><span class="title">Написать куратору</span><span class="sub">Вопросы в чате с ботом</span></span><span class="chev">›</span></a>';
  html += '</div>';
  return { tab: 'me', html };
}

// ── Router ──────────────────────────────────────────────
const ROUTES = [
  [/^#\/post\/(\d+)$/, (m) => postScreen(m[1])],
  [/^#\/rubric\/(.+)$/, (m) => feedScreen(decodeURIComponent(m[1]))],
  [/^#\/rubrics$/, () => rubricsScreen()],
  [/^#\/search$/, () => searchScreen()],
  [/^#\/me$/, () => meScreen()],
];

let renderId = 0;
async function render() {
  const id = ++renderId;
  const hash = location.hash;
  const route = ROUTES.find(([re]) => re.test(hash));
  try {
    const screen = route ? await route[1](hash.match(route[0])) : await feedScreen();
    if (id !== renderId) return;
    view.innerHTML = screen.html;
    for (const a of tabs.querySelectorAll('a')) a.classList.toggle('on', a.dataset.tab === screen.tab);
    tabs.hidden = false;
    // Back goes one level up (post → its rubric → rubrics), whatever path led here.
    state.up = screen.back || '#/';
    if (tg?.BackButton) screen.back ? tg.BackButton.show() : tg.BackButton.hide();
    window.scrollTo(0, 0);
    view.querySelector('.chip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    screen.after?.();
  } catch (error) {
    if (id !== renderId) return;
    view.innerHTML = error.status === 401
      ? empty('🔐', 'Открой школу из Telegram, через кнопку в боте.')
      : `${empty('⚠️', 'Не получилось загрузить. Проверь интернет.')}<button class="btn light" data-action="retry">Повторить</button>`;
  }
}

// ── Actions ─────────────────────────────────────────────
document.addEventListener('click', async (event) => {
  // Links inside posts open outside the Mini App.
  const outer = event.target.closest('.prose a[href]');
  if (outer) {
    event.preventDefault();
    return openLink(outer.href);
  }
  const spoiler = event.target.closest('.spoiler');
  if (spoiler) return spoiler.classList.add('open');
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'pay') return openPay();
  if (action === 'retry') return render();
  if (action === 'close') {
    event.preventDefault();
    return tg?.close?.();
  }
  if (action === 'link') {
    event.preventDefault();
    return openLink(el.href);
  }
  if (action === 'more') {
    el.disabled = true;
    try {
      const rubric = el.dataset.rubric;
      const page = await api(`/api/feed?before=${encodeURIComponent(el.dataset.next)}${rubric ? `&rubric=${encodeURIComponent(rubric)}` : ''}`);
      document.getElementById('posts').insertAdjacentHTML('beforeend', page.posts.map(postCard).join(''));
      if (page.next) el.dataset.next = page.next;
      else el.remove();
    } catch {
      toast('Не загрузилось, попробуй ещё раз');
    } finally {
      el.disabled = false;
    }
  }
  if (action === 'media') {
    el.disabled = true;
    try {
      await api(`/api/posts/${el.dataset.id}/media`, { method: 'POST', body: '{}' });
      try { tg?.HapticFeedback?.notificationOccurred('success'); } catch { /* old clients */ }
      toast('Отправил в чат с ботом');
    } catch {
      toast('Не получилось отправить, попробуй ещё раз');
    } finally {
      el.disabled = false;
    }
  }
});

// ── Start ───────────────────────────────────────────────
async function start() {
  if (tg) {
    tg.ready();
    tg.expand();
    tg.BackButton?.onClick(() => { location.hash = state.up; });
  }
  try {
    state.me = await api('/api/me');
  } catch (error) {
    view.innerHTML = error.status === 401 ? empty('🔐', 'Открой школу из Telegram, через кнопку в боте.') : empty('⚠️', 'Школа сейчас недоступна. Попробуй чуть позже.');
    return;
  }
  document.title = state.me.school.name;
  const deep = openParam.match(/^post-(\d+)$/);
  // Drop Telegram's launch data from the hash: from here on the hash is the app's route.
  history.replaceState(null, '', `${location.pathname}${deep ? `#/post/${deep[1]}` : '#/'}`);
  window.addEventListener('hashchange', render);
  await render();
}

start();
