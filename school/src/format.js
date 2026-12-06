// Turning lesson sources into safe HTML: Markdown files from content/ and Telegram posts
// (text plus entities) that the owner forwards to the bot. Only tags we create ever reach
// the page; every piece of source text is escaped.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Links only to the web and Telegram; anything else (javascript:, data:) becomes plain text. */
export function safeUrl(url) {
  const u = String(url || '').trim();
  if (/^(https?:\/\/|tg:\/\/)/i.test(u)) return u;
  if (/^t\.me\//i.test(u)) return `https://${u}`;
  return null;
}

const link = (url, inner) => {
  const href = safeUrl(url);
  return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${inner}</a>` : inner;
};

// ── Markdown (the subset lessons need) ─────────────────────
function inline(src) {
  // Code spans and links are set aside first, so emphasis never reaches into them.
  const kept = [];
  const keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  let s = String(src).replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`));
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, text, url) => keep(link(url, escapeHtml(text))));
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, pre, url) => pre + keep(link(url, escapeHtml(url))));
  s = escapeHtml(s);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<i>$2</i>');
  s = s.replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, '$1<i>$2</i>');
  s = s.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)]);
}

/** @param {string} md */
export function markdownToHtml(md) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null; // { tag, items }
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  const flush = () => { flushPara(); flushList(); };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      flush();
      const body = [];
      while (++i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i]);
      out.push(`<pre><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flush();
      const level = Math.min(heading[1].length + 1, 4);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) { flush(); out.push('<hr>'); continue; }
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      flush();
      const body = [quote[1]];
      while (i + 1 < lines.length && /^>/.test(lines[i + 1])) body.push(lines[++i].replace(/^>\s?/, ''));
      out.push(`<blockquote>${body.map(inline).join('<br>')}</blockquote>`);
      continue;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const tag = bullet ? 'ul' : 'ol';
      if (list && list.tag !== tag) flushList();
      list ??= { tag, items: [] };
      list.items.push((bullet || numbered)[1]);
      continue;
    }
    flushList();
    para.push(line);
  }
  flush();
  return out.join('\n');
}

// ── Telegram text + entities ───────────────────────────────
const ENTITY_TAGS = {
  bold: ['<b>', '</b>'],
  italic: ['<i>', '</i>'],
  underline: ['<u>', '</u>'],
  strikethrough: ['<s>', '</s>'],
  spoiler: ['<span class="spoiler">', '</span>'],
  code: ['<code>', '</code>'],
  pre: ['<pre><code>', '</code></pre>'],
  blockquote: ['<blockquote>', '</blockquote>'],
  expandable_blockquote: ['<blockquote>', '</blockquote>'],
};

/**
 * Telegram's formatting entities to HTML. Offsets are UTF-16 code units, which is exactly how
 * JavaScript strings index, so slicing works as is.
 * @param {string} text
 * @param {Array<{type: string, offset: number, length: number, url?: string}>} [entities]
 */
export function telegramToHtml(text, entities = []) {
  const src = String(text || '');
  const opens = new Map();
  const closes = new Map();
  const add = (map, at, tag, front) => {
    const list = map.get(at) ?? [];
    if (front) list.unshift(tag); else list.push(tag);
    map.set(at, list);
  };
  // Longer entities open first and close last, so tags nest properly.
  const sorted = [...entities].sort((a, b) => a.offset - b.offset || b.length - a.length);
  for (const e of sorted) {
    let pair = ENTITY_TAGS[e.type];
    if (e.type === 'text_link') {
      const href = safeUrl(e.url);
      if (href) pair = [`<a href="${escapeHtml(href)}" target="_blank" rel="noopener">`, '</a>'];
    } else if (e.type === 'url') {
      const href = safeUrl(src.slice(e.offset, e.offset + e.length));
      if (href) pair = [`<a href="${escapeHtml(href)}" target="_blank" rel="noopener">`, '</a>'];
    }
    if (!pair) continue;
    add(opens, e.offset, pair[0], false);
    add(closes, e.offset + e.length, pair[1], true);
  }
  let html = '';
  for (let i = 0; i <= src.length; i++) {
    html += (closes.get(i) ?? []).join('');
    if (i === src.length) break;
    html += (opens.get(i) ?? []).join('');
    const ch = src[i];
    html += ch === '\n' ? '<br>' : escapeHtml(ch);
  }
  return html;
}

/** Plain text for search and for the curator. */
export function htmlToText(html) {
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h\d|li|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[m])
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A short teaser for lists: the first sentence or two, cut at a word. */
export function summarize(text, max = 140) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).trim()}…`;
}
