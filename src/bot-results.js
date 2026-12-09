// Delivering answers: the result message, its buttons and photos, rich-message markdown with an
// HTML fallback. Split out of bot.js (6.12.2026).
import { InlineKeyboard, InputFile } from 'grammy';
import { photosOf, PHOTO_LINE } from './photos.js';
import { addLog, all, get, kvGet, kvSet } from './db.js';
import * as topics from './topics.js';
import { esc, answer, dur, tok, currentProject, body } from './botui.js';
import { withRetry, send, getApi, ownerId, sendOwner, cut, remember, sendMenu } from './bot-send.js';
import { REACT_RE, live, react, untrack } from './bot-progress.js';
import { digestKind, digestTasks, sendPendingCard } from './bot-memory.js';
import { activeInfo, onRunAnswered, onRunFinished } from './agent.js';
import { cosmetic, logged } from './oops.js';
import { alertsDigest } from './alerts.js';
import { setMainframeHandlers } from './mcp.js';
import { addEvent } from './session-options.js';

const EFFECT_DONE = '5046509860389126442';

export function resultMessage(r, project) {
  const icon = r.status === 'done' ? '✅' : r.status === 'stopped' ? '⏹' : r.status === 'deferred' ? '⏳' : '⚠️';
  const fine = r.status === 'done' || r.status === 'deferred';
  const took = r.finished_at && r.started_at ? ` · ${dur(r.finished_at - r.started_at)}` : '';
  const task = /^\[Задача по расписанию «(.+?)»\]/.exec(r.prompt || '')?.[1];
  // The session the owner talks to needs no title: just the answer. Other projects and scheduled
  // tasks keep a short label so it is clear where the message came from.
  const own = currentProject().id === project.id && !task;
  const head = own ? (fine ? '' : `${icon} <b>${r.status === 'stopped' ? 'Остановлено' : 'Ошибка'}</b>`) : `${icon} <b>${esc(project.name)}</b>${task ? ` · ⏰ ${esc(task)}` : ''}${took}`;
  const { text: raw, choices, copies } = extractButtons(String(r.result || (r.status === 'stopped' ? 'Остановлено' : r.status)));
  const text = `${head ? `${head}\n\n` : ''}${answer(raw)}`;
  // The same answer as Telegram rich Markdown (tables, headings, lists rendered by Telegram itself).
  const mdHead = own ? (fine ? '' : `${icon} **${r.status === 'stopped' ? 'Остановлено' : 'Ошибка'}**`) : `${icon} **${project.name}**${task ? ` · ⏰ ${task}` : ''}${took}`;
  const md = `${mdHead ? `${mdHead}\n\n` : ''}${raw}`.slice(0, 32000);
  const kb = new InlineKeyboard();
  // Answer buttons the session asked for: a tap sends that text back to the same session.
  choices.forEach((c, i) => { kb.text(c.slice(0, 40), `ask:${tok({ text: c, projectId: project.id })}`); if (i === 0) kb.primary(); if (i % 2 === 1) kb.row(); });
  if (choices.length % 2 === 1) kb.row();
  for (const c of copies) kb.copyText(`📋 ${c.label.slice(0, 30)}`, c.text.slice(0, 256)).row();
  // No project switch under answers (owner asked 25.11.2026): switching is in the menu.
  return { text, md, kb };
}

// The session ends an answer with [[кнопки: Да | Поправить | Нет]] when it waits for a decision,
// and [[копировать: Подпись | текст]] for something to copy. These lines become buttons.
function extractButtons(text) {
  const choices = []; const copies = [];
  const out = text.split('\n').filter((line) => {
    const b = line.trim().match(/^\[\[(?:кнопки|buttons):\s*(.+?)\]\]$/i);
    if (b) { choices.push(...b[1].split('|').map((x) => x.trim()).filter(Boolean).slice(0, 6)); return false; }
    const c = line.trim().match(/^\[\[(?:копировать|copy):\s*(.+?)\s*\|\s*(.+)\]\]$/i);
    if (c) { copies.push({ label: c[1], text: c[2] }); return false; }
    if (/^\[\[(?:тихо|quiet)\]\]$/i.test(line.trim())) return false;
    if (PHOTO_LINE.test(line)) return false;
    if (/^\[\[(?:реакция|react):.*\]\]$/i.test(line.trim())) return false;
    return true;
  });
  return { text: out.join('\n').trim(), choices, copies };
}
// A background run with nothing new ends its answer with [[тихо]]: kept in the dashboard only.
export const QUIET_RE = /^\s*\[\[(?:тихо|quiet)\]\]\s*$/im;
// Background runs: their notify_owner calls wait for the end (one message per run).
const BACKGROUND = new Set(['ui', 'cron', 'system', 'marketing']);

// Rich message first (Bot API 10.1+, real tables); the old HTML message if Telegram refuses it.
// Chats where Telegram refuses message effects (groups, topics): the effect is dropped there up front.
const noEffects = new Set();
// Pictures the answer points at ([[фото: path]]) go first, so the question under them reads with them.
async function sendPhotos(chatId, text) {
  for (const p of photosOf(text)) {
    await withRetry(() => getApi().sendPhoto(chatId, new InputFile(p))).catch((e) => addLog('error', `Бот: фото не ушло: ${e.message.slice(0, 120)}`));
  }
}
async function sendAnswer(chatId, md, html, extra = {}) {
  if (extra.message_effect_id && noEffects.has(String(chatId))) { const { message_effect_id, ...rest } = extra; extra = rest; }
  try {
    // ==marker== renders pale yellow under white text in the dark theme: unreadable, so it becomes bold.
    const clean = String(md).replace(/==([^=\n]+)==/g, '**$1**');
    return await withRetry(() => getApi().raw.sendRichMessage({ chat_id: chatId, rich_message: { markdown: clean }, ...extra }));
  } catch (e) {
    // No effects in this chat: the same rich message again without the effect, tables intact.
    if (extra.message_effect_id && /effect/i.test(e.message)) {
      noEffects.add(String(chatId));
      return sendAnswer(chatId, md, html, extra);
    }
    addLog('error', `Rich-сообщение не ушло, отправляю обычным: ${e.message.slice(0, 150)}`);
    return send(chatId, html, extra);
  }
}

/**
 * Sends what runs produce: the early answer, the final result with its buttons, reports of background
 * work, a status line for long work, and notify() calls from sessions.
 */
export function startDelivery() {
  // Where a run's result goes when nobody waits for it in a chat: its topic in the group, else the private chat.
  const runDest = (r, project) => topics.destFor('run', { projectId: project?.id, taskName: /^\[Задача по расписанию «(.+?)»\]/.exec(r.prompt || '')?.[1] || '', text: r.prompt || '' }) || ownerId();

  // Runs whose answer already went out; the finish only adds what the background work brought.
  const answeredEarly = new Map();
  const sendReports = async (chat, r, project) => {
    const reports = all("SELECT content FROM run_events WHERE run_id = ? AND kind = 'bg_report' ORDER BY id", r.id).map((x) => x.content);
    if (!reports.length) return;
    const one = reports.map((x) => extractButtons(String(x)).text).filter(Boolean).join('\n\n---\n\n').slice(0, 30000);
    // The result of the work the first answer promised: sent as a plain answer, no «Фоновая работа» header.
    if (one) await sendAnswer(chat, one, answer(one)).catch((e) => addLog('error', `Бот: отчёт фоновой работы: ${e.message.slice(0, 120)}`));
  };

  // Long work: «⏳ ещё работаю» with the latest step every 20 minutes after the first 15, for the owner's
  // own tasks (bot and pult), so the owner does not have to nudge it.
  const pinged = new Map();
  setInterval(async () => {
    try {
      if (!ownerId()) return;
      for (const a of activeInfo()) {
        const r = get('SELECT r.*, p.name project FROM runs r JOIN projects p ON p.id = r.project_id WHERE r.id = ?', a.id);
        if (!r || !['bot', 'ui', 'system'].includes(r.origin) || r.inbox_id || /\[\[тихо\]\]|^\[Задача по расписанию/.test(r.prompt || '')) continue;
        const age = Date.now() - (r.started_at || Date.now());
        if (age < 15 * 60000 || Date.now() - (pinged.get(a.id) || 0) < 20 * 60000) continue;
        pinged.set(a.id, Date.now());
        const ev = all("SELECT kind, content FROM run_events WHERE run_id = ? AND kind IN ('text', 'tool') ORDER BY id DESC LIMIT 6", a.id);
        const text = ev.find((e) => e.kind === 'text')?.content || '';
        const tool = ev.find((e) => e.kind === 'tool')?.content || '';
        let step = text.split('\n').map((l) => l.replace(/[*_`#>]/g, '').trim()).filter(Boolean).pop() || '';
        if (!step && tool) { try { const t = JSON.parse(tool); step = `${t.name}${t.input ? `: ${String(t.input).slice(0, 80)}` : ''}`; } catch { /* odd event */ } }
        const mins = Math.round(age / 60000);
        await sendOwner(`⏳ <b>${esc(r.project)}</b> ещё работает над задачей, ${mins} мин.${step ? `\nСейчас: ${esc(cut(step, 200))}` : ''}`).catch(logged('Бот: долгая задача'));
      }
      for (const id of pinged.keys()) if (!activeInfo().some((a) => a.id === id)) pinged.delete(id);
    } catch (e) { addLog('error', `Бот: статус долгой работы: ${e.message.slice(0, 120)}`); }
  }, 60000).unref?.();

  onRunAnswered(async (r, project) => {
    if (r.origin !== 'bot' || r.inbox_id || !ownerId()) return;
    const t = untrack(r.id);
    answeredEarly.set(r.id, true);
    if (t?.inflight) await t.inflight.catch(() => {});
    if (t?.msgId) await getApi().deleteMessage(t.chatId, t.msgId).catch(cosmetic('Бот: удаление прогресса'));
    const chat = t?.chatId || ownerId();
    const ack = t?.userMsgId && REACT_RE.exec(String(r.result || ''));
    if (ack && (await react(chat, t.userMsgId, ack[1].trim()) || await react(chat, t.userMsgId, '👍'))) return;
    if (t) react(chat, t.userMsgId, '✍');
    const { text, md, kb } = resultMessage(r, project);
    await sendPhotos(chat, r.result);
    const msg = await sendAnswer(chat, md, text, kb.inline_keyboard.length ? { reply_markup: kb } : {});
    remember(msg, { projectId: project.id });
  });

  onRunFinished(async (r0, project) => {
    let r = r0;
    const t = untrack(r.id);
    if (answeredEarly.has(r.id)) {
      answeredEarly.delete(r.id);
      if (!ownerId()) return;
      await sendReports(runDest(r, project), r, project);
      const warn = /\n\n(⚠️ [\s\S]*)$/.exec(String(r.result || ''))?.[1];
      if (warn) await sendOwner(esc(warn)).catch(logged('Бот: предупреждение'));
      return;
    }
    if (t?.inflight) await t.inflight.catch(() => {});
    if (t?.msgId) await getApi().deleteMessage(t.chatId, t.msgId).catch(cosmetic('Бот: удаление прогресса'));
    if (!ownerId() || r.inbox_id) return;
    // Messages a background run kept back (notify_owner without urgent): they end in this one message.
    const held = BACKGROUND.has(r.origin) ? all("SELECT content FROM run_events WHERE run_id = ? AND kind = 'notify' ORDER BY id", r.id).map((x) => x.content) : [];
    // A run from the dashboard answers there; Telegram hears from it only if it meant to tell the owner.
    if (r.origin === 'ui' && !held.length) return;
    if ((r.origin !== 'bot' || r.status === 'deferred') && ['done', 'deferred', 'stopped'].includes(r.status) && QUIET_RE.test(r.result || '')) {
      addLog('run', `[${project.name}] итог без новостей, в чат не отправляю`, r.id);
      return;
    }
    if (held.length && !String(r.result || '').trim()) r = { ...r, result: held[held.length - 1] };
    const chat = t?.chatId || runDest(r, project);
    const ack = r.status === 'done' && t?.userMsgId && REACT_RE.exec(String(r.result || ''));
    if (ack) {
      // Telegram allows only some emoji as reactions: an unsupported one falls back to 👍.
      if (await react(chat, t.userMsgId, ack[1].trim()) || await react(chat, t.userMsgId, '👍')) return;
    }
    // A reaction-only answer with nothing left to send (its message was lost, e.g. after a restart): stay quiet,
    // an empty message would fail with «message text is empty».
    if (r.status === 'done' && REACT_RE.test(String(r.result || ''))) return;
    if (t) react(chat, t.userMsgId, r.status === 'done' ? '👍' : r.status === 'stopped' ? '🤷' : r.status === 'deferred' ? '⏳' : '😢');
    // A scheduled task that says exactly the same as its last report within a day stays quiet.
    const task = r.origin === 'cron' && /^\[Задача по расписанию «(.+?)»\]/.exec(r.prompt || '')?.[1];
    if (task && r.status === 'done') {
      const norm = String(r.result || '').replace(/\s+/g, ' ').trim();
      const sent = kvGet('cron_last_report', {});
      if (sent[task] && sent[task].text === norm && Date.now() - sent[task].at < 86400000) {
        addLog('cron', `«${task}»: тот же отчёт, что и раньше за сутки, не присылаю повтор`);
        return;
      }
      kvSet('cron_last_report', { ...sent, [task]: { text: norm, at: Date.now() } });
    }
    const digest = digestKind(task);
    const { text, md: md0, kb } = resultMessage(r, project);
    let md = md0;
    if (digest === 'evening') {
      const a = alertsDigest();
      if (a) md += `\n\n${a}`;
      // The memory digest task (digest_tasks.memory) runs before it: its first line joins the evening.
      const memTask = digestTasks().memory && get('SELECT name FROM tasks WHERE id = ?', Number(digestTasks().memory))?.name;
      const mem = memTask && get("SELECT result FROM runs WHERE origin = 'cron' AND status = 'done' AND started_at > ? AND prompt LIKE ? ORDER BY id DESC LIMIT 1", Date.now() - 12 * 3600000, `[Задача по расписанию «${memTask}»]%`);
      const memLine = String(mem?.result || '').split('\n').map((x) => x.trim()).find((x) => x && !QUIET_RE.test(x));
      if (memLine) md += `\n\n${memLine.slice(0, 400)}`;
    }
    const long = r.finished_at - r.started_at > 60000;
    await sendPhotos(chat, r.result);
    const msg = await sendAnswer(chat, md, text, { ...(kb.inline_keyboard.length ? { reply_markup: kb } : {}), ...(r.status === 'done' && long ? { message_effect_id: EFFECT_DONE } : {}) });
    remember(msg, { projectId: project.id });
    // Reports of background work (agents, subtasks) that came after the answer: their own message.
    await sendReports(chat, r, project);
    if (digest === 'evening') await sendPendingCard().catch((e) => addLog('error', `Память, карточка: ${e.message.slice(0, 120)}`));
  });

  setMainframeHandlers({ refreshMenu: (note) => (ownerId() ? sendMenu(ownerId(), note) : null) });
  setMainframeHandlers({ notify: async (md, { runId = null, urgent = false } = {}) => {
    const r = runId ? get('SELECT id, origin, status, prompt, project_id FROM runs WHERE id = ?', runId) : null;
    if (r && BACKGROUND.has(r.origin) && !urgent && ['running', 'queued'].includes(r.status)) {
      addEvent(runId, 'notify', String(md).slice(0, 4000));
      return 'held';
    }
    const { text, choices, copies } = extractButtons(String(md));
    const kb = new InlineKeyboard();
    choices.forEach((c, i) => { kb.text(c.slice(0, 40), `ask:${tok({ text: c, projectId: r?.project_id || currentProject().id })}`); if (i % 2 === 1) kb.row(); });
    for (const c of copies) kb.copyText(`📋 ${c.label.slice(0, 30)}`, c.text.slice(0, 256)).row();
    // The chat the run talks in (a topic of the group), else the topic of its project, else the private chat.
    const dest = (r && live.get(r.id)?.chatId) || (r ? runDest(r, { id: r.project_id }) : ownerId());
    // Outside a Telegram conversation the installed pult rings too (the owner may not be looking at the chat).
    if (!r || r.origin !== 'bot') import('./push.js').then((p) => p.pushOwner('urgent', { title: `🔔 ${r ? (get('SELECT name FROM projects WHERE id = ?', r.project_id)?.name || 'ИИ') : 'Некит'}`, body: text, url: r ? `/app#team?proj=${r.project_id}` : '/app#home', tag: `u${r?.id || ''}` })).catch(logged('Пуш владельцу'));
    await sendPhotos(dest, md);
    return sendAnswer(dest, `🔔 ${text}`, `🔔 ${body(text)}`, kb.inline_keyboard.length ? { reply_markup: kb } : {});
  } });
}
