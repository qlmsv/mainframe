// HTTP: the Mini App's files and API, Tribute's webhook, and a health check for the deploy.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT } from './config.js';
import { verifyInitData } from './telegram-auth.js';
import { SIGNATURE_HEADER, handleWebhook, verifySignature } from './tribute.js';

const PUBLIC_DIR = path.join(ROOT, 'public');
/** The rubric shown as its own news block on the home screen rather than as a section. */
export const NEWS_RUBRIC = 'news';
const MAX_BODY = 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'too-large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(json ? JSON.stringify(body) : body);
}

/**
 * @param {{ config: import('./config.js').Config, store: import('./store.js').Store,
 *   curatorEnabled?: boolean, sendPostMedia?: (chatId: number, post: any) => Promise<boolean>,
 *   onPayment?: (result: any) => Promise<void>|void, log?: (...a: any[]) => void }} deps
 */
export function createServer({ config, store, curatorEnabled = false, sendPostMedia, onPayment, log = console.log }) {
  const { school } = config;

  function auth(req) {
    const header = String(req.headers.authorization || '');
    const user = header.startsWith('tma ') ? verifyInitData(header.slice(4), config.botToken) : null;
    if (!user) throw new HttpError(401, 'unauthorized');
    store.touchUser(user);
    return user;
  }

  const fullAccess = (user) => store.hasAccess(user.id) || config.ownerIds.includes(user.id);
  const canRead = (user, post) => Boolean(post.free) || fullAccess(user);

  function rubricIndex() {
    return new Map(store.rubrics().map((r) => [r.slug, { slug: r.slug, title: r.title, emoji: r.emoji }]));
  }

  /** What a list shows about a post: never its body. */
  function card(p, rubrics, access) {
    return {
      id: Number(p.id), title: String(p.title), summary: String(p.summary), rubric: rubrics.get(p.rubric) ?? null,
      media: p.media_type || null, free: Boolean(p.free), locked: !access && !p.free, createdAt: Number(p.created_at),
    };
  }

  async function findReadable(req, m) {
    const user = auth(req);
    const p = store.post(Number(m[1]));
    if (!p) throw new HttpError(404, 'not-found');
    if (!canRead(user, p)) throw new HttpError(402, 'paywall');
    return { user, p };
  }

  // ── API routes ────────────────────────────────────────
  const routes = [
    ['GET', /^\/api\/me$/, (req) => {
      const user = auth(req);
      const sub = store.subscription(user.id);
      const owner = config.ownerIds.includes(user.id);
      return {
        user: { id: user.id, firstName: user.first_name ?? '' },
        access: fullAccess(user),
        owner,
        subscription: sub ? { status: sub.status, expiresAt: Number(sub.expires_at) } : null,
        school: { name: school.name, price: school.price, payUrl: school.payUrl, channelUrl: school.channelUrl },
        curator: curatorEnabled,
      };
    }],
    ['GET', /^\/api\/home$/, (req) => {
      const user = auth(req);
      const rubrics = rubricIndex();
      const access = fullAccess(user);
      const cards = (rows) => rows.map((p) => card(p, rubrics, access));
      return {
        start: cards(store.pinned()),
        recent: cards(store.recentlyViewed(user.id, 3)),
        sections: store.rubrics().filter((r) => r.slug !== NEWS_RUBRIC),
        news: cards(store.feed({ rubric: NEWS_RUBRIC, limit: 3 })),
        fresh: cards(store.feed({ limit: 12 }).filter((p) => p.rubric !== NEWS_RUBRIC).slice(0, 4)),
      };
    }],
    ['GET', /^\/api\/my$/, (req) => {
      const user = auth(req);
      const rubrics = rubricIndex();
      const access = fullAccess(user);
      return {
        bookmarks: store.bookmarks(user.id).map((p) => card(p, rubrics, access)),
        recent: store.recentlyViewed(user.id, 10).map((p) => card(p, rubrics, access)),
      };
    }],
    ['POST', /^\/api\/posts\/(\d+)\/bookmark$/, async (req, m) => {
      const user = auth(req);
      const p = store.post(Number(m[1]));
      if (!p) throw new HttpError(404, 'not-found');
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      store.setBookmark(user.id, Number(p.id), body.on !== false);
      return { ok: true, bookmarked: body.on !== false };
    }],
    ['GET', /^\/api\/rubrics$/, (req) => {
      auth(req);
      return { rubrics: store.rubrics() };
    }],
    ['GET', /^\/api\/feed$/, (req) => {
      const user = auth(req);
      const params = new URL(req.url, 'http://x').searchParams;
      const cursor = (params.get('before') || '').match(/^(\d+):(\d+)$/);
      const limit = Math.min(Math.max(Number(params.get('limit')) || 20, 1), 50);
      const page = store.feed({
        rubric: params.get('rubric') || null,
        limit: limit + 1,
        before: cursor ? { createdAt: Number(cursor[1]), id: Number(cursor[2]) } : null,
      });
      const rubrics = rubricIndex();
      const access = fullAccess(user);
      const posts = page.slice(0, limit).map((p) => card(p, rubrics, access));
      const last = posts.at(-1);
      return { posts, next: page.length > limit && last ? `${last.createdAt}:${last.id}` : null };
    }],
    ['GET', /^\/api\/posts\/(\d+)$/, (req, m) => {
      const user = auth(req);
      const p = store.post(Number(m[1]));
      if (!p) throw new HttpError(404, 'not-found');
      const rubrics = rubricIndex();
      const access = fullAccess(user);
      const brief = card(p, rubrics, access);
      if (!canRead(user, p)) return { status: 402, body: { error: 'paywall', post: brief } };
      store.markViewed(user.id, Number(p.id));
      const more = store.feed({ rubric: String(p.rubric), limit: 4 })
        .filter((x) => Number(x.id) !== Number(p.id)).slice(0, 3).map((x) => card(x, rubrics, access));
      return { post: { ...brief, html: String(p.html), bookmarked: store.isBookmarked(user.id, Number(p.id)) }, more };
    }],
    ['POST', /^\/api\/posts\/(\d+)\/media$/, async (req, m) => {
      const { user, p } = await findReadable(req, m);
      if (!p.media_file_id) throw new HttpError(404, 'no-media');
      if (!sendPostMedia) throw new HttpError(503, 'bot-offline');
      await sendPostMedia(user.id, p);
      return { ok: true };
    }],
    ['GET', /^\/api\/search$/, (req) => {
      const user = auth(req);
      const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е');
      const query = norm(new URL(req.url, 'http://x').searchParams.get('q')?.trim() ?? '');
      if (query.length < 2) return { results: [] };
      const rubrics = rubricIndex();
      const access = fullAccess(user);
      const hits = [];
      for (const p of store.posts()) {
        const inTitle = norm(p.title).includes(query);
        if (inTitle || norm(p.text).includes(query)) hits.push({ p, rank: inTitle ? 0 : 1 });
      }
      // Title matches first; within each group the feed's newest-first order stays (sort is stable).
      hits.sort((a, b) => a.rank - b.rank);
      return { results: hits.slice(0, 30).map(({ p }) => card(p, rubrics, access)) };
    }],
  ];

  async function handleTribute(req, res) {
    const raw = await readBody(req);
    if (!verifySignature(raw, req.headers[SIGNATURE_HEADER], config.tribute.apiKey)) {
      log('tribute webhook: bad signature');
      return send(res, 401, { error: 'invalid-signature' });
    }
    const result = handleWebhook(store, raw.toString('utf8'), { subscriptionIds: config.tribute.subscriptionIds });
    log(`tribute webhook: ${result.event ?? '?'} → ${result.action}${result.tgId ? ` (${result.tgId})` : ''}`);
    send(res, result.status, { ok: result.ok, action: result.action });
    if (result.ok && onPayment) Promise.resolve(onPayment(result)).catch((e) => log('payment notice failed:', e?.message));
  }

  function serveStatic(req, res, pathname) {
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = path.resolve(PUBLIC_DIR, rel);
    if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return send(res, 404, 'Not found');
    }
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    // The page is small and changes with each deploy: always fresh, no stale app in Telegram's webview.
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url || '/', 'http://x');
    try {
      if (pathname === '/health') return send(res, 200, { ok: true });
      if (pathname === '/tribute/webhook' && req.method === 'POST') return await handleTribute(req, res);
      if (pathname.startsWith('/api/')) {
        for (const [method, re, fn] of routes) {
          const m = pathname.match(re);
          if (m && method === req.method) {
            const out = await fn(req, m);
            return out && 'status' in out && 'body' in out ? send(res, out.status, out.body) : send(res, 200, out);
          }
        }
        return send(res, 404, { error: 'not-found' });
      }
      if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, pathname);
      return send(res, 405, { error: 'method-not-allowed' });
    } catch (error) {
      if (error instanceof HttpError) return send(res, error.status, { error: error.message });
      if (error instanceof SyntaxError) return send(res, 400, { error: 'bad-json' });
      log('http error:', error);
      if (!res.headersSent) send(res, 500, { error: 'internal' });
    }
  });
  return server;
}
