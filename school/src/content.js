// Posts kept as Markdown files: content/<NN-rubric>/_rubric.md and content/<NN-rubric>/<name>.md.
// The number prefix of a rubric folder sets the rubric order and is not part of the slug. Files are
// synced into the database at start and on /reload; what the owner publishes through the bot lives
// only in the database.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { htmlToText, markdownToHtml, summarize } from './format.js';

/** `---\nkey: value\n---\nbody` → { meta, body }. Values stay strings; "true"/"false" become booleans. */
export function parseFrontmatter(src) {
  const text = String(src).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].trim().replace(/^(["'])(.*)\1$/, '$2');
    meta[kv[1]] = value === 'true' ? true : value === 'false' ? false : value;
  }
  return { meta, body: text.slice(m[0].length) };
}

const DAY = 24 * 60 * 60 * 1000;

const order = (name) => {
  const m = name.match(/^(\d+)[-_ ]?(.*)$/);
  return m ? { position: Number(m[1]), slug: m[2] || m[1] } : { position: 1000, slug: name };
};

/**
 * @param {import('./store.js').Store} store
 * @param {string} dir
 * @returns {{ rubrics: number, posts: number, changed: number, removed: number }}
 */
export function syncContent(store, dir) {
  const result = { rubrics: 0, posts: 0, changed: 0, removed: 0 };
  if (!fs.existsSync(dir)) return result;
  const seen = new Set();
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.'));
  for (const folder of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    const { position, slug: rubric } = order(folder.name);
    const rubricDir = path.join(dir, folder.name);
    const rubricFile = path.join(rubricDir, '_rubric.md');
    const { meta, body } = fs.existsSync(rubricFile) ? parseFrontmatter(fs.readFileSync(rubricFile, 'utf8')) : { meta: {}, body: '' };
    store.upsertRubric({
      slug: rubric,
      title: String(meta.title || rubric),
      emoji: String(meta.emoji || ''),
      description: String(meta.description || body.trim()),
      position: Number(meta.position ?? position) || 0,
    });
    result.rubrics++;

    const files = fs.readdirSync(rubricDir).filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort();
    for (const file of files) {
      const raw = fs.readFileSync(path.join(rubricDir, file), 'utf8');
      const digest = crypto.createHash('sha1').update(`${rubric}\n${raw}`).digest('hex');
      const slug = `${rubric}/${file.replace(/\.md$/, '')}`;
      seen.add(slug);
      result.posts++;
      if (store.postBySlug(slug)?.digest === digest) continue;
      const { meta: pm, body: pb } = parseFrontmatter(raw);
      const html = markdownToHtml(pb);
      const text = htmlToText(html);
      // `date: 2026-12-06` puts the post at that place in the feed; without it, the first sync's time.
      const date = pm.date ? Date.parse(String(pm.date)) : NaN;
      store.upsertPost({
        slug, rubric, html, text, digest, source: 'file',
        title: String(pm.title || slug),
        summary: String(pm.summary || summarize(text)),
        free: pm.free === true,
        pinned: pm.start === true,
        createdAt: Number.isFinite(date) ? date + DAY / 2 : null,
      });
      result.changed++;
    }
  }
  // A file that was deleted takes its post with it; posts published through the bot stay.
  for (const p of store.posts()) {
    if (p.source === 'file' && !seen.has(String(p.slug)) && store.deletePost(Number(p.id))) result.removed++;
  }
  return result;
}
