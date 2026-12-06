// Lessons kept as Markdown files: content/<NN-section>/_section.md and content/<NN-section>/<NN-lesson>.md.
// The number prefix sets the order and is not part of the slug. Files are synced into the database
// at start and on /reload; lessons the owner adds through the bot live only in the database.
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

const order = (name) => {
  const m = name.match(/^(\d+)[-_ ]?(.*)$/);
  return m ? { position: Number(m[1]), slug: m[2] || m[1] } : { position: 1000, slug: name };
};

/**
 * @param {import('./store.js').Store} store
 * @param {string} dir
 * @returns {{ sections: number, lessons: number, changed: number, removed: number }}
 */
export function syncContent(store, dir) {
  const result = { sections: 0, lessons: 0, changed: 0, removed: 0 };
  if (!fs.existsSync(dir)) return result;
  const seen = new Set();
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.'));
  for (const folder of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    const { position, slug: section } = order(folder.name);
    const sectionDir = path.join(dir, folder.name);
    const sectionFile = path.join(sectionDir, '_section.md');
    const { meta, body } = fs.existsSync(sectionFile) ? parseFrontmatter(fs.readFileSync(sectionFile, 'utf8')) : { meta: {}, body: '' };
    store.upsertSection({
      slug: section,
      title: String(meta.title || section),
      emoji: String(meta.emoji || ''),
      description: String(meta.description || body.trim()),
      position: Number(meta.position ?? position) || 0,
    });
    result.sections++;

    const files = fs.readdirSync(sectionDir).filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort();
    for (const file of files) {
      const raw = fs.readFileSync(path.join(sectionDir, file), 'utf8');
      const digest = crypto.createHash('sha1').update(`${section}\n${raw}`).digest('hex');
      const { position: lessonPosition, slug: name } = order(file.replace(/\.md$/, ''));
      const slug = `${section}/${name}`;
      seen.add(slug);
      result.lessons++;
      if (store.lessonBySlug(slug)?.digest === digest) continue;
      const { meta: lm, body: lb } = parseFrontmatter(raw);
      const html = markdownToHtml(lb);
      const text = htmlToText(html);
      store.upsertLesson({
        slug, section, html, text, digest, source: 'file',
        title: String(lm.title || name),
        summary: String(lm.summary || summarize(text)),
        free: lm.free === true,
        position: Number(lm.position ?? lessonPosition) || 0,
      });
      result.changed++;
    }
  }
  // A file that was deleted takes its lesson with it; lessons added through the bot stay.
  for (const l of store.lessons()) {
    if (l.source === 'file' && !seen.has(String(l.slug)) && store.deleteLesson(Number(l.id))) result.removed++;
  }
  return result;
}
