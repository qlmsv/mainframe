// Service worker of the installed pult: shows web push notifications, opens the right place on a
// tap, keeps the app icon badge (decisions waiting), and lets the shell open without a network.
// The API is never cached: data always comes live from the mainframe.
const SHELL = 'pult-shell-v14';
// The pult is split into ES modules: every one of them is part of the offline shell.
const MODULES = ['context.js', 'api.js', 'app.js', 'auth.js', 'base.js', 'data.js', 'drawers/drawers.js', 'drawers/edit.js', 'drawers/items.js', 'drawers/project.js', 'events.js', 'fab.js', 'format.js', 'icons.js', 'live.js', 'notify.js', 'parts.js', 'render.js', 'state.js', 'ui.js', 'undo.js', 'views/crm.js', 'views/dash.js', 'views/deals.js', 'views/finance.js', 'views/home.js', 'views/inbox.js', 'views/install.js', 'views/marketing.js', 'views/marketing-overview.js', 'views/marketing-day.js', 'views/meeting.js', 'views/pipeline.js', 'marketing-metrics.js', 'views/schedule.js', 'views/school.js', 'views/social.js', 'views/social-net.js', 'views/system.js', 'views/team.js', 'views/todos.js', 'views/trading.js', 'views/chat.js', 'vendor/marked.esm.js'];
const ASSETS = ['/glass/style.css?v=20261213-chat2', '/glass/chat.css?v=20261213-chat2', '/glass/app.js?v=20261213-chat2', '/glass/index.html', '/glass/style.css', '/glass/chat.css', '/glass/theme.js', '/icon-192.png', ...MODULES.map((m) => `/glass/${m}`)];
const OPTIONAL_ASSETS = ['/spark.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then(async (cache) => {
    await cache.addAll(ASSETS);
    await Promise.allSettled(OPTIONAL_ASSETS.map((asset) => cache.add(asset)));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pult-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network first, the cached copy only when offline. Pages fall back to the cached shell.
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const page = req.mode === 'navigate';
  if (page ? !['/', '/index.html', '/app', '/app/', '/glass', '/glass/', '/glass/index.html'].includes(url.pathname) : !ASSETS.includes(url.pathname) && !OPTIONAL_ASSETS.includes(url.pathname)) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && !page) caches.open(SHELL).then((c) => c.put(req, res.clone())).catch(() => {});
      return res;
    } catch {
      const hit = await (await caches.open(SHELL)).match(page ? '/glass/index.html' : req);
      return hit || new Response('Нет связи с мейнфреймом', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  })());
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Пульт', body: e.data?.text() || '' }; }
  const badge = Number(d.badge) || 0;
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Пульт', {
      body: d.body || '',
      tag: d.tag || undefined,
      renotify: Boolean(d.tag),
      icon: '/icon-192.png',
      badge: '/icon-96.png',
      data: { url: d.url || '/app#home' },
    }),
    // The app icon shows how many decisions wait (where the system supports badges).
    self.navigator.setAppBadge ? (badge ? self.navigator.setAppBadge(badge) : self.navigator.clearAppBadge()).catch(() => {}) : null,
  ]));
});

// A tap opens the pult on the place the notification is about: an open window is reused.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/app#home', location.origin);
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find((c) => new URL(c.url).origin === location.origin);
    if (w) {
      w.postMessage({ nav: url.hash.slice(1) || 'home' });
      return w.focus();
    }
    return self.clients.openWindow(url.href);
  })());
});
