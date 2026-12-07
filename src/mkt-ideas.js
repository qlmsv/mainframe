// Банк идей → пост или сценарий (Kai 7.12.2026: «банк идей и кнопки взять в пост или в сценарий»).
// Кнопка в пульте отдаёт идею агенту отдела контента: пост пишет автор текстов в следующем по кругу стиле
// и ставит его на одобрение, сценарий короткого видео ложится в саму идею и появляется в «Шортс и рилсы».
// Агент: из marketingStaff (personal/dashboard.json) отдела content, по роли; если такого нет, руководитель.
import { ROOT, config } from './config.js';
import { get } from './db.js';
import { dashboardMetadata } from './dashboard-config.js';
import { startRun } from './agent.js';
import { staff } from './meeting.js';
import * as mkt from './mkt.js';

const low = (s) => String(s || '').trim().toLowerCase();
const NET = { threads: 'Threads', linkedin: 'LinkedIn', telegram: 'Telegram-канал', instagram: 'Instagram', youtube: 'YouTube', blog: 'блог' };

export function writerFor(kind, dash = dashboardMetadata(ROOT, config), list = staff(dash)) {
  const ms = (dash.marketingStaff || []).filter((s) => s?.name);
  const proj = (n) => list.find((p) => low(p.project) === low(n) || low(p.name) === low(n));
  const pick = (dept, re) => { const c = ms.filter((s) => s.department === dept).map((s) => proj(s.name)).filter(Boolean); return c.find((p) => re.test(`${p.project} ${p.name} ${p.role}`)) || null; };
  const first = (dept) => ms.filter((s) => s.department === dept).map((s) => proj(s.name)).find(Boolean) || null;
  return (kind === 'post' ? pick('content', /текст|автор|пост|копирайт/i) : pick('content', /сценар|видео|рилс|шортс|reels|shorts/i))
    || first('content') || first('head') || null;
}

const ideaText = (v) => [`Идея #${v.id}: ${v.title}`, v.hook && `Чем цепляет: ${v.hook}`, v.points && `Мысли:\n${v.points}`,
  v.top_id && (() => { const t = get('SELECT source, url FROM mkt_top WHERE id = ?', v.top_id); return t ? `Взята из топа конкурентов: ${t.source}${t.url ? ` ${t.url}` : ''} (текст конкурента не копировать).` : ''; })()].filter(Boolean).join('\n');

export function askPost(id, network) {
  const v = mkt.markAsked(id, 'post', network), w = writerFor('post');
  if (!w) throw new Error('Некому писать: в marketingStaff нет отдела контента');
  const prompt = `[Банк идей → пост] Кай взял идею в пост для ${NET[network] || network}.\n${ideaText(v)}\n\n`
    + `Напиши один пост для ${network} в следующем по кругу стиле (mkt_styles: kind «текст», network «${network}»), своими словами. `
    + `Сохрани через mkt_post_add (network ${network}, style_id, idea_id ${v.id}${v.top_id ? `, top_id ${v.top_id}` : ''}), затем поставь его на одобрение: mkt_post_update статус «ждёт Кая». Ответь одной строкой, что сделал.`;
  return { idea: v, writer: w.name, run_id: startRun({ projectId: w.id, prompt, origin: 'ui' }) };
}

export function askScript(id) {
  const v = mkt.markAsked(id, 'script'), w = writerFor('script');
  if (!w) throw new Error('Некому писать: в marketingStaff нет отдела контента');
  const prompt = `[Банк идей → сценарий] Кай взял идею в сценарий короткого вертикального видео (Reels и Shorts).\n${ideaText(v)}\n\n`
    + 'Напиши сценарий на 30–60 секунд по таймкодам: 0–3 с зацепка дословно, дальше три мысли, в конце призыв (по умолчанию бесплатный созвон на 30 минут). '
    + `Укажи, как снимать (говорящая голова, скринкаст, разбор на экране). Сохрани через mkt_video_update (id ${v.id}: script, format, hook, points, cta). Ответь одной строкой, что сделал.`;
  return { idea: v, writer: w.name, run_id: startRun({ projectId: w.id, prompt, origin: 'ui' }) };
}
