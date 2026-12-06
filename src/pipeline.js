// Daily content pipeline: the most popular fresh posts of the watched competitors become today's topics;
// for each topic, drafts for Threads, LinkedIn and the Telegram channel (each network in its own style,
// rotating day to day), one SEO article for the site's blog, and ideas for short videos with draft scripts.
// Nothing is published: social posts land in the studio as drafts, articles and videos in their own banks.
// Off by default (kv content_pipeline.enabled): the owner turns it on in the pult or through the API.
import { config } from './config.js';
import { all, get, run, now, kvGet, kvSet, addLog } from './db.js';
import { bus } from './bus.js';
import { tgCall } from './telegram-mcp.js';
import { structured } from './agent.js';
import { breakerOpen, limitUntil } from './limits.js';
import { competitors, writeClean, saveDrafts, styleSystem, trackedLink } from './content.js';
import { PIPELINE_NETWORKS, STYLES, dayNumber, pickStyles, rankTopPosts, postsPrompt, articlePrompt, ARTICLE_SCHEMA, videosPrompt, VIDEOS_SCHEMA } from './pipeline-core.js';

run(`CREATE TABLE IF NOT EXISTS content_articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, title TEXT NOT NULL, slug TEXT, meta_description TEXT, keywords TEXT,
  body_md TEXT NOT NULL, faq TEXT, style TEXT, source_link TEXT, status TEXT NOT NULL DEFAULT 'draft', created_at INTEGER, updated_at INTEGER)`);
run(`CREATE TABLE IF NOT EXISTS content_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, title TEXT NOT NULL, hook TEXT, format TEXT, script TEXT, cta TEXT,
  source_link TEXT, status TEXT NOT NULL DEFAULT 'new', created_at INTEGER)`);

const contentModel = () => process.env.CONTENT_MODEL || 'sonnet';
const change = () => bus.change('content');
const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const claudeDown = () => breakerOpen() || Boolean(limitUntil());

// ДОГАДКА: час запуска 9:00, 2 темы в день, 1 статья, 2 видео на тему. Владелец не называл цифры.
export const pipelineConfig = () => ({ enabled: false, hour: 9, topics: 2, networks: PIPELINE_NETWORKS, blog: true, videosPerTopic: 2, ...kvGet('content_pipeline', {}) });
export function setPipelineConfig(patch) {
  const cfg = { ...pipelineConfig(), ...patch };
  cfg.enabled = Boolean(cfg.enabled);
  cfg.hour = Math.max(0, Math.min(23, Number(cfg.hour) || 9));
  cfg.topics = Math.max(1, Math.min(4, Number(cfg.topics) || 2));
  cfg.videosPerTopic = Math.max(0, Math.min(5, Number(cfg.videosPerTopic ?? 2)));
  cfg.networks = (cfg.networks || PIPELINE_NETWORKS).filter((n) => PIPELINE_NETWORKS.includes(n));
  kvSet('content_pipeline', cfg);
  change();
  return cfg;
}

// The last week of every watched channel, in the shape rankTopPosts takes.
async function fetchRivalChannels() {
  const out = [];
  for (const c of competitors()) {
    try {
      const chat = /^-?\d+$/.test(c.username) ? Number(c.username) : c.username;
      const base = typeof chat === 'number' ? `https://t.me/c/${String(chat).replace(/^-100/, '')}` : `https://t.me/${c.username}`;
      const res = await tgCall('list_messages', { chat_id: chat, limit: 50 });
      const posts = (res?.results || []).filter((m) => m.engagement?.views && Date.parse(m.date) > Date.now() - 7 * 86400000)
        .map((m) => ({ id: m.id, at: Date.parse(m.date), text: String(m.text || ''), views: m.engagement.views, reactions: m.engagement.reactions || 0 }));
      out.push({ username: c.username, title: c.title, base, posts });
    } catch (e) { addLog('error', `Конвейер: ${c.title}: ${e.message.slice(0, 120)}`); }
  }
  return out;
}

// The plan without any model call: what would be written today and how. For the dry run and the pult.
export async function planToday({ channels = null, at = Date.now() } = {}) {
  const cfg = pipelineConfig();
  const used = kvGet('content_auto_used', []);
  const recent = all('SELECT text FROM content_posts WHERE created_at > ?', at - 5 * 86400000).map((r) => r.text);
  const { picked, candidates } = rankTopPosts(channels || await fetchRivalChannels(), { now: at, limit: cfg.topics, used, recent });
  const d = dayNumber(at);
  const topics = picked.map((t, k) => ({ ...t, styles: pickStyles(d, cfg.networks, k) }));
  const blogStyle = STYLES[(d + 1) % STYLES.length];
  return { cfg, day: day(at), candidates, topics, blog: cfg.blog && topics[0] ? { topic: topics[0], style: blogStyle } : null };
}

let busy = false;
export async function runPipeline({ channels = null, notify = true } = {}) {
  if (busy) throw new Error('Конвейер уже работает');
  if (claudeDown()) throw new Error('Claude недоступен: конвейер подождёт');
  busy = true;
  change();
  const result = { posts: 0, articles: 0, videos: 0, topics: 0 };
  try {
    const plan = await planToday({ channels });
    if (!plan.topics.length) { addLog('system', `Конвейер: сильных постов у конкурентов нет (кандидатов ${plan.candidates})`); return result; }
    const used = kvGet('content_auto_used', []);
    const system = await styleSystem();
    for (const t of plan.topics) {
      try {
        const out = await writeClean(postsPrompt(t, t.styles));
        const ids = saveDrafts({ topic: `Конвейер ${plan.day} · по мотивам «${t.channel}» (×${t.ratio}): ${t.link || ''}`, posts: out.posts.filter((p) => t.styles[p.network]) });
        result.posts += ids.length;
        result.topics += 1;
        // Shared with autoFromRivals: the same competitor post is not taken twice.
        used.push({ key: t.key, text: t.text.slice(0, 400), at: Date.now() });
        kvSet('content_auto_used', used.slice(-300));
      } catch (e) { addLog('error', `Конвейер: посты: ${e.message.slice(0, 200)}`); }
    }
    if (plan.blog) {
      try {
        const a = await structured({ system, tools: [], maxTurns: 3, model: contentModel(), schema: ARTICLE_SCHEMA, prompt: articlePrompt(plan.blog.topic, plan.blog.style, config.owner.siteUrl) });
        const body = String(a.body_md).replace(/\s*—\s*/g, ', ').replace(/\{\{link\}\}/g, trackedLink('blog', `a${plan.day}`));
        run('INSERT INTO content_articles (day, title, slug, meta_description, keywords, body_md, faq, style, source_link, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          plan.day, a.title, a.slug, a.meta_description, JSON.stringify(a.keywords || []), body, JSON.stringify(a.faq || []), plan.blog.style.id, plan.blog.topic.link, now(), now());
        result.articles = 1;
      } catch (e) { addLog('error', `Конвейер: статья: ${e.message.slice(0, 200)}`); }
    }
    if (plan.cfg.videosPerTopic) {
      try {
        const v = await structured({ system, tools: [], maxTurns: 3, model: contentModel(), schema: VIDEOS_SCHEMA, prompt: videosPrompt(plan.topics, plan.cfg.videosPerTopic) });
        for (const x of v.videos) {
          run('INSERT INTO content_videos (day, title, hook, format, script, cta, source_link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            plan.day, x.title, x.hook, x.format, String(x.script).replace(/\s*—\s*/g, ', '), x.cta || null, plan.topics[0].link, now());
          result.videos += 1;
        }
      } catch (e) { addLog('error', `Конвейер: видео: ${e.message.slice(0, 200)}`); }
    }
    kvSet('content_pipeline_day', plan.day);
    addLog('system', `Конвейер ${plan.day}: тем ${result.topics}, постов ${result.posts}, статей ${result.articles}, идей видео ${result.videos}`);
    if (notify && (result.posts || result.articles || result.videos)) {
      try {
        const { sendOwner } = await import('./bot.js');
        await sendOwner(`🏭 <b>Контент на сегодня готов</b>\nТем: ${result.topics} · постов: ${result.posts} (Threads, LinkedIn, Telegram) · статья в блог: ${result.articles ? 'да' : 'нет'} · идей видео: ${result.videos}.\nВсё черновиками: пульт → «Соцсети» → «Студия». Без твоего «да» ничего не уходит.`, { disable_notification: true });
      } catch { /* the drafts are saved either way */ }
    }
    return result;
  } finally {
    busy = false;
    change();
  }
}

export const articles = (limit = 20) => all('SELECT * FROM content_articles ORDER BY id DESC LIMIT ?', limit).map((a) => ({ ...a, keywords: JSON.parse(a.keywords || '[]'), faq: JSON.parse(a.faq || '[]') }));
export const videos = (limit = 40) => all("SELECT * FROM content_videos WHERE status != 'dropped' ORDER BY id DESC LIMIT ?", limit);
export function setArticleStatus(id, status) { if (!['draft', 'ready', 'published', 'dropped'].includes(status)) throw new Error('Нет такого статуса'); run('UPDATE content_articles SET status = ?, updated_at = ? WHERE id = ?', status, now(), id); change(); return { ok: true }; }
export function setVideoStatus(id, status) { if (!['new', 'filming', 'done', 'dropped'].includes(status)) throw new Error('Нет такого статуса'); run('UPDATE content_videos SET status = ? WHERE id = ?', status, id); change(); return { ok: true }; }
export const pipelineState = () => ({ config: pipelineConfig(), busy, lastDay: kvGet('content_pipeline_day', null), articles: articles(10), videos: videos(30) });

// Once a day at the configured hour, only when enabled; one try per 30 minutes if Claude is down.
export function startPipeline() {
  const tick = () => {
    const cfg = pipelineConfig();
    const d = new Date();
    if (!cfg.enabled || busy || d.getHours() !== cfg.hour || kvGet('content_pipeline_day', '') === day()) return;
    if (claudeDown() || Date.now() - kvGet('content_pipeline_try', 0) < 30 * 60000) return;
    kvSet('content_pipeline_try', Date.now());
    runPipeline().catch((e) => addLog('error', `Конвейер: ${e.message}`));
  };
  setInterval(tick, 60000).unref();
}
