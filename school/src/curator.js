// The AI curator: answers students' questions from the school's lessons, on the Claude API.
import Anthropic from '@anthropic-ai/sdk';

const DAY = 24 * 60 * 60 * 1000;
// Below this much lesson text the whole school goes into the prompt (cached); above it, the
// lessons that best match the question.
const FULL_CONTEXT_CHARS = 150_000;
const PICKED_LESSONS = 5;
const LESSON_CHARS = 12_000;

const words = (s) => String(s).toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]{3,}/gu) ?? [];
// A crude stem is enough for ranking Russian: "нейросети", "нейросетью" and "нейросетей" meet at "нейрос".
const stem = (w) => w.slice(0, 6);

/**
 * Rank lessons by how many of the question's word stems they share, titles counting triple.
 * @param {Array<{ id: number|bigint, title: string, text: string }>} lessons
 */
export function pickLessons(lessons, question, limit = PICKED_LESSONS) {
  const terms = new Set(words(question).map(stem));
  if (!terms.size) return [];
  const scored = [];
  for (const l of lessons) {
    const titleStems = new Set(words(l.title).map(stem));
    const bodyStems = new Set(words(l.text).map(stem));
    let score = 0;
    for (const t of terms) score += (titleStems.has(t) ? 3 : 0) + (bodyStems.has(t) ? 1 : 0);
    if (score > 0) scored.push({ l, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.l);
}

const lessonBlock = (l) => `<lesson id="${l.id}" title="${String(l.title).replace(/"/g, "'")}">\n${String(l.text).slice(0, LESSON_CHARS)}\n</lesson>`;

export function systemPrompt(schoolName) {
  return `Ты куратор платной онлайн-школы «${schoolName}» в Telegram. Школа учит применять ИИ: знания об ИИ, как на нём зарабатывать, как разрабатывать продукты, как мыслить и полезные хаки.

Как отвечать:
- По-русски, живо и по делу, как опытный наставник. Коротко: обычно 3–8 предложений, длиннее только если просят пошагово.
- Опирайся на уроки школы из блока <lessons>. Когда ответ есть в уроке, назови урок точным названием в «ёлочках», чтобы ученик его открыл.
- Если в уроках ответа нет, ответь из своих знаний и честно скажи, что отдельного урока об этом пока нет.
- Помогай применить знание к задаче ученика: задавай уточняющий вопрос, если без него совет будет общим.
- Пиши простым текстом без Markdown-разметки (без **, #, таблиц); списки через «— » или цифры.
- Не обещай доходов и не давай финансовых, юридических или медицинских гарантий.
- Не пересказывай урок целиком: давай суть и отправляй в урок.`;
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
    const all = store.lessons().map((l) => ({ id: Number(l.id), title: String(l.title), text: String(l.text) }));
    const total = all.reduce((n, l) => n + l.text.length, 0);
    const catalog = all.map((l) => `— «${l.title}»`).join('\n') || '— уроков пока нет';
    if (total <= FULL_CONTEXT_CHARS) {
      return { lessons: all, stable: `Все уроки школы:\n<lessons>\n${all.map(lessonBlock).join('\n')}\n</lessons>`, picked: '' };
    }
    const picked = pickLessons(all, question);
    return {
      lessons: all,
      stable: `Список всех уроков школы:\n${catalog}`,
      picked: picked.length ? `Уроки, подходящие к вопросу:\n<lessons>\n${picked.map(lessonBlock).join('\n')}\n</lessons>\n\n` : '',
    };
  }

  /**
   * @param {number} tgId
   * @param {string} question
   * @returns {Promise<{ text: string, lessons: Array<{ id: number, title: string }> }>}
   */
  async function ask(tgId, question) {
    if (!api) throw new Error('curator is not configured');
    const { lessons, stable, picked } = context(question);
    const history = store.curatorHistory(tgId, curator.historyTurns);
    const response = await api.beta.messages.create({
      model: curator.model,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: curator.effort },
      system: [
        { type: 'text', text: systemPrompt(school.name) },
        // The lessons change rarely, so they sit in the cached prefix.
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
    const mentioned = lessons.filter((l) => l.title.length >= 4 && lower.includes(l.title.toLowerCase())).slice(0, 3);
    return { text, lessons: mentioned.map(({ id, title }) => ({ id, title })) };
  }

  return { enabled, ask, remainingToday, reset: (tgId) => store.clearCurator(tgId) };
}
