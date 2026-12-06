// Live progress of runs started from the bot: the «Думаю» status message, the animated sticker,
// reactions on the owner's message. Split out of bot.js (6.12.2026).
import * as widgets from './widgets.js';
import { LiveSticker } from './stickers.js';
import { all, get, addLog } from './db.js';
import { activityOf, esc, currentProject, progressText } from './botui.js';
import { HTML, flooded, noteFlood, getApi } from './bot-send.js';

// ---------- live progress of runs started from the bot ----------
export const live = new Map(); // runId -> { chatId, userMsgId, draft: bool, timer, last }

export async function react(chatId, msgId, emoji) {
  if (!msgId) return false;
  try { await getApi().setMessageReaction(chatId, msgId, [{ type: 'emoji', emoji }]); return true; } catch { return false; /* reactions are cosmetic */ }
}
// A short acknowledgement: the session answers only [[реакция: 👌]] and the owner's message gets that reaction, no message.
export const REACT_RE = /^\s*\[\[(?:реакция|react):\s*(.+?)\]\]\s*$/i;

// Live status of a run: one ordinary message, edited in place, deleted when the result comes.
// (Telegram's message drafts made the iPhone app lift the chat and leave an empty area.)
export async function pushDraft(runId) {
  const t = live.get(runId);
  if (!t || t.done || !t.msgId || Date.now() < (t.pauseUntil || 0) || flooded()) return;
  // Long work does not need a fresh status every 3 s: 3 s for the first minute, then 10 s, after 5 minutes 30 s.
  const age = Date.now() - (t.started || Date.now());
  const gap = age < 60000 ? 3000 : age < 300000 ? 10000 : 30000;
  if (Date.now() - (t.last || 0) < gap) return;
  const r = get('SELECT * FROM runs WHERE id = ?', runId);
  if (t.widget) {
    // The widget runs its own clock: edit it only when the step or the words change.
    if (!r || !['running', 'queued'].includes(r.status)) return;
    const ev = all("SELECT kind, content FROM run_events WHERE run_id = ? AND kind IN ('tool','text','error') ORDER BY id DESC LIMIT 8", runId).reverse();
    const [e, w] = activityOf(ev);
    const lastText = [...ev].reverse().find((x) => x.kind === 'text')?.content || '';
    const st = ev.at(-1)?.kind === 'error' ? 'error' : r.status === 'queued' ? 'waiting' : '';
    const state = { ...t.state, e, w, s: st, n: get("SELECT COUNT(*) c FROM run_events WHERE run_id = ? AND kind = 'tool'", runId).c, l: String(lastText).replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').slice(0, 90) };
    const key = JSON.stringify(state);
    if (key === t.lastText) return;
    t.lastText = key; t.state = state;
    t.inflight = widgets.editProgress(t.chatId, t.msgId, state).then(() => { t.last = Date.now(); }).catch((err) => {
      if (/not found|MESSAGE_ID_INVALID/i.test(err.message)) t.msgId = null;
      const wait = noteFlood(err); if (wait) t.pauseUntil = Date.now() + wait * 1000;
    }).finally(() => { t.inflight = null; });
    return t.inflight;
  }
  if (!r || !['running', 'queued'].includes(r.status)) return;
  const p = get('SELECT * FROM projects WHERE id = ?', r.project_id);
  const events = all("SELECT kind, content FROM run_events WHERE run_id = ? AND kind IN ('tool','text','error') ORDER BY id DESC LIMIT 5", runId).reverse();
  const steps = get("SELECT COUNT(*) c FROM run_events WHERE run_id = ? AND kind = 'tool'", runId).c;
  t.tick = (t.tick || 0) + 1;
  const text = progressText(p, r, events, steps, t.tick);
  if (text === t.lastText) return;
  t.lastText = text;
  t.inflight = getApi().editMessageText(t.chatId, t.msgId, text, { parse_mode: 'HTML' })
    .then(() => { t.last = Date.now(); })
    .catch((e) => {
      if (/not modified/i.test(e.message)) return;
      // The status message is gone (deleted or replaced): stop editing it instead of retrying every 3 s.
      if (/not found|can't be edited|MESSAGE_ID_INVALID/i.test(e.message)) { t.msgId = null; return; }
      // Telegram flood limit: wait as long as it asks, without piling more calls on top.
      const wait = noteFlood(e);
      if (wait) { t.pauseUntil = Date.now() + wait * 1000; return; }
      addLog('error', `Статус работы: ${e.message.slice(0, 120)}`);
    })
    .finally(() => { t.inflight = null; });
  await t.inflight;
}

export async function trackRun(runId, chatId, userMsgId, project) {
  const t = { chatId, userMsgId, timer: null, last: 0, pending: null, msgId: null, started: Date.now() };
  live.set(runId, t);
  react(chatId, userMsgId, '👀');
  try {
    // A live widget with its own clock; old apps and errors fall back to a text message.
    t.state = { e: '💭', w: 'Думаю', p: currentProject().id === project.id ? '' : project.name, t0: Date.now(), n: 0, l: '' };
    t.msgId = await widgets.sendProgress(chatId, t.state);
    t.widget = true;
  } catch {
    try {
      const m = await getApi().sendMessage(chatId, `💭 <b>Думаю</b>\n<i>${esc(project.name)} · 0:00</i>`, { ...HTML, disable_notification: true });
      t.msgId = m.message_id;
    } catch (e) {
      addLog('error', `Статус работы: ${e.message.slice(0, 120)}`);
    }
  }
  // Некит's sticker under the status, by state (src/stickers.js); nothing without file_ids.
  t.sticker = new LiveSticker(getApi(), chatId);
  t.sticker.set('thinking');
  t.timer = setInterval(() => { pushDraft(runId); t.sticker.set(runFace(runId)); }, 3000);
}

// The state Некит shows for a run: stumbled on an error, waits in the queue, works with tools, or thinks.
function runFace(runId) {
  const r = get('SELECT status FROM runs WHERE id = ?', runId);
  if (r?.status === 'queued') return 'waiting';
  const lastEv = get("SELECT kind FROM run_events WHERE run_id = ? AND kind IN ('tool','text','error') ORDER BY id DESC LIMIT 1", runId);
  if (lastEv?.kind === 'error') return 'error';
  return get("SELECT 1 x FROM run_events WHERE run_id = ? AND kind = 'tool' LIMIT 1", runId) ? 'working' : 'thinking';
}

export function untrack(runId) {
  const t = live.get(runId);
  if (!t) return null;
  t.done = true;
  clearInterval(t.timer);
  clearTimeout(t.pending);
  live.delete(runId);
  t.sticker?.close();
  return t;
}
