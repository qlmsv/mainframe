// The school's Mini App: home, lessons by section, a lesson page, news and the profile.
// Plain ES module, no build step. Lesson and news HTML is produced by the server's own
// formatter; every other string is escaped here before it reaches the page.

const tg = window.Telegram?.WebApp;
const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
const toastEl = document.getElementById('toast');

const state = { me: null, catalog: null, news: null, up: '#/' };
// Deep link from the bot (?open=lesson-12); read once, Telegram owns the URL hash at launch.
const openParam = new URLSearchParams(location.search).get('open') || '';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtDate = (ms, opts = { day: 'numeric', month: 'long' }) => new Date(ms).toLocaleDateString('ru-RU', opts);
const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};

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

function haptic(kind = 'light') {
  try { tg?.HapticFeedback?.impactOccurred(kind); } catch { /* old clients */ }
}

function openPay() {
  const url = state.me?.school?.payUrl;
  if (!url) return toast('Оплата скоро появится');
  if (/^https:\/\/t\.me\//.test(url) && tg?.openTelegramLink) tg.openTelegramLink(url);
  else if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank');
}

// ── Data ────────────────────────────────────────────────
async function loadCatalog(force = false) {
  if (!state.catalog || force) state.catalog = (await api('/api/catalog')).sections;
  return state.catalog;
}

function allLessons() {
  return (state.catalog || []).flatMap((s) => s.lessons.map((l) => ({ ...l, section: s })));
}

// ── Pieces ──────────────────────────────────────────────
function lessonRow(l) {
  const ico = l.done ? '<span class="ico done">✓</span>' : l.locked ? '<span class="ico">🔒</span>' : `<span class="ico">${l.media ? '▶️' : '📄'}</span>`;
  const free = l.free && !state.me?.access ? '<span class="badge">бесплатно</span>' : '';
  return `<a class="row" href="#/lesson/${l.id}">${ico}<span class="body"><span class="title">${esc(l.title)}${free}</span>${l.summary ? `<span class="sub">${esc(l.summary)}</span>` : ''}</span><span class="chev">›</span></a>`;
}

function paywallCard(title = 'Открой всю школу') {
  const me = state.me;
  return `<div class="card hero">
    <h3>${esc(title)}</h3>
    <p class="muted small" style="margin:0 0 12px">Все уроки, новые материалы каждую неделю и ИИ-куратор в чате. ${esc(me.school.price)}.</p>
    <button class="btn white" data-action="pay">Оформить подписку</button>
  </div>`;
}

function newsItem(n) {
  return `<article class="news-item"><time>${esc(fmtDate(n.createdAt, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</time><div class="prose" style="padding:0;margin:0;background:none">${n.html}</div></article>`;
}

function empty(icon, text) {
  return `<div class="empty"><span class="big">${icon}</span>${esc(text)}</div>`;
}

// ── Screens ─────────────────────────────────────────────
async function homeScreen() {
  const [sections, news] = await Promise.all([loadCatalog(), api('/api/news').then((r) => r.news)]);
  state.news = news;
  const me = state.me;
  const lessons = allLessons();
  const done = lessons.filter((l) => l.done).length;
  const next = lessons.find((l) => !l.done && !l.locked);
  const hello = me.user.firstName ? `Привет, ${esc(me.user.firstName)}!` : 'Привет!';

  let html = `<h1>${hello}</h1>`;
  if (!me.access) html += paywallCard('Открой всю школу');
  if (next) {
    html += `<a class="card" href="#/lesson/${next.id}" style="display:block;color:inherit">
      <div class="muted small">${done ? 'Продолжить' : 'Начни отсюда'} · ${esc(next.section.title)}</div>
      <h3 style="margin:2px 0 8px">${esc(next.title)}</h3>
      ${lessons.length ? `<div class="bar"><i style="width:${Math.round((done / lessons.length) * 100)}%"></i></div><div class="muted small" style="margin-top:6px">Пройдено ${done} из ${lessons.length}</div>` : ''}
    </a>`;
  }
  html += '<h2 class="group">Разделы</h2><div class="grid">';
  for (const s of sections) {
    const total = s.lessons.length;
    const d = s.lessons.filter((l) => l.done).length;
    html += `<a class="tile" href="#/section/${encodeURIComponent(s.slug)}"><span class="emoji">${esc(s.emoji || '📘')}</span><span class="name">${esc(s.title)}</span>
      <span class="meta">${total ? `${total} ${plural(total, 'урок', 'урока', 'уроков')}` : 'скоро'}${d ? ` · ${d} ✓` : ''}</span>
      ${total ? `<span class="bar"><i style="width:${Math.round((d / total) * 100)}%"></i></span>` : ''}</a>`;
  }
  html += '</div>';
  if (news.length) {
    html += '<h2 class="group">Новости</h2>' + news.slice(0, 2).map(newsItem).join('');
    if (news.length > 2) html += '<a class="btn light" href="#/news">Все новости</a>';
  }
  if (me.access && me.curator) {
    html += '<h2 class="group">Куратор</h2><div class="card"><h3>🤖 Спроси куратора</h3><p class="muted small" style="margin:0 0 12px">Напиши вопрос в чат с ботом: куратор ответит по материалам школы и подскажет нужный урок.</p><button class="btn light" data-action="close">Написать в чат</button></div>';
  }
  return { tab: 'home', html };
}

async function lessonsScreen() {
  const sections = await loadCatalog();
  let html = '<h1>Уроки</h1><input class="search" id="search" type="search" placeholder="Поиск по урокам" autocomplete="off"><div id="results"></div><div id="sections">';
  for (const s of sections) {
    html += `<h2 class="group">${esc(s.emoji)} ${esc(s.title)}</h2>`;
    html += s.lessons.length ? `<div class="list">${s.lessons.map(lessonRow).join('')}</div>` : '<div class="card muted small">Уроки появятся скоро</div>';
  }
  if (!sections.length) html += empty('📚', 'Уроки скоро появятся');
  html += '</div>';
  return { tab: 'lessons', html, after: bindSearch };
}

function bindSearch() {
  const input = document.getElementById('search');
  const results = document.getElementById('results');
  const sections = document.getElementById('sections');
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = input.value.trim();
      if (q.length < 2) {
        results.innerHTML = '';
        sections.hidden = false;
        return;
      }
      const { results: found } = await api(`/api/search?q=${encodeURIComponent(q)}`);
      const doneIds = new Set(allLessons().filter((l) => l.done).map((l) => l.id));
      sections.hidden = true;
      results.innerHTML = found.length
        ? `<div class="list">${found.map((l) => lessonRow({ ...l, done: doneIds.has(l.id) })).join('')}</div>`
        : empty('🔍', 'Ничего не нашлось');
    }, 250);
  });
}

async function sectionScreen(slug) {
  const sections = await loadCatalog();
  const s = sections.find((x) => x.slug === slug);
  if (!s) return { tab: 'lessons', html: empty('🤷', 'Раздел не найден'), back: '#/lessons' };
  const d = s.lessons.filter((l) => l.done).length;
  let html = `<div class="lesson-head"><div class="crumb">Раздел</div><h1>${esc(s.emoji)} ${esc(s.title)}</h1></div>`;
  if (s.description) html += `<p class="muted" style="margin:0 4px 14px">${esc(s.description)}</p>`;
  if (s.lessons.length) html += `<div class="bar" style="margin:0 4px 14px"><i style="width:${Math.round((d / s.lessons.length) * 100)}%"></i></div>`;
  html += s.lessons.length ? `<div class="list">${s.lessons.map(lessonRow).join('')}</div>` : empty('⏳', 'Уроки в этом разделе скоро появятся');
  if (!state.me.access && s.lessons.some((l) => l.locked)) html += paywallCard('Открой все уроки раздела');
  return { tab: 'lessons', html, back: '#/lessons' };
}

async function lessonScreen(id) {
  let data;
  try {
    data = await api(`/api/lessons/${id}`);
  } catch (error) {
    if (error.status === 402) {
      const l = error.body.lesson;
      return {
        tab: 'lessons', back: `#/section/${encodeURIComponent(l.sectionSlug)}`,
        html: `<div class="lesson-head"><div class="crumb">${esc(l.section)}</div><h1>${esc(l.title)}</h1></div>
          ${l.summary ? `<div class="prose"><p>${esc(l.summary)}</p></div>` : ''}${paywallCard('Урок для участников школы')}`,
      };
    }
    if (error.status === 404) return { tab: 'lessons', html: empty('🤷', 'Урок не найден'), back: '#/lessons' };
    throw error;
  }
  const { lesson: l, prev, next } = data;
  let html = `<div class="lesson-head"><div class="crumb">${esc(l.section)}</div><h1>${esc(l.title)}</h1></div>`;
  if (l.media) {
    const label = { video: '▶️ Смотреть видео', video_note: '▶️ Смотреть видео', audio: '🎧 Слушать', voice: '🎧 Слушать', photo: '🖼 Открыть картинку', document: '📎 Получить файл', animation: '▶️ Смотреть' }[l.media] || '📎 Получить материал';
    html += `<button class="btn" data-action="media" data-id="${l.id}" style="margin-bottom:12px">${label} в чате</button>`;
  }
  if (l.html.trim()) html += `<article class="prose">${l.html}</article>`;
  html += `<button class="btn ${l.done ? 'light' : ''}" data-action="done" data-id="${l.id}" data-done="${l.done ? 1 : 0}">${l.done ? '✓ Пройдено' : 'Отметить пройденным'}</button>`;
  html += '<div class="pager" style="margin-top:12px">';
  if (prev) html += `<a href="#/lesson/${prev.id}"><span>← Назад</span>${esc(prev.title)}</a>`;
  if (next) html += `<a class="next" href="#/lesson/${next.id}"><span>Дальше →</span>${esc(next.title)}</a>`;
  html += '</div>';
  return { tab: 'lessons', html, back: `#/section/${encodeURIComponent(l.sectionSlug)}` };
}

async function newsScreen() {
  const news = state.news || (await api('/api/news')).news;
  state.news = news;
  return { tab: 'news', html: `<h1>Новости</h1>${news.length ? news.map(newsItem).join('') : empty('📰', 'Новостей пока нет')}` };
}

async function meScreen() {
  const me = state.me;
  const sub = me.subscription;
  const lessons = allLessons();
  let html = `<h1>Профиль</h1>`;
  if (me.owner) html += '<div class="card"><h3>👑 Ты владелец школы</h3><p class="muted small" style="margin:0">Уроки и новости добавляй в боте: /lesson, /news. Цифры: /stats.</p></div>';
  if (sub && sub.expiresAt > Date.now()) {
    const until = fmtDate(sub.expiresAt, { day: 'numeric', month: 'long', year: 'numeric' });
    html += sub.status === 'cancelled'
      ? `<div class="card"><h3>Доступ до ${esc(until)}</h3><p class="muted small" style="margin:0 0 12px">Продление выключено. Включи снова, чтобы не потерять доступ.</p><button class="btn" data-action="pay">Продлить подписку</button></div>`
      : `<div class="card"><h3>✅ Подписка активна</h3><p class="muted small" style="margin:0 0 12px">Оплачено до ${esc(until)}</p><button class="btn light" data-action="pay">Управлять подпиской</button></div>`;
  } else if (!me.owner) {
    html += paywallCard('Подписки пока нет');
  }
  if (lessons.length) {
    const done = lessons.filter((l) => l.done).length;
    html += `<div class="card"><h3>Прогресс</h3><div class="bar"><i style="width:${Math.round((done / lessons.length) * 100)}%"></i></div><p class="muted small" style="margin:6px 0 0">Пройдено ${done} из ${lessons.length} ${plural(lessons.length, 'урока', 'уроков', 'уроков')}</p></div>`;
  }
  html += '<div class="list">';
  if (me.school.channelUrl) html += `<a class="row" href="${esc(me.school.channelUrl)}" data-action="tglink"><span class="ico">📣</span><span class="body"><span class="title">Канал школы</span></span><span class="chev">›</span></a>`;
  html += '<a class="row" href="#" data-action="close"><span class="ico">🤖</span><span class="body"><span class="title">Написать куратору</span><span class="sub">Вопросы в чате с ботом</span></span><span class="chev">›</span></a>';
  html += '</div>';
  return { tab: 'me', html };
}

// ── Router ──────────────────────────────────────────────
const ROUTES = [
  [/^#\/lesson\/(\d+)$/, (m) => lessonScreen(m[1])],
  [/^#\/section\/(.+)$/, (m) => sectionScreen(decodeURIComponent(m[1]))],
  [/^#\/lessons$/, () => lessonsScreen()],
  [/^#\/news$/, () => newsScreen()],
  [/^#\/me$/, () => meScreen()],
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
    // Back goes one level up (lesson → section → all lessons), whatever path led here.
    state.up = screen.back || '#/';
    if (tg?.BackButton) screen.back ? tg.BackButton.show() : tg.BackButton.hide();
    screen.after?.();
    window.scrollTo(0, 0);
  } catch (error) {
    if (id !== renderId) return;
    view.innerHTML = error.status === 401
      ? empty('🔐', 'Открой школу из Telegram, через кнопку в боте.')
      : `${empty('⚠️', 'Не получилось загрузить. Проверь интернет.')}<button class="btn light" data-action="retry">Повторить</button>`;
  }
}

// ── Actions ─────────────────────────────────────────────
document.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-action], .spoiler');
  if (!el) return;
  if (el.classList.contains('spoiler')) return el.classList.add('open');
  const action = el.dataset.action;
  if (action === 'pay') return openPay();
  if (action === 'retry') return render();
  if (action === 'close') { event.preventDefault(); return tg?.close ? tg.close() : null; }
  if (action === 'tglink') {
    event.preventDefault();
    return tg?.openTelegramLink && /^https:\/\/t\.me\//.test(el.href) ? tg.openTelegramLink(el.href) : window.open(el.href, '_blank');
  }
  if (action === 'done') {
    const done = el.dataset.done !== '1';
    el.disabled = true;
    try {
      await api(`/api/lessons/${el.dataset.id}/done`, { method: 'POST', body: JSON.stringify({ done }) });
      haptic(done ? 'medium' : 'light');
      if (done) try { tg?.HapticFeedback?.notificationOccurred('success'); } catch { /* old clients */ }
      el.dataset.done = done ? '1' : '0';
      el.textContent = done ? '✓ Пройдено' : 'Отметить пройденным';
      el.classList.toggle('light', done);
      await loadCatalog(true);
    } catch {
      toast('Не сохранилось, попробуй ещё раз');
    } finally {
      el.disabled = false;
    }
  }
  if (action === 'media') {
    el.disabled = true;
    try {
      await api(`/api/lessons/${el.dataset.id}/media`, { method: 'POST', body: '{}' });
      toast('Отправил в чат с ботом');
    } catch {
      toast('Не получилось отправить, попробуй ещё раз');
    } finally {
      el.disabled = false;
    }
  }
});

// Links inside lessons and news open outside the Mini App.
document.addEventListener('click', (event) => {
  const a = event.target.closest('.prose a[href]');
  if (!a) return;
  event.preventDefault();
  if (/^https:\/\/t\.me\//.test(a.href) && tg?.openTelegramLink) tg.openTelegramLink(a.href);
  else if (tg?.openLink) tg.openLink(a.href);
  else window.open(a.href, '_blank', 'noopener');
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
  const deep = openParam.match(/^lesson-(\d+)$/);
  // Drop Telegram's launch data from the hash: from here on the hash is the app's route.
  history.replaceState(null, '', `${location.pathname}${deep ? `#/lesson/${deep[1]}` : '#/'}`);
  window.addEventListener('hashchange', render);
  await render();
}

start();
