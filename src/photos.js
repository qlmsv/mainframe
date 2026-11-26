// Pictures inside an answer: a session puts a line [[фото: /full/path.png]] and the owner sees the
// image above the text in Telegram and in the pult (e.g. a post screenshot waiting for approval).
// Only images inside the owner's Assistant folder on this server, never anything else.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

export const PHOTO_LINE = /^\s*\[\[(?:фото|photo):\s*(.+?)\s*\]\]\s*$/i;
const BASE = path.dirname(ROOT);
const EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
export const TYPE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

// The usable picture paths of an answer, in order (at most 4).
export function photosOf(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = PHOTO_LINE.exec(line);
    if (!m) continue;
    const p = path.normalize(m[1].replace(/^~(?=\/)/, path.dirname(BASE)));
    let real;
    try { real = fs.realpathSync(p); } catch { continue; }
    if (!real.startsWith(BASE + path.sep) || !EXT.has(path.extname(real).toLowerCase())) continue;
    const st = fs.statSync(real);
    if (!st.isFile() || st.size > 10_000_000) continue;
    out.push(real);
    if (out.length >= 4) break;
  }
  return out;
}
export const stripPhotos = (text) => String(text || '').split('\n').filter((l) => !PHOTO_LINE.test(l)).join('\n');
