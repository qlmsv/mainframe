// Sending to Telegram: retries, flood waits, HTML fallback, the owner's chat, menus and screens.
// Split out of bot.js (6.12.2026) so handlers and result delivery share one sender.
import { config } from './config.js';
import { run, now, kvGet } from './db.js';
import * as topics from './topics.js';
import { currentProject, esc, mainKeyboard, screen } from './botui.js';

/** @type {import('grammy').Api | null} */
let api = null;
/** bot.js sets the API once the bot is created. */
export const setApi = (a) => { api = a; };
/** The bot's API for modules that call Telegram directly (null before the bot starts). */
export const getApi = () => api;

export const ownerId = () => config.ownerTgId || kvGet('owner_tg_id', null);
export const cut = (s, n = 3800) => (s && s.length > n ? `${s.slice(0, n)}…` : s || '');
export const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

// Bot message -> what replying to it should do. Old links are pruned after 30 days.
export function remember(msg, { inboxId = null, projectId = null }) {
  if (!msg?.message_id) return;
  run('INSERT OR REPLACE INTO bot_msgs (message_id, inbox_id, project_id, created_at) VALUES (?, ?, ?, ?)', msg.message_id, inboxId, projectId, now());
  run('DELETE FROM bot_msgs WHERE created_at < ?', now() - 30 * 86400000);
}

// A network blip or a short flood wait should not lose a message: retry 3 times (2, 5, 15 s)
// or after the wait Telegram asks for, up to 2 minutes.
// One flood wait for the whole bot: when Telegram says «retry after N», every status edit stops
// until then (the answers wait their turn), instead of each tracker hammering on its own.
let floodUntil = 0;
/** True while Telegram asked the whole bot to wait. */
export const flooded = () => Date.now() < floodUntil;
export const noteFlood = (e) => { const ra = Number(e?.parameters?.retry_after || String(e?.message || "").match(/retry after (\d+)/)?.[1] || 0); if (ra) floodUntil = Math.max(floodUntil, Date.now() + ra * 1000); return ra; };
export async function withRetry(fn) {
  const waits = [2000, 5000, 15000];
  for (let i = 0; ; i++) {
    if (floodUntil > Date.now()) await new Promise((r) => setTimeout(r, Math.min(floodUntil - Date.now() + 300, 180000)));
    try { return await fn(); } catch (e) {
      const ra = noteFlood(e);
      const net = /Network request|ETIMEDOUT|ECONNRESET|EAI_AGAIN|fetch failed|socket hang up/i.test(e.message);
      if (i >= waits.length || (!net && !ra) || ra > 180) throw e;
      await new Promise((r) => setTimeout(r, ra ? ra * 1000 + 500 : waits[i]));
    }
  }
}

// HTML first; if Telegram rejects the markup (or the effect), send it again plainly.
export async function send(chatId, html, extra = {}) {
  try {
    return await withRetry(() => api.sendMessage(chatId, html, { ...HTML, ...extra }));
  } catch (e) {
    if (extra.message_effect_id && /effect/i.test(e.message)) {
      const { message_effect_id, ...rest } = extra;
      return send(chatId, html, rest);
    }
    if (/parse entities|can't parse|unsupported start tag|Unexpected end tag/i.test(e.message)) {
      const plain = html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return api.sendMessage(chatId, cut(plain), { ...extra, parse_mode: undefined, message_effect_id: undefined });
    }
    throw e;
  }
}

export async function sendOwner(html, extra = {}) {
  // The owner's channel can be MAX instead of Telegram (src/max.js).
  if (config.channel === 'max') { const { maxSendOwner } = await import('./max.js'); return maxSendOwner(html, extra); }
  const id = ownerId();
  if (!api || !id) throw new Error('Бот не подключён или владелец не привязан');
  // extra.topic: inbox | summary | todos → that topic of the owner's group (src/topics.js), if there is one.
  const { topic, ...rest } = extra;
  return send((topic && topics.destFor(topic)) || id, html, rest);
}

export async function edit(ctx, { text, kb: kb0 }) {
  const kb = forChat(ctx, kb0);
  try {
    await ctx.editMessageText(text, { ...HTML, reply_markup: kb });
  } catch (e) {
    if (/message is not modified/i.test(e.message)) return;
    if (/can't be edited|message to edit not found/i.test(e.message)) { await ctx.reply(text, { ...HTML, reply_markup: kb }); return; }
    throw e;
  }
}

// Telegram accepts web_app buttons only in the private chat: in a group (a topic) those buttons go.
const forChat = (ctx, kb) => {
  if (!kb || ctx.chat?.type === 'private') return kb;
  return { inline_keyboard: (kb.inline_keyboard || []).map((r) => r.filter((b) => !b.web_app)).filter((r) => r.length) };
};

// The reply keyboard carries the input placeholder, so it is re-sent when the target changes.
export async function sendMenu(chatId, note) {
  const p = currentProject();
  await api.sendMessage(chatId, note || `🎯 Команды идут в <b>${esc(p.name)}</b>`, { ...HTML, reply_markup: mainKeyboard(p) });
}

export async function showScreen(ctx, name, arg) {
  const s = await screen(name, arg);
  return ctx.reply(s.text, { ...HTML, reply_markup: forChat(ctx, s.kb) });
}
