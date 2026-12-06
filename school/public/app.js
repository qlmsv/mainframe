// The school's Mini App: home (start here, continue, sections, news), sections, search, a material
// page with bookmarks, and "my" (continue, bookmarks, subscription). Materials stand on their own:
// no required order, no grades.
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
const sectionHref = (slug) => `#/section/${encodeURIComponent(slug)}`;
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
  const tag = p.rubric ? `<a class="tag" href="${sectionHref(p.rubric.slug)}">${esc(p.rubric.emoji)} ${esc(p.rubric.title)}</a><span class="dot">·</span>` : '';
  return `<div class="page-head"><div class="meta">${tag}<span>${esc(when(p.createdAt))}</span></div><h1>${esc(p.title)}</h1></div>`;
}

// ── Screens ─────────────────────────────────────────────
function tile(r) {
  return `<a class="tile" href="${sectionHref(r.slug)}"><span class="emoji">${esc(r.emoji || '📁')}</span><span class="name">${esc(r.title)}</span><span class="meta">${r.count ? `${r.count} ${plural(r.count, 'материал', 'материала', 'материалов')}` : 'скоро'}</span></a>`;
}

function newsRow(p) {
  return `<a class="row" href="#/post/${p.id}"><span class="body"><span class="title">${esc(p.title)}</span><span class="sub">${esc(when(p.createdAt))}${p.locked ? ' · 🔒' : ''}</span></span><span class="chev">›</span></a>`;
}

async function homeScreen() {
  const home = await api('/api/home');
  const me = state.me;
  let html = `<h1>${me.user.firstName ? `Привет, ${esc(me.user.firstName)}!` : 'Привет!'}</h1>`;
  if (!me.access) html += paywallCard();
  const last = home.recent[0];
  if (last) {
    html += `<a class="card continue" href="#/post/${last.id}"><span class="muted small">Продолжить · ${esc(last.rubric?.title ?? '')}</span><span class="title">${esc(last.title)}</span></a>`;
  }
  if (home.start.length) {
    html += `<h2 class="group">С чего начать</h2><div class="list">${home.start.map((p, i) => `<a class="row" href="#/post/${p.id}"><span class="ico num">${i + 1}</span><span class="body"><span class="title">${esc(p.title)}</span>${p.summary ? `<span class="sub">${esc(p.summary)}</span>` : ''}</span><span class="chev">›</span></a>`).join('')}</div>`;
  }
  html += `<h2 class="group">Разделы</h2><div class="grid">${home.sections.map(tile).join('')}</div>`;
  if (home.fresh.length) html += `<h2 class="group">Новое в школе</h2>${home.fresh.map(postCard).join('')}`;
  if (home.news.length) {
    html += `<h2 class="group">Новости</h2><div class="list">${home.news.map(newsRow).join('')}</div><a class="btn light" href="${sectionHref('news')}">Все новости</a>`;
  }
  return { tab: 'home', html };
}

async function sectionsScreen() {
  const rubrics = await loadRubrics();
  const row = (r) => `<a class="row" href="${sectionHref(r.slug)}"><span class="ico">${esc(r.emoji || '📁')}</span><span class="body"><span class="title">${esc(r.title)}</span><span class="sub">${r.count ? `${r.count} ${plural(r.count, 'материал', 'материала', 'материалов')}` : 'скоро'}${r.description ? ` · ${esc(r.description)}` : ''}</span></span><span class="chev">›</span></a>`;
  const html = `<h1>Разделы</h1>${rubrics.length ? `<div class="list">${rubrics.map(row).join('')}</div>` : empty('📁', 'Разделы скоро появятся')}`;
  return { tab: 'sections', html };
}

async function sectionScreen(slug) {
  const rubrics = await loadRubrics();
  const r = rubrics.find((x) => x.slug === slug);
  if (!r) return { tab: 'sections', html: empty('🤷', 'Раздел не найден'), back: '#/sections' };
  const page = await api(`/api/feed?rubric=${encodeURIComponent(slug)}`);
  let html = `<div class="page-head"><h1>${esc(r.emoji)} ${esc(r.title)}</h1>${r.description ? `<p class="muted" style="margin:4px 0 0">${esc(r.description)}</p>` : ''}</div>`;
  html += page.posts.length ? `<div id="posts">${page.posts.map(postCard).join('')}</div>` : empty('🌱', 'Материалы в этом разделе скоро появятся');
  if (page.next) html += `<button class="btn light" data-action="more" data-next="${esc(page.next)}" data-rubric="${esc(slug)}">Показать ещё</button>`;
  if (!state.me.access && page.posts.some((p) => p.locked)) html += paywallCard('Открой все материалы раздела');
  return { tab: 'sections', html, back: '#/sections' };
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
        tab: 'sections', back: p.rubric ? sectionHref(p.rubric.slug) : '#/',
        html: `${head(p)}${p.summary ? `<div class="prose"><p>${esc(p.summary)}</p></div>` : ''}${paywallCard('Материал для участников школы')}`,
      };
    }
    if (error.status === 404) return { tab: 'home', html: empty('🤷', 'Материал не найден или удалён'), back: '#/' };
    throw error;
  }
  const { post: p, more } = data;
  let html = head(p);
  if (p.media) {
    const label = { video: '▶️ Смотреть видео', video_note: '▶️ Смотреть видео', animation: '▶️ Смотреть', audio: '🎧 Слушать', voice: '🎧 Слушать', photo: '🖼 Открыть картинку' }[p.media] || '📎 Получить файл';
    html += `<button class="btn" data-action="media" data-id="${p.id}" style="margin-bottom:12px">${label} в чате</button>`;
  }
  if (p.html.trim()) html += `<article class="prose">${p.html}</article>`;
  html += '<div class="actions">';
  html += `<button class="btn light" data-action="bookmark" data-id="${p.id}" data-on="${p.bookmarked ? 1 : 0}">${p.bookmarked ? '★ В закладках' : '☆ В закладки'}</button>`;
  if (state.me.access && state.me.curator) html += '<button class="btn light" data-action="close">🤖 Спросить куратора</button>';
  html += '</div>';
  if (more.length) html += `<h2 class="group">Ещё в разделе</h2>${more.map(postCard).join('')}`;
  return { tab: 'sections', html, back: p.rubric ? sectionHref(p.rubric.slug) : '#/' };
}

async function myScreen() {
  const me = state.me;
  const my = await api('/api/my');
  const sub = me.subscription;
  let html = '<h1>Моё</h1>';
  if (my.recent.length) html += `<h2 class="group">Продолжить</h2>${my.recent.slice(0, 3).map(postCard).join('')}`;
  html += '<h2 class="group">Закладки</h2>';
  html += my.bookmarks.length ? my.bookmarks.map(postCard).join('') : '<div class="card muted small">Нажимай «☆ В закладки» под материалом, и он появится здесь.</div>';
  html += '<h2 class="group">Подписка</h2>';
  if (me.owner) html += '<div class="card"><h3>👑 Ты автор школы</h3><p class="muted small" style="margin:0">Чтобы опубликовать, перешли боту любой пост или пришли видео: он спросит раздел. Набранный текст: /post. «С чего начать»: кнопка 📌 после публикации. Цифры: /stats.</p></div>';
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
  return { tab: 'my', html };
}

// ── Router ──────────────────────────────────────────────
const ROUTES = [
  [/^#\/post\/(\d+)$/, (m) => postScreen(m[1])],
  [/^#\/section\/(.+)$/, (m) => sectionScreen(decodeURIComponent(m[1]))],
  [/^#\/sections$/, () => sectionsScreen()],
  [/^#\/search$/, () => searchScreen()],
  [/^#\/my$/, () => myScreen()],
];

let renderId = 0;
async function render() {
  const id = ++renderId;
  const hash = location.hash;
  const route = ROUTES.find(([re]) => re.test(hash));
  try {
    const screen = route ? await route[1](hash.match(route[0])) : await homeScreen();
    if (id !== renderId) return;
    view.innerHTML = screen.html;
    for (const a of tabs.querySelectorAll('a')) a.classList.toggle('on', a.dataset.tab === screen.tab);
    tabs.hidden = false;
    // Back goes one level up (material → its section → sections), whatever path led here.
    state.up = screen.back || '#/';
    if (tg?.BackButton) screen.back ? tg.BackButton.show() : tg.BackButton.hide();
    window.scrollTo(0, 0);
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
  if (action === 'bookmark') {
    const on = el.dataset.on !== '1';
    el.disabled = true;
    try {
      await api(`/api/posts/${el.dataset.id}/bookmark`, { method: 'POST', body: JSON.stringify({ on }) });
      try { tg?.HapticFeedback?.impactOccurred('light'); } catch { /* old clients */ }
      el.dataset.on = on ? '1' : '0';
      el.textContent = on ? '★ В закладках' : '☆ В закладки';
    } catch {
      toast('Не сохранилось, попробуй ещё раз');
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
