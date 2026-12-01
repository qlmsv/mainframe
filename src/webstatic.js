import fs from 'node:fs';
import path from 'node:path';

// Files anyone may open: the dashboard shell (its data comes only through /api with a token),
// the setup wizard and showcase pages with made-up numbers.
// Everything else in public/ (drafts, design shots, the funnel map) needs the owner's token.
export const PUBLIC_FILES = new Set(['/', '/index.html', '/spark.js', '/icon.svg', '/icon-32.png', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest', '/sw.js', '/icon-96.png', '/icon-maskable-192.png', '/icon-maskable-512.png']);
// /glass/ is the dashboard shell (its data, like /app.js's, needs the token).
// /promo/ is the public page strangers see at / instead of the dashboard (if there is one).
export const PUBLIC_DIRS = ['/setup/', '/me/', '/tour/', '/promo/', '/glass/'];
export function staticPublic(pathname) {
  const p = path.posix.normalize(decodeURIComponent(String(pathname || '/')));
  if (p.includes('..')) return false;
  if (PUBLIC_FILES.has(p)) return true;
  return PUBLIC_DIRS.some((d) => p === d.slice(0, -1) || p.startsWith(d));
}

// The owner's own public pages live in personal/public/ (kept out of git) and are served over
// public/: a file there wins over the same path in public/, and anyone may open it, like /promo/.
// roots: folders in order of priority. Returns { root, file } for a file, { root, dir } for a folder
// (its index.html is file, null if it has none), or null when no root has the path.
export function resolveStatic(roots, pathname) {
  let p;
  try { p = path.posix.normalize(decodeURIComponent(String(pathname || '/'))); } catch { return null; }
  if (p.includes('..') || p.includes('\0')) return null;
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    const full = path.normalize(path.join(root, p));
    if (full !== root && !full.startsWith(root + path.sep)) continue;
    if (!fs.existsSync(full)) continue;
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (p === '/') continue;
      const index = path.join(full, 'index.html');
      return { root, dir: full, file: fs.existsSync(index) ? index : null };
    }
    return { root, file: full };
  }
  return null;
}
