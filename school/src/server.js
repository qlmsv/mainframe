// HTTP: the Mini App's files and API, Tribute's webhook, and a health check for the deploy.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT } from './config.js';
import { verifyInitData } from './telegram-auth.js';
import { SIGNATURE_HEADER, handleWebhook, verifySignature } from './tribute.js';

const PUBLIC_DIR = path.join(ROOT, 'public');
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
 *   curatorEnabled?: boolean, sendLessonMedia?: (chatId: number, lesson: any) => Promise<boolean>,
 *   onPayment?: (result: any) => Promise<void>|void, log?: (...a: any[]) => void }} deps
 */
export function createServer({ config, store, curatorEnabled = false, sendLessonMedia, onPayment, log = console.log }) {
  const { school } = config;

  function auth(req) {
    const header = String(req.headers.authorization || '');
    const user = header.startsWith('tma ') ? verifyInitData(header.slice(4), config.botToken) : null;
    if (!user) throw new HttpError(401, 'unauthorized');
    store.touchUser(user);
    return user;
  }

  const canRead = (user, lesson) => Boolean(lesson.free) || store.hasAccess(user.id) || config.ownerIds.includes(user.id);

  // ── API routes ────────────────────────────────────────
  const routes = [
    ['GET', /^\/api\/me$/, (req) => {
      const user = auth(req);
      const sub = store.subscription(user.id);
      const owner = config.ownerIds.includes(user.id);
      return {
        user: { id: user.id, firstName: user.first_name ?? '' },
        access: store.hasAccess(user.id) || owner,
        owner,
        subscription: sub ? { status: sub.status, expiresAt: Number(sub.expires_at) } : null,
        school: { name: school.name, price: school.price, payUrl: school.payUrl, channelUrl: school.channelUrl },
        curator: curatorEnabled,
      };
    }],
    ['GET', /^\/api\/catalog$/, (req) => {
      const user = auth(req);
      const access = store.hasAccess(user.id) || config.ownerIds.includes(user.id);
      const sections = store.catalog(user.id).map((s) => ({
        slug: s.slug, title: s.title, emoji: s.emoji, description: s.description,
        lessons: s.lessons.map((l) => ({ ...l, locked: !access && !l.free })),
      }));
      return { sections };
    }],
    ['GET', /^\/api\/lessons\/(\d+)$/, (req, m) => {
      const user = auth(req);
      const l = store.lesson(Number(m[1]));
      if (!l) throw new HttpError(404, 'not-found');
      const section = store.sections().find((s) => s.slug === l.section);
      const brief = { id: Number(l.id), title: l.title, summary: l.summary, section: section?.title ?? '', sectionSlug: l.section, free: Boolean(l.free) };
      if (!canRead(user, l)) return { status: 402, body: { error: 'paywall', lesson: brief } };
      const done = store.catalog(user.id).some((s) => s.lessons.some((x) => x.id === Number(l.id) && x.done));
      return { lesson: { ...brief, html: l.html, media: l.media_type || null, done }, ...store.neighbours(Number(l.id)) };
    }],
    ['POST', /^\/api\/lessons\/(\d+)\/done$/, async (req, m) => {
      const user = auth(req);
      const l = store.lesson(Number(m[1]));
      if (!l) throw new HttpError(404, 'not-found');
      if (!canRead(user, l)) throw new HttpError(402, 'paywall');
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      store.setDone(user.id, Number(l.id), body.done !== false);
      return { ok: true };
    }],
    ['POST', /^\/api\/lessons\/(\d+)\/media$/, async (req, m) => {
      const user = auth(req);
      const l = store.lesson(Number(m[1]));
      if (!l || !l.media_file_id) throw new HttpError(404, 'not-found');
      if (!canRead(user, l)) throw new HttpError(402, 'paywall');
      if (!sendLessonMedia) throw new HttpError(503, 'bot-offline');
      await sendLessonMedia(user.id, l);
      return { ok: true };
    }],
    ['GET', /^\/api\/news$/, (req) => {
      auth(req);
      return { news: store.news(50).map((n) => ({ id: Number(n.id), html: n.html, createdAt: Number(n.created_at) })) };
    }],
    ['GET', /^\/api\/search$/, (req) => {
      const user = auth(req);
      const query = new URL(req.url, 'http://x').searchParams.get('q')?.trim().toLowerCase().replace(/ё/g, 'е') ?? '';
      if (query.length < 2) return { results: [] };
      const access = store.hasAccess(user.id) || config.ownerIds.includes(user.id);
      const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е');
      const results = [];
      for (const l of store.lessons()) {
        const inTitle = norm(l.title).includes(query);
        if (!inTitle && !norm(l.text).includes(query)) continue;
        results.push({ id: Number(l.id), title: l.title, summary: l.summary, locked: !access && !l.free, rank: inTitle ? 0 : 1 });
      }
      results.sort((a, b) => a.rank - b.rank);
      return { results: results.slice(0, 30).map(({ rank, ...r }) => r) };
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
