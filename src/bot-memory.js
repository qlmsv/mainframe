// Memory in the bot: the memory screen and the card of notes waiting for the owner's yes or no.
// Split out of bot.js (6.12.2026).
import { InlineKeyboard } from 'grammy';
import { get, kvGet, kvSet, addLog } from './db.js';
import { listMemory, listPending, markAnnounced, announced } from './memory.js';
import { esc, tok } from './botui.js';
import { ownerId, cut, sendOwner } from './bot-send.js';

// Memory: how much is known and what waits for approval.
export function memoryScreen() {
  const notes = listMemory();
  const pending = listPending();
  const first = pending.slice(0, 3);
  const lines = [`🧠 <b>Память</b> · ${notes.length} заметок`, '<i>Полный список и поиск: пульт → «Память».</i>'];
  if (first.length) {
    const card = pendingCard(first.map((n) => n.file));
    lines.push('', `<b>На проверку: ${pending.length}</b>`, card.text);
    return { text: lines.join('\n'), kb: card.kb };
  }
  lines.push('', 'Новых заметок на проверку нет. Новые правила сохраняются после твоего одобрения.');
  return { text: lines.join('\n'), kb: new InlineKeyboard() };
}

// Approval is tied to what is displayed on this card. Long rules require the full review in the web panel.
export function pendingCard(files, resolved = {}) {
  const size = Math.max(120, Math.min(800, Math.floor(2300 / Math.max(1, files.length))));
  const pend = new Map(listPending().map((n) => [n.file, n]));
  const memo = kvGet('memory_card_text', {});
  const lines = ['🧠 <b>Запомнить?</b> <i>Правила вступают в силу только после твоего одобрения.</i>'];
  const kb = new InlineKeyboard();
  for (const f of files) {
    const n = pend.get(f);
    if (n) {
      memo[f] = n.title;
      const replaces = n.replaces.length ? `\nЗаменяет: ${n.replaces.join(', ')}` : '';
      const info = n.body + replaces;
      const restricted = (n.rule || n.replaces.length > 0) && (info.length > size || n.title.length > 80);
      lines.push('', `<b>${n.rule ? 'Правило: ' : ''}${esc(cut(n.title, 80))}</b>\n<blockquote expandable>${esc(cut(info, size))}</blockquote>`);
      if (restricted) lines.push('<i>Полный текст и подтверждение: пульт → «Память».</i>');
      if (!restricted) kb.text(`✅ ${cut(n.title, 26)}`, `mem:y:${tok({ f, files, resolved })}`).success();
      kb.text('❌', `mem:n:${tok({ f, files, resolved })}`).row();
    } else lines.push('', `${resolved[f] === 'y' ? '✅ ' : resolved[f] === 'n' ? '❌ ' : ''}<s>${esc(memo[f] || f)}</s>`);
  }
  kvSet('memory_card_text', memo);
  return { text: lines.join('\n'), kb, open: files.some((f) => pend.has(f)) };
}

// The owner's day comes in two messages (morning and evening digest tasks, kv digest_tasks
// {morning: taskId, evening: taskId}). With an evening digest, notes to approve wait for it.
export const digestTasks = () => kvGet('digest_tasks', {});
export const digestKind = (taskName) => {
  if (!taskName) return null;
  const d = digestTasks();
  for (const k of ['morning', 'evening']) if (d[k] && get('SELECT name FROM tasks WHERE id = ?', Number(d[k]))?.name === taskName) return k;
  return null;
};

// All notes not yet shown, as one card (bodies get shorter the more notes there are).
export async function sendPendingCard() {
  const seen = announced();
  const fresh = listPending().map((n) => n.file).filter((f) => !seen[f]).slice(0, 3);
  if (!fresh.length || !ownerId()) return;
  const { text, kb } = pendingCard(fresh);
  await sendOwner(text, { reply_markup: kb, disable_notification: true });
  markAnnounced(fresh);
}

let pendingTimer = null;
export function announcePending() {
  clearTimeout(pendingTimer);
  if (digestTasks().evening) return; // shown with the evening message
  // A minute of quiet, so the nightly digest's several notes come as one card.
  pendingTimer = setTimeout(async () => {
    const seen = announced();
    const fresh = listPending().map((n) => n.file).filter((f) => !seen[f]);
    if (!fresh.length || !ownerId()) return;
    try {
      // Three notes per card: a Telegram message holds 4096 characters.
      for (let i = 0; i < fresh.length; i += 3) {
        const part = fresh.slice(i, i + 3);
        const { text, kb } = pendingCard(part);
        await sendOwner(text, { reply_markup: kb, disable_notification: true });
        markAnnounced(part);
      }
    } catch (e) { addLog('error', `Память, карточка: ${e.message.slice(0, 120)}`); }
  }, 60000);
}

/** Drops a card still waiting to be sent (on shutdown). */
export function cancelPendingCard() {
  clearTimeout(pendingTimer);
  pendingTimer = null;
}
