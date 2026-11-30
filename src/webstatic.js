import path from 'node:path';

// Files anyone may open: the dashboard shell (its data comes only through /api with a token),
// the setup wizard and two showcase pages with made-up numbers (/me/ is linked from the course bot).
// Everything else in public/ (drafts, design shots, the funnel map) needs the owner's token.
export const PUBLIC_FILES = new Set(['/', '/index.html', '/spark.js', '/icon.svg', '/icon-32.png', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest', '/sw.js', '/icon-96.png', '/icon-maskable-192.png', '/icon-maskable-512.png']);
// /glass/ is the dashboard shell (its data, like /app.js's, needs the token).
// /promo/ is the public page strangers see at / instead of the dashboard.
// /nekit/ is the assistant's self-presentation (30.11.2026), real numbers, no private data.
export const PUBLIC_DIRS = ['/setup/', '/me/', '/tour/', '/promo/', '/glass/', '/nekit/'];
export function staticPublic(pathname) {
  const p = path.posix.normalize(decodeURIComponent(String(pathname || '/')));
  if (p.includes('..')) return false;
  if (PUBLIC_FILES.has(p)) return true;
  return PUBLIC_DIRS.some((d) => p === d.slice(0, -1) || p.startsWith(d));
}
