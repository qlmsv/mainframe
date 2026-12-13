// The owner's messages to the bot: text, voice and audio, photos and files (albums come as one
// request). Split out of bot.js (6.12.2026).
import { InlineKeyboard } from 'grammy';
import { config } from './config.js';
import { all, get, run, now, addLog } from './db.js';
import { startRun, requestNewSession } from './agent.js';
import { getItem } from './dispatcher.js';
import { transcribeAudio, voiceEnabled } from './voice.js';
import { quickFor } from './quickbuttons.js';
import * as topics from './topics.js';
import { saveUpload, withAttachments } from './uploads.js';
import { esc, menuFor, currentProject } from './botui.js';
import { HTML, showScreen } from './bot-send.js';
import { cosmetic } from './oops.js';
import { trackRun } from './bot-progress.js';
import { sendNow, sendWait } from './bot-focus.js';

const threadOf = (ctx) => (ctx.msg?.is_topic_message ? ctx.msg.message_thread_id : 1);
export const chatKey = (ctx) => (topics.isTopicGroup(ctx.chat?.id) ? topics.destOf(ctx.chat.id, threadOf(ctx)) : ctx.chat.id);
const projectFor = (ctx) => {
  if (!topics.isTopicGroup(ctx.chat?.id)) return currentProject();
  const id = topics.topicProject(ctx.chat.id, threadOf(ctx), null);
  return (id && get('SELECT * FROM projects WHERE id = ?', id)) || currentProject();
};

/** @param {import('grammy').Bot} bot */
export function registerMessages(bot) {
  async function handleOwnerText(ctx, text, heard = '', { files = false } = {}) {
    const replyTo = ctx.message.reply_to_message?.message_id;
    const link = replyTo ? get('SELECT * FROM bot_msgs WHERE message_id = ?', replyTo) : null;
    // Files never go to a person: a swipe-reply with a screenshot goes to the session.
    // A swipe on an inbox card is never sent at once: it may be a note to the mainframe,
    // not a reply (two notes once went to a bank as e-mails). Ask first; service senders
    // (banks, no-reply, notifications) get no "send" button at all.
    if (link?.inbox_id && !files) {
      const item = getItem(link.inbox_id);
      if (!item) return ctx.reply('Сообщение удалено из входящих. Если это задача для меня, отправь её отдельным сообщением.');
      run('UPDATE inbox SET draft = ?, updated_at = ? WHERE id = ?', text, now(), item.id);
      const service = /no-?reply|notif|alert|bank|care@|support@|mailer|info@|billing|receipt/i.test(item.username || '') || /^(777000)$/.test(String(item.chat_id));
      const kb = new InlineKeyboard();
      if (!service) kb.text(`✅ Отправить ${String(item.name || '').slice(0, 20)}`, `r:${item.id}`).success().row();
      kb.text(`🧠 Это задача: ${config.assistantName}`, `tk:${item.id}`).primary();
      return ctx.reply(`${heard}${service ? `Это сервисная рассылка (${esc(item.username || item.name)}), отвечать туда нельзя.` : `Отправить это ${esc(item.name)}${item.source === 'mail' ? ' письмом' : ''} или это задача мне?`}\n\n<blockquote>${esc(text.slice(0, 800))}</blockquote>`, { ...HTML, reply_markup: kb });
    }
    const p = (link?.project_id && get('SELECT * FROM projects WHERE id = ?', link.project_id)) || projectFor(ctx);
    if (heard) await ctx.reply(heard, HTML);
    const runId = startRun({ projectId: p.id, prompt: text, origin: 'bot' });
    await trackRun(runId, chatKey(ctx), ctx.message.message_id, p);
    return null;
  }

  bot.on('message:text', async (ctx) => {
    // Ответ на «Что поправить?» под карточкой поздравлений (src/birthdays.js).
    if (ctx.message.reply_to_message && await (await import('./birthdays.js')).handleEditReply(ctx).catch(() => false)) return;
    // A quick button: its request goes on as if the owner typed it.
    const quick = quickFor(ctx.message.text);
    // «эта тема для …» in the topics group: tie this topic to a project or a role.
    const bind = topics.isTopicGroup(ctx.chat.id) && /^эта тема (?:для|про|под)\s+(.{2,60})$/i.exec(ctx.message.text.trim());
    if (bind) {
      const r = topics.bindByWords(ctx.chat.id, threadOf(ctx), bind[1], all('SELECT id, name FROM projects'));
      return ctx.reply(r ? `📌 Эта тема теперь для «${esc(r.what)}».` : `Не нашёл проект «${esc(bind[1])}». Есть: ${esc(all('SELECT name FROM projects').map((x) => x.name).join(', '))}; или «входящие», «сводки», «задачи».`, HTML);
    }
    if (quick?.action === 'new') {
      const p = projectFor(ctx);
      const ok = requestNewSession(p.id);
      return ctx.reply(ok ? `🆕 Следующее сообщение начнёт новую сессию в «${esc(p.name)}».` : `Сессия в «${esc(p.name)}» и так новая.`, HTML);
    }
    if (quick?.action === 'now') return sendNow(ctx).catch((e) => ctx.reply(`⚠️ Не получилось: ${esc(e.message)}`, HTML));
    if (quick?.action === 'wait') return sendWait(ctx).catch((e) => ctx.reply(`⚠️ Не получилось: ${esc(e.message)}`, HTML));
    if (quick) {
      try { return await handleOwnerText(ctx, quick.prompt); } catch (e) { return ctx.reply(`⚠️ Не получилось: ${esc(e.message)}`, HTML); }
    }
    const menu = menuFor(ctx.message.text);
    if (menu) {
      const map = { home: 'home', inbox: 'inbox', today: 'today', sessions: 'sess', more: 'sys' };
      return showScreen(ctx, map[menu]).catch((e) => ctx.reply(`Не открылось: ${e.message}`));
    }
    try {
      await handleOwnerText(ctx, ctx.message.text);
    } catch (e) {
      await ctx.reply(`⚠️ Не получилось: ${esc(e.message)}`, HTML);
    }
  });

  // Voice commands: transcribe locally, show what was heard, then handle it like text.
  // Updates are handled one at a time, so the transcription runs in the background:
  // /stop must not wait behind a long voice message.
  bot.on(['message:voice', 'message:audio', 'message:video_note'], (ctx) => {
    handleVoice(ctx).catch((e) => addLog('error', `Голосовое боту: ${e.message}`));
  });

  async function handleVoice(ctx) {
    if (!voiceEnabled()) return ctx.reply('Расшифровка голосовых выключена (WHISPER_URL=off).');
    const started = Date.now();
    let text;
    try {
      await ctx.replyWithChatAction('typing');
      const file = await ctx.getFile();
      const url = `${config.telegramApiRoot}/file/bot${config.botToken}/${file.file_path}`;
      const res = await fetch(url).catch(() => new Promise((r) => setTimeout(r, 3000)).then(() => fetch(url)));
      if (!res.ok) throw new Error(`Telegram не отдал файл (${res.status})`);
      const typing = setInterval(() => ctx.replyWithChatAction('typing').catch(cosmetic('Бот: печатает')), 5000);
      try { text = await transcribeAudio(Buffer.from(await res.arrayBuffer()), file.file_path.split('/').pop()); } finally { clearInterval(typing); }
    } catch (e) {
      addLog('error', `Голосовое боту: ${e.message}`);
      return ctx.reply(`⚠️ Не смог расшифровать: ${esc(e.message)}`, HTML);
    }
    addLog('bot', `Голосовое расшифровано за ${((Date.now() - started) / 1000).toFixed(1)} с`);
    try {
      await handleOwnerText(ctx, text, `🎤 <i>${esc(text)}</i>`);
    } catch (e) {
      await ctx.reply(`🎤 <i>${esc(text)}</i>\n\n⚠️ Не получилось: ${esc(e.message)}`, HTML);
    }
  }

  // Screenshots and files: saved on the Mac, the session gets their paths. An album arrives
  // as several messages, so they are collected for a moment and sent as one task.
  const albums = new Map();
  // Videos and GIFs used to be dropped silently: they are saved like files now.
  bot.on(['message:photo', 'message:document', 'message:video', 'message:animation'], async (ctx) => {
    let file;
    try {
      const f = await ctx.getFile();
      const res = await fetch(`${config.telegramApiRoot}/file/bot${config.botToken}/${f.file_path}`);
      if (!res.ok) throw new Error(`Telegram не отдал файл (${res.status})`);
      const m = ctx.message;
      const name = m.document?.file_name || m.video?.file_name || m.animation?.file_name || f.file_path.split('/').pop();
      file = saveUpload(name, Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      // The Bot API gives bots files up to 20 MB only.
      const big = /too big/i.test(e.message || '');
      return ctx.reply(big
        ? '⚠️ Файл больше 20 МБ, бот Telegram такой не скачивает. Пришли покороче или сжатый, либо ссылкой (Google Диск, YouTube).'
        : `⚠️ Не смог сохранить файл: ${esc(e.message)}`, big ? undefined : HTML);
    }
    const caption = ctx.message.caption || '';
    const group = ctx.message.media_group_id;
    if (!group) {
      try { await handleOwnerText(ctx, withAttachments(caption, [file]), '', { files: true }); } catch (e) { await ctx.reply(`⚠️ Не получилось: ${esc(e.message)}`, HTML); }
      return;
    }
    const a = albums.get(group) || { files: [], caption: '', ctx };
    a.files.push(file);
    if (caption) a.caption = caption;
    clearTimeout(a.timer);
    a.timer = setTimeout(async () => {
      albums.delete(group);
      try { await handleOwnerText(a.ctx, withAttachments(a.caption, a.files), '', { files: true }); } catch (e) { await a.ctx.reply(`⚠️ Не получилось: ${esc(e.message)}`, HTML); }
    }, 1500);
    albums.set(group, a);
  });
}
