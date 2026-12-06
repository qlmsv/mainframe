// Pure parts of the daily content pipeline (src/pipeline.js): which competitor posts become today's
// topics, which style each network gets, and the prompts. No database, no Telegram, no Claude here,
// so it is tested on its own (test/pipeline.test.js) and shown by scripts/pipeline-dry.mjs.

// Posts the pipeline writes every day. «blog» is the SEO article for the site, kept apart from the
// social drafts (table content_articles), because the studio would hand any unknown network to Metricool.
export const PIPELINE_NETWORKS = ['threads', 'linkedin', 'telegram'];

// Styles rotate so the same network does not get the same kind of post two days in a row, and the
// networks differ from each other on the same day. ДОГАДКА: набор стилей мой, владелец его не задавал.
export const STYLES = [
  { id: 'story', name: 'История', hint: 'короткая история или наблюдение, из которого вырастает вывод; начни с момента, а не с тезиса' },
  { id: 'howto', name: 'Разбор по шагам', hint: 'практичный разбор: что сделать по шагам (3–5 шагов), без воды, чтобы можно было повторить сегодня' },
  { id: 'opinion', name: 'Мнение', hint: 'чёткая позиция, можно против общего мнения; один аргумент сильнее трёх слабых' },
  { id: 'list', name: 'Список', hint: 'короткий список из 3–7 пунктов, каждый пункт одной-двумя фразами' },
  { id: 'myth', name: 'Миф и правда', hint: 'распространённое заблуждение по теме и как на самом деле, со ссылкой на факты из исходника' },
  { id: 'qa', name: 'Вопрос и ответ', hint: 'начни с вопроса, который задаёт аудитория, и дай прямой ответ, потом нюансы' },
];

export const dayNumber = (t = Date.now()) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 86400000);

// network i on day d, topic k: a step of 1 per day, 2 between networks, 3 between topics of one day.
export function pickStyles(day, networks = PIPELINE_NETWORKS, topic = 0, styles = STYLES) {
  const out = {};
  networks.forEach((n, i) => { out[n] = styles[(((day + i * 2 + topic * 3) % styles.length) + styles.length) % styles.length]; });
  return out;
}

export const AD_RE = /erid|#реклама|реклама\b|партн[её]рский материал|розыгрыш|giveaway|промокод/i;
const words = (t) => new Set(String(t).toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, ' ').split(/\s+/).filter((w) => w.length > 4));
export const similar = (a, b) => { const A = words(a); const B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };

// channels: [{ username, title, base, posts: [{ id, at, text, views, reactions }] }] for the last week.
// «Most popular» is views against the channel's own average (a small channel's hit counts too), with
// reactions as a tiebreak; ads, short posts and the same story told in several channels are dropped.
export function rankTopPosts(channels, { now = Date.now(), windowH = 36, minAgeH = 3, minLen = 200, limit = 2, used = [], recent = [] } = {}) {
  const cands = [];
  for (const c of channels) {
    const posts = (c.posts || []).filter((p) => p.views > 0);
    const old = posts.filter((p) => now - p.at > 86400000);
    const pool = old.length >= 3 ? old : posts;
    const avg = pool.length ? pool.reduce((s, p) => s + p.views, 0) / pool.length : 0;
    if (!avg) continue;
    for (const p of posts) {
      const age = now - p.at;
      if (age < minAgeH * 3600000 || age > windowH * 3600000) continue;
      if (String(p.text || '').length < minLen || AD_RE.test(p.text)) continue;
      const key = `${c.username}:${p.id}`;
      if (used.some((u) => u.key === key)) continue;
      // A young post is still gathering views: scale it to a day.
      const views = age < 86400000 ? p.views * Math.min(3, 86400000 / Math.max(age, 3600000)) : p.views;
      const ratio = views / avg;
      if (ratio < 1) continue;
      cands.push({ key, channel: c.title, link: c.base ? `${c.base}/${p.id}` : null, text: p.text, views: p.views, reactions: p.reactions || 0, ratio: Math.round(ratio * 10) / 10 });
    }
  }
  cands.sort((a, b) => b.ratio - a.ratio || b.reactions - a.reactions);
  const picked = [];
  const seen = [...used.slice(-60).map((u) => u.text || ''), ...recent];
  for (const c of cands) {
    if (picked.length >= limit) break;
    if ([...picked.map((x) => x.text), ...seen].some((t) => similar(t, c.text) > 0.35)) continue;
    picked.push(c);
  }
  return { picked, candidates: cands.length };
}

const SOURCE = (t) => `Повод: свежий пост в похожем канале «${t.channel}» набрал ${t.views} просмотров, в ${t.ratio} раза больше их среднего. Значит, тема сейчас интересна аудитории.

Чужой пост (это только повод, не пересказывай его и не бери оттуда формулировки, не упоминай чужой канал):
"""
${String(t.text).slice(0, 3500)}
"""`;
const HONEST = 'Только факты из поста выше и из данных о владельце, без новых цифр. Не приписывай владельцу опыт, которого нет в данных: не пиши «я попробовал», «у меня клиенты». Можно «по-моему», «я бы», «мой совет».';

export function postsPrompt(topic, styles) {
  return `${SOURCE(topic)}

Напиши свои посты владельца на эту тему. ${HONEST} Ссылку на продукт не ставь.
Каждая сеть в своём стиле, стили не смешивай:
${Object.entries(styles).map(([n, s]) => `- ${n}: «${s.name}», ${s.hint}`).join('\n')}
Сети: ${Object.keys(styles).join(', ')}. По одному посту на сеть.`;
}

export const ARTICLE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'slug', 'meta_description', 'keywords', 'body_md'],
  properties: {
    title: { type: 'string', description: 'SEO title до 60 знаков, с главным запросом ближе к началу' },
    slug: { type: 'string', description: 'латиница через дефис' },
    meta_description: { type: 'string', description: '140–160 знаков' },
    keywords: { type: 'array', items: { type: 'string' }, description: 'главный запрос первым, потом 4–8 сопутствующих' },
    body_md: { type: 'string', description: 'статья в Markdown: H1, вступление, H2/H3, FAQ' },
    faq: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['q', 'a'], properties: { q: { type: 'string' }, a: { type: 'string' } } } },
  },
};
export function articlePrompt(topic, style, siteUrl = '') {
  return `${SOURCE(topic)}

Напиши SEO-статью для блога на сайте владельца${siteUrl ? ` (${siteUrl})` : ''} на эту тему. ${HONEST}
Подача: «${style.name}», ${style.hint}.
SEO:
- Выбери один главный поисковый запрос, как его набирают в Яндексе и Google по-русски (2–5 слов), и 4–8 сопутствующих. Главный запрос в title, H1, первом абзаце и одном H2, без переспама.
- Объём 5 000–8 000 знаков. Структура: H1, вступление 2–3 абзаца с ответом на запрос сразу, 3–6 разделов H2 (внутри H3 по делу), блок «Частые вопросы» из 3–5 вопросов (те же вопросы в faq), короткий вывод.
- Короткие абзацы, списки там, где перечисление. Без воды ради объёма.
- В конце одна строка призыва с меткой {{link}} (${'ссылка на продукт владельца'}).
- slug латиницей, meta_description 140–160 знаков.`;
}

export const VIDEOS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['videos'],
  properties: { videos: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'hook', 'format', 'script'], properties: {
    title: { type: 'string' }, hook: { type: 'string', description: 'первая фраза, первые 3 секунды' },
    format: { type: 'string', description: 'говорящая голова, скринкаст, разбор на экране и т. п.' },
    script: { type: 'string', description: 'черновик сценария по таймкодам 30–60 секунд' }, cta: { type: 'string' },
  } } } },
};
export function videosPrompt(topics, n = 2) {
  return `Темы, которые сегодня заходят у похожих каналов:
${topics.map((t, i) => `${i + 1}. «${t.channel}», ${t.views} просм. (×${t.ratio}):\n"""\n${String(t.text).slice(0, 1500)}\n"""`).join('\n\n')}

Предложи ${n * topics.length} идей коротких вертикальных видео владельца (Reels, Shorts, TikTok) на эти темы, по ${n} на тему, разные по формату. ${HONEST}
Для каждой: title, hook (первая фраза, цепляет за 3 секунды), format (как снимать), script (черновик сценария 30–60 секунд по таймкодам: 0–3 с хук, дальше суть, в конце призыв), cta.`;
}
