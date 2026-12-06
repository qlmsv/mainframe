// The AI curator: answers members' questions from the school's posts, on the Claude API.
import Anthropic from '@anthropic-ai/sdk';

const DAY = 24 * 60 * 60 * 1000;
// Below this much text the whole school goes into the prompt (cached); above it, the posts that
// best match the question.
const FULL_CONTEXT_CHARS = 150_000;
const PICKED_POSTS = 6;
const POST_CHARS = 12_000;

const words = (s) => String(s).toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]{3,}/gu) ?? [];
// A crude stem is enough for ranking Russian: "нейросети", "нейросетью" and "нейросетей" meet at "нейрос".
const stem = (w) => w.slice(0, 6);

/**
 * Rank posts by how many of the question's word stems they share, titles counting triple.
 * @param {Array<{ id: number|bigint, title: string, text: string }>} posts
 */
export function pickPosts(posts, question, limit = PICKED_POSTS) {
  const terms = new Set(words(question).map(stem));
  if (!terms.size) return [];
  const scored = [];
  for (const l of posts) {
    const titleStems = new Set(words(l.title).map(stem));
    const bodyStems = new Set(words(l.text).map(stem));
    let score = 0;
    for (const t of terms) score += (titleStems.has(t) ? 3 : 0) + (bodyStems.has(t) ? 1 : 0);
    if (score > 0) scored.push({ l, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.l);
}

const postBlock = (p) => `<post title="${String(p.title).replace(/"/g, "'")}" rubric="${p.rubric}">\n${String(p.text).slice(0, POST_CHARS)}\n</post>`;

export function systemPrompt(schoolName) {
  return `Ты куратор закрытой Telegram-школы «${schoolName}». Это место, где автор выкладывает полезный контент про ИИ: знания, как на нём зарабатывать, как разрабатывать продукты, как мыслить, хаки и новости.

Как отвечать:
- По-русски, живо и по делу, как опытный наставник. Коротко: обычно 3–8 предложений, длиннее только если просят пошагово.
- Опирайся на материалы школы из блока <posts>. Когда ответ есть в материале, назови его точным заголовком в «ёлочках», чтобы участник его открыл.
- Если в материалах ответа нет, ответь из своих знаний и честно скажи, что отдельного материала об этом пока нет.
- Помогай применить знание к задаче участника: задай уточняющий вопрос, если без него совет будет общим.
- Пиши простым текстом без Markdown-разметки (без **, #, таблиц); списки через «— » или цифры.
- Не обещай доходов и не давай финансовых, юридических или медицинских гарантий.
- Не пересказывай материал целиком: давай суть и отправляй в него.`;
}

/**
 * @param {{ config: import('./config.js').Config, store: import('./store.js').Store,
 *   client?: { beta: { messages: { create: Function } } }, now?: () => number }} deps
 */
export function createCurator({ config, store, client, now = () => Date.now() }) {
  const { curator, school } = config;
  const api = client ?? (curator.apiKey ? new Anthropic({ apiKey: curator.apiKey, maxRetries: 2 }) : null);
  const enabled = Boolean(api);

  function remainingToday(tgId) {
    if (config.ownerIds.includes(tgId)) return Infinity;
    return Math.max(0, curator.dailyLimit - store.curatorQuestionsSince(tgId, now() - DAY));
  }

  function context(question) {
    // Oldest first, so a new post only appends to the cached prefix instead of rewriting it.
    const all = store.posts().reverse()
      .map((p) => ({ id: Number(p.id), title: String(p.title), text: String(p.text), rubric: String(p.rubric) }));
    const total = all.reduce((n, p) => n + p.text.length, 0);
    if (total <= FULL_CONTEXT_CHARS) {
      return { posts: all, stable: `Все материалы школы:\n<posts>\n${all.map(postBlock).join('\n')}\n</posts>`, picked: '' };
    }
    const picked = pickPosts(all, question);
    return {
      posts: all,
      stable: `Заголовки всех материалов школы:\n${all.map((p) => `— «${p.title}»`).join('\n')}`,
      picked: picked.length ? `Материалы, подходящие к вопросу:\n<posts>\n${picked.map(postBlock).join('\n')}\n</posts>\n\n` : '',
    };
  }

  /**
   * @param {number} tgId
   * @param {string} question
   * @returns {Promise<{ text: string, posts: Array<{ id: number, title: string }> }>}
   */
  async function ask(tgId, question) {
    if (!api) throw new Error('curator is not configured');
    const { posts, stable, picked } = context(question);
    const history = store.curatorHistory(tgId, curator.historyTurns);
    const response = await api.beta.messages.create({
      model: curator.model,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: curator.effort },
      system: [
        { type: 'text', text: systemPrompt(school.name) },
        // The posts change rarely, so they sit in the cached prefix.
        { type: 'text', text: stable, cache_control: { type: 'ephemeral', ttl: '1h' } },
      ],
      messages: [...history, { role: 'user', content: `${picked}${question}` }],
    });
    let text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (response.stop_reason === 'refusal' || !text) {
      text = 'На этот вопрос я не смогу ответить. Попробуй переформулировать или спроси о другом.';
    }
    store.saveCuratorTurn(tgId, question, text);
    const lower = text.toLowerCase();
    const mentioned = posts.filter((p) => p.title.length >= 4 && lower.includes(p.title.toLowerCase())).slice(0, 3);
    return { text, posts: mentioned.map(({ id, title }) => ({ id, title })) };
  }

  return { enabled, ask, remainingToday, reset: (tgId) => store.clearCurator(tgId) };
}
