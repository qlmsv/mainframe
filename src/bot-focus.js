// «Что сейчас» (/now) and «Ждёт тебя» (/wait) in the bot: the screens and their buttons (src/focus.js).
// fn:<d|o|l>:<key>  the deed card: done, another one, later (3 hours);
// fw:<y|n|o|l>:<key> a waiting item: yes, no, open, later; fw:r refreshes the list.
import { startRun } from './agent.js';
import { get } from './db.js';
import { getItem } from './dispatcher.js';
import * as focus from './focus.js';
import { inboxCard, currentProject } from './botui.js';
import { HTML, cut, remember } from './bot-send.js';
import { resultMessage } from './bot-results.js';
import { trackRun } from './bot-progress.js';
import { cosmetic, logged } from './oops.js';

const shown = new Map(); // chat:message → the deed key on that card, for the late step from the model

// The card is sent with a step by rule at once; the model's step replaces it a few seconds later.
function refine(api, chatId, msgId, item, total) {
  // FOCUS_STEPS=rule: no model call, the step by rule stays.
  if (!item || focus.cachedStep(item) || process.env.FOCUS_STEPS === 'rule') return;
  focus.askStep(item).then((s) => {
    if (shown.get(`${chatId}:${msgId}`) !== item.key) return;
    const c = focus.nowCard(item, s, total);
    return api.editMessageText(chatId, msgId, c.text, { ...HTML, reply_markup: { inline_keyboard: c.rows } });
  }).catch((e) => { if (!/not modified/i.test(String(e?.message))) logged('Фокус: шаг от модели')(e); });
}
function remember_(chatId, msgId, item) {
  shown.set(`${chatId}:${msgId}`, item?.key || null);
  if (shown.size > 200) shown.delete(shown.keys().next().value);
}

export async function sendNow(ctx) {
  const { item, total } = focus.pickNow();
  const c = focus.nowCard(item, null, total);
  const m = await ctx.reply(c.text, { ...HTML, reply_markup: { inline_keyboard: c.rows } });
  remember_(ctx.chat.id, m.message_id, item);
  refine(ctx.api, ctx.chat.id, m.message_id, item, total);
  return m;
}

export async function sendWait(ctx) {
  const c = focus.waitCard();
  return ctx.reply(c.text, { ...HTML, ...(c.rows.length ? { reply_markup: { inline_keyboard: c.rows } } : {}) });
}

const editTo = (ctx, c) => ctx.editMessageText(c.text, { ...HTML, reply_markup: { inline_keyboard: c.rows } })
  .catch((e) => { if (!/not modified/i.test(e.message)) throw e; });

/** @param {import('grammy').Bot} bot @param {{ chatKey: Function }} deps */
export function registerFocus(bot, { chatKey }) {
  bot.command('now', (ctx) => sendNow(ctx));
  bot.command('wait', (ctx) => sendWait(ctx));

  bot.callbackQuery(/^fn:([dol]):(.+)$/, async (ctx) => {
    const [, act, key] = ctx.match;
    let toast;
    try {
      let after = null;
      if (act === 'd') toast = `✅ ${cut(String(focus.doneNow(key)), 60)}`;
      else if (act === 'l') { focus.snooze(key, 3); toast = 'Убрал на 3 часа'; } else after = key;
      const { item, total } = focus.pickNow(after);
      if (act === 'o' && item?.key === key) toast = 'Других дел нет';
      await editTo(ctx, focus.nowCard(item, null, total));
      remember_(ctx.chat.id, ctx.callbackQuery.message.message_id, item);
      refine(ctx.api, ctx.chat.id, ctx.callbackQuery.message.message_id, item, total);
    } catch (e) { toast = cut(e.message, 180); }
    await ctx.answerCallbackQuery(toast ? { text: toast } : undefined).catch(cosmetic('Фокус: ответ на кнопку'));
  });

  bot.callbackQuery(/^fw:(r)$|^fw:([ynol]):(.+)$/, async (ctx) => {
    const act = ctx.match[1] || ctx.match[2], key = ctx.match[3];
    let toast;
    try {
      if (act === 'l') { focus.snooze(key, 3); toast = 'Убрал на 3 часа'; }
      if (act === 'y' || act === 'n') {
        const r = focus.decideWait(key, act === 'y');
        toast = r.toast;
        // A session's own answer button: the same as tapping it under that answer.
        if (r.answer) {
          const p = get('SELECT * FROM projects WHERE id = ?', r.answer.projectId);
          if (!p) throw new Error('Эта сессия больше не существует');
          const runId = startRun({ projectId: p.id, prompt: r.answer.text, origin: 'bot' });
          await trackRun(runId, chatKey(ctx), null, p);
        }
      }
      if (act === 'o') {
        const x = focus.findWait(key);
        if (!x) toast = 'Этого уже нет в списке';
        else if (x.kind === 'inbox') {
          // The usual inbox card with its own buttons: nothing goes out without «Отправить» there.
          const item = getItem(x.inbox);
          const card = inboxCard(item, 'view');
          remember(await ctx.reply(card.text, { ...HTML, ...(card.kb.inline_keyboard.length ? { reply_markup: card.kb } : {}) }), { inboxId: item.id });
        } else if (x.kind === 'ask') {
          const r = focus.askRun(key);
          const msg = resultMessage(r, { id: r.project_id, name: r.project });
          await ctx.reply(msg.text, { ...HTML, reply_markup: msg.kb });
        } else {
          // No yes/no here: the item goes to the main session as the owner's own message.
          const p = currentProject();
          const runId = startRun({ projectId: p.id, prompt: x.open, origin: 'bot' });
          await trackRun(runId, chatKey(ctx), null, p);
          toast = `Открыл в «${p.name}»`;
        }
      }
      await editTo(ctx, focus.waitCard());
    } catch (e) { toast = cut(e.message, 180); }
    await ctx.answerCallbackQuery(toast ? { text: toast } : undefined).catch(cosmetic('Фокус: ответ на кнопку'));
  });
}
