import { Marked } from '../public/glass/vendor/marked.esm.js';
import { e, btn, fold, row, offline } from './core.js';
const md = new Marked({ breaks: true, gfm: true, async: false });
md.use({
  renderer: {
    html(token) {
      return e(token.raw);
    },
    image(token) {
      return e(token.text);
    },
    link(token) {
      const caption = this.parser.parseInline(token.tokens);
      if (offline || !/^https?:\/\//i.test(token.href)) return caption;
      return `<a rel="noopener noreferrer" target="_blank" href="${e(token.href)}">${caption}</a>`;
    },
    code(token) {
      return `<pre>${btn('Скопировать код', () => navigator.clipboard.writeText(token.text), 'soft')}<code>${e(token.text)}</code></pre>`;
    },
  },
});
export function rich(value) {
  try {
    return md.parse(value);
  } catch {
    return e(value);
  }
}
export function promptText(r) {
  const [caption, attachments] = String(r.prompt || '').split(
    '\n\nВложения (открой через Read, это скриншоты или файлы от владельца):\n',
  );
  return [
    caption,
    ...(attachments || '')
      .split('\n')
      .filter(Boolean)
      .map((f) => '📎 ' + f.split('/').pop()),
  ].join('\n');
}
export function resultParts(r, ask) {
  const cells = (r.events || []).filter((v) => v.kind === 'text').map((v) => v.content);
  const live = ['running', 'queued'].includes(r.status);
  const raw = live ? cells.join('\n') : r.result || cells.at(-1) || ask?.text || '';
  const copies = [],
    choices = [],
    lines = [];
  let photos = 0;
  for (const line of String(raw).split('\n')) {
    const marker = /^\[\[([^:\]]+)(?::\s*(.*))?\]\]$/.exec(line.trim());
    if (!marker) {
      lines.push(line);
      continue;
    }
    const [, name, detail = ''] = marker;
    if (/^(кнопки|buttons)$/i.test(name))
      choices.push(
        ...detail
          .split('|')
          .map((x) => x.trim())
          .filter(Boolean),
      );
    else if (/^(копировать|copy)$/i.test(name)) {
      const [title, ...rest] = detail.split('|');
      copies.push(btn(e(title), () => navigator.clipboard.writeText(rest.join('|').trim()), 'soft'));
    } else if (/^(фото|photo)$/i.test(name)) photos++;
    else if (/^(реакция|react)$/i.test(name)) lines.push(detail);
  }
  const steps = (r.events || [])
    .filter((t) => ['tool', 'text'].includes(t.kind))
    .map((t) =>
      t.kind === 'text'
        ? t.content
        : (() => {
            try {
              return JSON.parse(t.content).name || 'Действие';
            } catch {
              return 'Действие';
            }
          })(),
    );
  const events =
    steps.length > 1 ? fold('Ход работы', steps.map((t) => row(String(t).slice(0, 300))).join('')) : '';
  const attachments = Array.from({ length: Math.min(photos, 10) }, (_, i) =>
    btn(
      'Фото ' + (i + 1),
      async (el) => {
        if (offline) return;
        const resp = await fetch('/api/runs/' + encodeURIComponent(r.id) + '/photo/' + i, {
          credentials: 'same-origin',
          headers: { 'x-mf-client': '1', 'x-tg-init-data': window.Telegram?.WebApp?.initData || '' },
        });
        if (!resp.ok) throw Error('Не удалось открыть изображение');
        const image = new Image();
        image.alt = 'Изображение ' + (i + 1);
        image.className = 'cover';
        const src = URL.createObjectURL(await resp.blob());
        image.onload = image.onerror = () => URL.revokeObjectURL(src);
        image.src = src;
        el.replaceWith(image);
      },
      'soft',
    ),
  ).join('');
  return {
    text: lines.join('\n').trim(),
    choices,
    extras: events + copies.join('') + (offline ? '' : attachments),
  };
}
