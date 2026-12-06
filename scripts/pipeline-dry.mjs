// Dry run of the content pipeline: what it would write today and with which prompts, without Claude,
// Telegram or the database. Example posts by default; or a JSON file of channels:
//   node scripts/pipeline-dry.mjs [channels.json]
//   channels.json: [{ "username", "title", "base", "posts": [{ "id", "at" (ms), "text", "views", "reactions" }] }]
import fs from 'node:fs';
import { rankTopPosts, pickStyles, dayNumber, STYLES, PIPELINE_NETWORKS, postsPrompt, articlePrompt, videosPrompt } from '../src/pipeline-core.js';

const now = Date.now();
const H = 3600000;
const pad = (t) => `${t} `.repeat(5);
const sample = [
  { username: 'example_ai', title: 'Пример: канал про ИИ', base: 'https://t.me/example_ai', posts: [
    ...[1, 2, 3, 4].map((i) => ({ id: i, at: now - (30 + i * 10) * H, text: pad(`Обычный пост ${i}`), views: 3000 })),
    { id: 10, at: now - 20 * H, text: pad('Claude научился сам вести таблицы в Excel: показываю, как отдать ему отчёт.'), views: 7400, reactions: 120 },
  ] },
  { username: 'example_biz', title: 'Пример: канал про бизнес', base: 'https://t.me/example_biz', posts: [
    ...[1, 2, 3].map((i) => ({ id: i, at: now - (28 + i * 12) * H, text: pad(`Обычный пост ${i}`), views: 800 })),
    { id: 20, at: now - 26 * H, text: pad('Почему ИИ-агенты в отделе продаж окупаются за месяц, а не за год.'), views: 1900, reactions: 40 },
  ] },
];
const channels = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : sample;
const { picked, candidates } = rankTopPosts(channels, { now, limit: 2 });
const d = dayNumber(now);
console.log(`Кандидатов: ${candidates}, взято тем: ${picked.length}\n`);
picked.forEach((t, k) => {
  const styles = pickStyles(d, PIPELINE_NETWORKS, k);
  console.log(`== Тема ${k + 1}: «${t.channel}» ×${t.ratio} ${t.link}`);
  for (const n of PIPELINE_NETWORKS) console.log(`   ${n}: ${styles[n].name}`);
  if (process.env.SHOW_PROMPTS) console.log(`\n${postsPrompt(t, styles)}\n`);
});
if (picked[0]) {
  const style = STYLES[(d + 1) % STYLES.length];
  console.log(`\n== Статья в блог: по теме 1, подача «${style.name}»`);
  if (process.env.SHOW_PROMPTS) console.log(`\n${articlePrompt(picked[0], style, 'https://example.com/')}\n\n== Видео\n${videosPrompt(picked, 2)}`);
  console.log(`== Идей видео: ${picked.length * 2}`);
}
console.log('\nЗавтра стили сдвинутся: ' + PIPELINE_NETWORKS.map((n) => `${n} → ${pickStyles(d + 1)[n].name}`).join(', '));
