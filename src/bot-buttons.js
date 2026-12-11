// Inline buttons of the bot (callback_query): one router for every «kind:a:b» button. Split out of
// bot.js (6.12.2026); bot.js passes in the helpers that live with its chat and progress state.
import { InlineKeyboard } from 'grammy';
import * as widgets from './widgets.js';

import { config } from './config.js';

import { all, get, run, kvSet } from './db.js';
import { bus } from './bus.js';

import { startRun, stopAll, resumeAll, stopRun, requestNewSession } from './agent.js';
import { forwardItem, replyItem, queueInboxReply, ignoreItem, getItem, setChatIgnored } from './dispatcher.js';
import { fireTask, updateTask } from './scheduler.js';

import { decideSend } from './mailbox.js';
import { completeReminder } from './apple.js';

import { cancelSend, getSend } from './outbox.js';
import { modelState, saveModelSettings } from './models.js';

import { approvePending, rejectPending } from './memory.js';
import { esc, untok, currentProject, inboxCard, screen, projectScreen } from './botui.js';
import { ownerId, cut, HTML, sendOwner, edit, remember } from './bot-send.js';

export { ownerId, sendOwner };
import { cosmetic } from './oops.js';

const INBOX_BUTTONS = new Set(['c', 'f', 'pick', 'tk', 'r', 'i', 'e', 'ig']);
const PROJECT_BUTTONS = new Set(['s', 'sel', 'p', 'ns', 'f']);
const TASK_BUTTONS = new Set(['t', 'tt']);
const askTaps = new Map(); // answer-button taps: chat:message → time

/**
 * @param {import('grammy').Bot} bot
 * @param {{ sendMenu: Function, trackRun: Function, memoryScreen: Function, pendingCard: Function, undoMessage: Function,
 *   undoLabels: Map<number, string>, openWidget: Function, chatKey: Function, modelScreen: Function }} deps
 */
export function registerButtons(bot, { sendMenu, trackRun, memoryScreen, pendingCard, undoMessage, undoLabels, openWidget, chatKey, modelScreen }) {
  bot.on('callback_query:data', async (ctx) => {
    const [kind, a, b, targetState] = ctx.callbackQuery.data.split(':');
    let toast;
    try {
      const modButton = (await import('./modules.js')).buttonHandler(kind);
      if (modButton) {
        const text = await modButton(a, b, ctx);
        await ctx.answerCallbackQuery(text ? { text } : undefined);
        return;
      }
      // Поздравления с днём рождения (src/birthdays.js): bd:<ok|ed|no>:<день>.
      if (kind === 'bd') {
        const text = await (await import('./birthdays.js')).handleButton(a, b, ctx);
        await ctx.answerCallbackQuery(text ? { text } : undefined);
        return;
      }
      // A button may outlive the record it was made for. Refresh that list, without
      // mutating the current project or silently applying an action to a different item.
      const item = INBOX_BUTTONS.has(kind) ? getItem(Number(a)) : null;
      const project = PROJECT_BUTTONS.has(kind)
        ? get('SELECT * FROM projects WHERE id = ?', Number(kind === 'f' ? b : a)) : null;
      const task = TASK_BUTTONS.has(kind) ? get('SELECT id, enabled FROM tasks WHERE id = ?', Number(a)) : null;
      if (INBOX_BUTTONS.has(kind) && !item) {
        toast = 'Сообщение удалено из входящих';
        await edit(ctx, await screen('inbox'));
      } else if (PROJECT_BUTTONS.has(kind) && !project) {
        toast = 'Сессия больше не существует';
        await edit(ctx, item ? inboxCard(item, 'view') : await screen('sess'));
      } else if (TASK_BUTTONS.has(kind) && !task) {
        toast = 'Задача больше не существует';
        await edit(ctx, await screen('sched', b));
      } else if (kind === 'wg') {
        toast = await widgets.cardButton(ctx.chat.id, ctx.callbackQuery.message.message_id, ctx.callbackQuery.data);
      } else if (kind === 'wo') {
        await openWidget(ctx.chat.id, a);
      } else if (kind === 'n') {
        await edit(ctx, await screen(a, b));
      } else if (kind === 'c') {
        await edit(ctx, inboxCard(item, 'view'));
      } else if (kind === 's') {
        await edit(ctx, projectScreen(project.id));
      } else if (kind === 'sel' || kind === 'p') {
        kvSet('bot_project', project.id);
        toast = `Команды идут в «${project.name}»`;
        if (kind === 'sel' && ctx.callbackQuery.message?.text?.startsWith('🧠')) await edit(ctx, projectScreen(project.id));
        await sendMenu(ctx.chat.id);
      } else if (kind === 'ns') {
        const scheduled = requestNewSession(project.id);
        if (scheduled) bus.change('project', project.id);
        toast = scheduled ? 'Следующее сообщение начнёт новую сессию с передачей дел' : 'Сессия и так новая';
      } else if (kind === 'f') {
        await forwardItem(item.id, { projectId: project.id });
        toast = `Отправил в «${project.name}»`;
        const fresh = getItem(item.id);
        await edit(ctx, fresh ? inboxCard(fresh, 'view') : await screen('inbox'));
      } else if (kind === 'pick') {
        const kb = new InlineKeyboard();
        for (const p of all('SELECT id, name FROM projects ORDER BY is_default DESC, name')) kb.text(p.name.slice(0, 30), `f:${a}:${p.id}`).row();
        kb.text('← Назад', `c:${a}`);
        await ctx.editMessageReplyMarkup({ reply_markup: kb });
      } else if (kind === 'tk') {
        // The swipe text is an instruction about this item, for the current project.
        if (!item.draft?.trim()) throw new Error('Черновик уже обработан или пуст');
        const p = currentProject();
        const prompt = `Владелец написал про ${item.source === 'mail' ? 'письмо' : 'сообщение'} от ${item.name}${item.username ? ` (${item.username})` : ''}:\n«${item.draft || ''}»\n\nСамо ${item.source === 'mail' ? 'письмо' : 'сообщение'}:\n"""\n${String(item.text || '').slice(0, 2000)}\n"""\n\nЭто указание тебе, а не ответ отправителю. Отправителю ничего не пиши.`;
        run('UPDATE inbox SET draft = NULL WHERE id = ?', item.id);
        const runId = startRun({ projectId: p.id, prompt, origin: 'bot' });
        await ctx.editMessageReplyMarkup().catch(cosmetic('Бот: кнопки'));
        await trackRun(runId, chatKey(ctx), ctx.callbackQuery.message?.message_id, p);
        toast = `Задача ушла в «${p.name}»`;
      } else if (kind === 'r') {
        const text = String(item.draft || '').trim();
        if (config.sendUndoSec > 0 && text) {
          const q = queueInboxReply(item.id, { text });
          toast = await undoMessage(ctx, q, `ответ ${item.name}`);
        } else {
          const sent = await replyItem(item.id);
          toast = `Ответил ${item.name}`;
          await edit(ctx, sent ? inboxCard(sent, 'view') : await screen('inbox'));
        }
      } else if (kind === 'i') {
        await edit(ctx, inboxCard(ignoreItem(item.id), 'view'));
      } else if (kind === 'e') {
        // «Править»: the owner answers this prompt with his own text; the usual reply-to-card flow
        // then asks once more whether to send it to the person or take it as a task.
        const draft = String(item.draft || '').trim();
        const msg = await ctx.reply(`✏️ Напиши свой вариант ответа <b>${esc(item.name || '')}</b> ответом на это сообщение.${draft ? `\n\nЧерновик (нажми, чтобы скопировать):\n<code>${esc(cut(draft, 3000))}</code>` : ''}`,
          { ...HTML, reply_markup: { force_reply: true, input_field_placeholder: 'Твой ответ' } });
        remember(msg, { inboxId: item.id });
        toast = 'Жду твой вариант';
      } else if (kind === 'ig') {
        const r = setChatIgnored(item.chat_id, true);
        toast = `Чат «${cut(r.name, 40)}» игнорирую. Вернуть: /ignore`;
        await edit(ctx, inboxCard(getItem(item.id), 'view'));
      } else if (kind === 'igc') {
        const v = untok(a);
        if (!v?.chat) throw new Error('Кнопка устарела, открой /ignore заново');
        const r = setChatIgnored(v.chat, v.on);
        toast = r.ignored ? `Игнорирую «${cut(r.name, 40)}»` : `Снова слежу за «${cut(r.name, 40)}»`;
        await edit(ctx, await screen('ign', v.page));
      } else if (kind === 'ms') {
        const { sent, queued, m } = await decideSend(a, b === '1');
        await ctx.editMessageReplyMarkup().catch(cosmetic('Бот: кнопки'));
        if (queued) toast = await undoMessage(ctx, queued, `письмо ${m.to}, «${m.subject}»`);
        else {
          toast = sent ? `Отправил: ${m.to}` : 'Письмо не отправлено';
          await ctx.reply(sent ? `📤 Отправлено: ${esc(m.to)}, «${esc(m.subject)}»` : '🗑 Письмо отменено', HTML);
        }
      } else if (kind === 'ox') {
        const row = getSend(a);
        toast = cancelSend(a) ? 'Отменено, не отправил' : row?.status === 'sent' ? 'Уже отправлено' : row?.status === 'uncertain' ? 'Доставка не подтверждена' : 'Уже не отменить';
        const what = undoLabels.get(Number(a)) || row?.target || '';
        await ctx.editMessageText(toast === 'Отменено, не отправил' ? `↩️ Отменено, не отправил: ${esc(what)}` : `${row?.status === 'sent' ? '📤 Уже отправлено' : row?.status === 'uncertain' ? '⚠️ Доставка не подтверждена' : '⚠️ Уже не отменить'}: ${esc(what)}`, HTML).catch(cosmetic('Бот: правка карточки'));
      } else if (kind === 'x') {
        toast = stopRun(Number(a)) ? 'Остановлено' : 'Запуск уже завершён или удалён';
        await ctx.editMessageReplyMarkup().catch(cosmetic('Бот: кнопки'));
      } else if (kind === 't') {
        fireTask(task.id, true);
        toast = 'Запустил, итог пришлю';
      } else if (kind === 'tt') {
        // Older buttons were toggles. New buttons carry the desired state, so two
        // taps or two open screens do not unexpectedly undo the first change.
        const enabled = targetState === '0' || targetState === '1' ? Number(targetState) : (task.enabled ? 0 : 1);
        if (enabled !== task.enabled) updateTask(task.id, { enabled });
        await edit(ctx, await screen('sched', b));
      } else if (kind === 'rc') {
        const id = untok(a);
        if (!id) throw new Error('Кнопка устарела, открой «Сегодня» заново');
        await completeReminder(id);
        toast = 'Выполнено';
        await edit(ctx, await screen('today'));
      } else if (kind === 'ask') {
        // An answer button from before tokens were stored: its own text on the message is the answer.
        const btn = (ctx.callbackQuery.message?.reply_markup?.inline_keyboard || []).flat().find((b) => b.callback_data === ctx.callbackQuery.data);
        const v = untok(a) || (btn?.text ? { text: btn.text, projectId: currentProject().id } : null);
        if (!v) throw new Error('Кнопка устарела, напиши ответ текстом');
        const p = get('SELECT * FROM projects WHERE id = ?', v.projectId);
        if (!p) throw new Error('Сессия больше не существует. Напиши ответ в нужную сессию');
        // A second tap before the buttons are gone (two «Да, выкладывай» in a row): one answer only.
        const key = `${ctx.chat?.id}:${ctx.callbackQuery.message?.message_id}`;
        if (Date.now() - (askTaps.get(key) || 0) < 120000) { await ctx.answerCallbackQuery({ text: 'Уже принято' }).catch(cosmetic('Бот: ответ на кнопку')); return; }
        askTaps.set(key, Date.now());
        for (const [k, t] of askTaps) if (Date.now() - t > 600000) askTaps.delete(k);
        await ctx.editMessageReplyMarkup().catch(cosmetic('Бот: кнопки'));
        const runId = startRun({ projectId: p.id, prompt: v.text, origin: 'bot' });
        await trackRun(runId, chatKey(ctx), null, p);
        toast = `Ответ: ${v.text}`.slice(0, 190);
      } else if (kind === 'mem' && (a === 'y' || a === 'n')) {
        const v = untok(b) || {};
        const resolved = { ...v.resolved };
        try {
          (a === 'y' ? approvePending : rejectPending)(v.f);
          resolved[v.f] = a;
          toast = a === 'y' ? 'Запомнил' : 'Не запоминаю';
        } catch (e) { toast = cut(e.message, 120); }
        if (v.files) {
          const { text, kb } = pendingCard(v.files, resolved);
          await ctx.editMessageText(text, { ...HTML, reply_markup: kb }).catch(cosmetic('Бот: правка карточки'));
        } else await edit(ctx, memoryScreen());
      } else if (kind === 'mem') {
        // Legacy bulk buttons do not approve proposals that were not reviewed individually.
        toast = 'Эта кнопка устарела. Проверь заметки по одной.';
        await edit(ctx, memoryScreen());
      } else if (kind === 'mdl') {
        const cur = modelState();
        if (a !== 'claude' && a !== cur.provider && !cur.keySet) throw new Error('Сначала введи ключ этого провайдера в пульте: Система → Модель');
        saveModelSettings({ provider: a });
        const m = modelScreen();
        toast = a === 'claude' ? 'Модель: Claude' : 'Провайдер сменён. Проверь ключ кнопкой «Проверить» в пульте';
        await ctx.editMessageText(m.text, { ...HTML, reply_markup: m.kb }).catch(cosmetic('Бот: правка карточки'));
      } else if (kind === 'sys') {
        if (a === 'stop') { stopAll(); toast = 'Всё остановлено'; }
        else if (a === 'resume') { resumeAll(); toast = 'Автоматика включена'; }
        else throw new Error('Кнопка устарела, открой «Система» заново');
        await edit(ctx, await screen('sys'));
      }
      await ctx.answerCallbackQuery(toast ? { text: toast } : undefined);
    } catch (e) {
      await ctx.answerCallbackQuery({ text: cut(e.message, 190), show_alert: true }).catch(cosmetic('Бот: ответ на кнопку'));
    }
  });
}
