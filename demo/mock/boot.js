// Demo pult: loads before the pult itself. Swaps fetch for the in-browser mainframe (server.js), keeps
// the live stream open, and shows a small corner badge «Демо. Данные вымышленные».
import { handle, onLive, resetDemo } from './server.js';

const realFetch = window.fetch.bind(window);
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const COVER = (seed) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6b4632"/><stop offset="1" stop-color="#d9a066"/></linearGradient></defs><rect width="800" height="800" fill="url(#g)"/><circle cx="400" cy="430" r="170" fill="#f3e6d6"/><circle cx="400" cy="430" r="140" fill="#7a4a2e"/><path d="M340 420c30-40 90-40 120 0-30 30-90 30-120 0z" fill="#f3e6d6" opacity=".85"/><text x="400" y="170" font-family="Inter,Arial" font-size="44" fill="#fff" text-anchor="middle">Демо-обложка ${seed}</text></svg>`;

function liveStream() {
  let off;
  const body = new ReadableStream({
    start(ctrl) {
      const enc = new TextEncoder();
      off = onLive((e) => { try { ctrl.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { off?.(); } });
    },
    cancel() { off?.(); },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  const u = new URL(url, location.origin);
  if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) return realFetch(input, init);
  if (u.pathname === '/api/events') return liveStream();
  const img = /^\/api\/(?:mkt\/posts\/(\d+)\/image|runs\/(\d+)\/photo\/\d+)$/.exec(u.pathname);
  if (img) return new Response(new Blob([COVER(img[1] || img[2])], { type: 'image/svg+xml' }), { status: 200 });
  const method = String(init.method || 'GET').toUpperCase();
  let body = null;
  try { body = init.body ? JSON.parse(init.body) : null; } catch { body = null; }
  await delay(method === 'GET' ? 60 + Math.random() * 120 : 150);
  const r = handle(method, u.pathname + u.search, body);
  return json(r.status, r.json);
};

// Default theme in the demo is «Стекло» (the visitor can switch it in the profile menu).
try {
  if (localStorage.getItem('pult-theme') == null) {
    localStorage.setItem('pult-theme', 'glass');
    document.documentElement.dataset.theme = 'glass';
  }
} catch { /* private mode */ }

// Sums are shown from the start (the eye button hides them again).
try { if (localStorage.getItem('mf_money') == null) localStorage.setItem('mf_money', '1'); } catch { /* private mode */ }

// No service worker in the demo: nothing to install, no push.
try { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('demo')); } catch { /* read-only in some browsers */ }

/* ---------------- Corner badge ---------------- */
function badge() {
  const css = document.createElement('style');
  css.textContent = `.demo-badge{position:fixed;z-index:9999;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:6px;padding:6px 8px 6px 11px;border-radius:999px;
background:rgba(30,22,18,.78);color:#f5ece4;font:500 12px/1.2 Inter,system-ui,sans-serif;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);box-shadow:0 4px 18px rgba(0,0,0,.25)}
.demo-badge a{color:inherit;text-decoration:none}.demo-badge a:hover{text-decoration:underline}.demo-badge .db-more{color:#ffd29a}
.demo-badge button{all:unset;cursor:pointer;padding:3px 7px;border-radius:999px;background:rgba(255,255,255,.12);font-size:11px}.demo-badge button:hover{background:rgba(255,255,255,.22)}
.demo-badge button:focus-visible,.demo-badge a:focus-visible{outline:2px solid #ffd29a;outline-offset:2px}
@media (max-width:760px){.demo-badge{left:10px;bottom:calc(92px + env(safe-area-inset-bottom));padding:4px 6px 4px 9px;font-size:11px}.demo-badge .db-more{display:none}}`;
  document.head.appendChild(css);
  const b = document.createElement('div');
  b.className = 'demo-badge'; b.setAttribute('role', 'note');
  b.innerHTML = '<a href="https://everydayagent.app" target="_blank" rel="noopener" title="everydayagent.app">Демо. Данные вымышленные<span class="db-more"> · everydayagent.app</span></a><button type="button" title="Вернуть демо к началу">Сбросить</button>';
  b.querySelector('button').addEventListener('click', () => { resetDemo(); location.reload(); });
  document.body.appendChild(b);
}
if (document.body) badge(); else addEventListener('DOMContentLoaded', badge);
