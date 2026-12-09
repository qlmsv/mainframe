import { Bot, InlineKeyboard, API_CONSTANTS } from 'grammy';


import * as widgets from './widgets.js';

import { ensureStickerSet } from './stickers.js';

import { config } from './config.js';

import { run, now, kvGet, kvSet, addLog } from './db.js';

import { bus } from './bus.js';

import { startRun, stopAll, resumeAll, stopRun, requestNewSession } from './agent.js';

import { onInboxUpdate } from './dispatcher.js';



import { setMailApprover } from './mailbox.js';
import * as chatsetup from './chatsetup.js';


import * as topics from './topics.js';


import { attachMessage, onSendDone } from './outbox.js';
import { modelState } from './models.js';
import { listMemory } from './memory.js';
import { esc, mainKeyboard, currentProject, inboxCard } from './botui.js';
import { ownerId, cut, HTML, remember, sendOwner, setApi, sendMenu, showScreen } from './bot-send.js';

export { ownerId, sendOwner };
import { cosmetic, logged } from './oops.js';

import { registerButtons } from './bot-buttons.js';
import { registerMessages, chatKey } from './bot-messages.js';
import { registerFocus } from './bot-focus.js';
import { startDelivery } from './bot-results.js';
import { live, pushDraft, trackRun } from './bot-progress.js';
import { announcePending, cancelPendingCard, memoryScreen, pendingCard } from './bot-memory.js';


export const botState = { status: 'off', username: null, error: null };
let bot = null; // 🎉



export async function updateMenuButton() {
  const id = ownerId();
  const url = config.publicUrl;
  if (!bot || !id || !url?.startsWith('https://')) return;
  try {
    await bot.api.setChatMenuButton({ chat_id: Number(id), menu_button: { type: 'web_app', text: 'Пульт', web_app: { url } } });
  } catch (e) {
    addLog('error', `Кнопка Mini App: ${e.message}`);
  }
}

bus.on('change', (e) => {
  if (e.type !== 'run_event' || !live.has(e.id)) return;
  const t = live.get(e.id);
  if (t.pending) return;
  const wait = Math.max(0, 1500 - (Date.now() - t.last));
  t.pending = setTimeout(() => { t.pending = null; pushDraft(e.id); }, wait);
});

// First-run interview: the session asks one question at a time and saves the answers to the
// shared memory, so every later session already knows who it works for.
export const ONBOARDING_PROMPT = `Это первое знакомство с владельцем мейнфрейма. Проведи короткое интервью, чтобы потом работать без лишних вопросов.
Правила: задавай по одному вопросу за сообщение, коротко и по-человечески. После каждого ответа сразу сохраняй факт через mainframe memory_save (без pending) и задавай следующий вопрос. Не больше 10 вопросов. Если человек пишет «хватит» или «потом», заканчивай.
Темы по порядку:
1. Как к нему обращаться, где живёт (город и часовой пояс), на каком языке общаться. (type user)
2. Чем занимается: работа, проекты, компании, роль. (type user и project)
3. Что продаёт или чем зарабатывает, цены и ссылки, куда вести людей. (type user, name offer)
4. Как писать от его имени: тон, длина, что нельзя (слова, тире, эмодзи), примеры его фраз. (type feedback, с «Почему» и «Как применять»)
5. Ключевые люди: партнёры, клиенты, семья, кому отвечать быстро. (type people, одна заметка на человека)
6. Что ему не нравится в работе помощников и что делать только после его «да». (type feedback)
7. Какие рутины он хочет отдать: сводки, напоминания, разбор почты, посты. Предложи поставить 1–3 задачи по расписанию через mainframe create_cron_task и поставь, если он согласен.
8. Есть ли Telegram-канал и соцсети, сайт, бот продаж. (type reference)
В конце коротко перечисли, что запомнил, и подскажи 3 первые команды: «запомни, что…», задача голосом, /memory.
Начни с короткого приветствия в одну строку и первого вопроса.`;

// The undo window of a send (src/outbox.js): one message with «Отменить», edited when it went.
async function undoMessage(ctx, q, what) {
  if (q.repeated) {
    await ctx.reply(`📤 Это уже ${q.status === 'sent' ? 'отправлено' : 'в очереди на отправку'} (${esc(what)}), второй раз не отправляю.`, HTML);
    return 'Уже отправлено';
  }
  const sec = Math.max(1, Math.round((q.dueAt - Date.now()) / 1000));
  const m = await ctx.reply(`⏳ Отправлю через ${sec} с: ${esc(what)}`, { ...HTML, reply_markup: new InlineKeyboard().text('↩️ Отменить', `ox:${q.id}`) });
  attachMessage(q.id, ctx.chat.id, m.message_id);
  undoLabels.set(q.id, what);
  return `Отправлю через ${sec} с`;
}
const undoLabels = new Map(); // outbox id -> what it sends, for the edited message
onSendDone(async (row) => {
  if (!bot || !row.chat_id || !row.message_id) return;
  const what = undoLabels.get(row.id) || row.target;
  undoLabels.delete(row.id);
  const text = row.status === 'sent' ? `📤 Отправлено: ${esc(what)}`
    : row.status === 'uncertain' ? `⚠️ Доставка не подтверждена (${esc(what)}). Проверь отправленные в исходном сервисе. Повтор заблокирован.`
      : `⚠️ Не ушло (${esc(what)}): ${esc(String(row.error || 'отправка не подтвердилась').slice(0, 200))}`;
  await bot.api.editMessageText(Number(row.chat_id), Number(row.message_id), text, HTML).catch(cosmetic('Бот: правка карточки'));
});

export function startBot() {
  if (config.channel === 'max') {
    botState.status = 'running'; // the owner's channel is MAX (src/max.js has its own state)
    import('./max.js').then(({ startMax }) => startMax()).catch((e) => addLog('error', `MAX: ${e.message}`));
    return;
  }
  if (!config.botToken) {
    botState.status = 'not_configured';
    return;
  }
  // TELEGRAM_API_ROOT: a relay to api.telegram.org (where Telegram is blocked) or a test stub.
  bot = new Bot(config.botToken, config.telegramApiCustom ? { client: { apiRoot: config.telegramApiRoot } } : undefined);
  setApi(bot.api);
  // «chatId#threadId» anywhere a chat id goes: the call lands in that topic of the owner's group.
  bot.api.config.use(topics.topicTransformer);
  // A letter from a session leaves only after the owner's button (src/mailbox.js).
  setMailApprover(async (id, m) => {
    const kb = new InlineKeyboard().text('📤 Отправить', `ms:${id}:1`).text('Отмена', `ms:${id}:0`);
    const head = `✉️ <b>Письмо ждёт твоего «да»</b>\nКому: ${esc(m.to)}${m.cc ? `\nКопия: ${esc(m.cc)}` : ''}\nТема: ${esc(m.subject)}`;
    await sendOwner(`${head}\n<blockquote expandable>${esc(cut(m.body, 3000))}</blockquote>`, { reply_markup: kb, disable_notification: false });
  });

  // Widgets ask for fresh data (Bot API 10.4): only the owner gets answers.
  bot.use(async (ctx, next) => {
    const q = ctx.update.widget_query || ctx.update.shared_widget_query;
    if (!q) return next();
    await widgets.answerQuery(q, String(q.from?.id) === String(ownerId()));
  });
  // Setup in the chat (src/chatsetup.js): the port the setup talks through.
  const tgPort = (chatId) => ({
    canDelete: true,
    send: async (text, rows) => (await bot.api.sendMessage(chatId, text, { ...HTML, link_preview_options: { is_disabled: true }, ...(rows ? { reply_markup: { inline_keyboard: rows.map((r) => r.map((b) => (b.url ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data }))) } } : {}) })).message_id,
    del: async (id) => { await bot.api.deleteMessage(chatId, id); return true; },
  });
  const claimOwner = async (ctx, text) => {
    if (!(await chatsetup.claim(tgPort(ctx.chat.id), ctx.from, text))) return;
    kvSet('owner_tg_id', String(ctx.from.id));
    await updateMenuButton().catch(logged('Бот: кнопка меню'));
  };
  // A fresh bot installed with CHAT_SETUP=on: the first person who writes in private is the owner.
  bot.use(async (ctx, next) => {
    if (ownerId() || !chatsetup.chatSetupOn() || ctx.chat?.type !== 'private' || !ctx.message || !ctx.from) return next();
    return claimOwner(ctx, ctx.message.text || '');
  });

  bot.command('start', async (ctx) => {
    const code = (ctx.match || '').trim();
    // t.me/<bot>?start=w_today (the «Открыть» link from a group): the screen in the private chat.
    const wk = /^w_([\w-]{2,30})$/.exec(code);
    if (wk && ownerId() && String(ctx.from?.id) === String(ownerId()) && ctx.chat.type === 'private' && widgets.widgetKinds().some((k) => k.kind === wk[1])) {
      try { await widgets.sendWidget(ctx.chat.id, wk[1]); } catch (e) { await ctx.reply(`Не открылось: ${esc(e.message.slice(0, 150))}`); }
      return;
    }
    if (!ownerId()) {
      if (code && code === config.pairingCode) {
        kvSet('owner_tg_id', String(ctx.from.id));
        addLog('system', `Бот привязан к ${ctx.from.username || ctx.from.id}`);
        await updateMenuButton();
        const hi = config.owner?.name && config.owner.name !== 'владелец' ? `, ${esc(config.owner.name)}` : '';
        await sendMenu(ctx.chat.id, `👋 <b>Привет${hi}! Я твой помощник.</b> Теперь я слушаюсь только тебя. Меню внизу, задачи пиши прямо сюда текстом или голосом.`);
        // A fresh install: get to know the owner right away.
        if (!listMemory().length) {
          const p = currentProject();
          const runId = startRun({ projectId: p.id, prompt: ONBOARDING_PROMPT, origin: 'bot' });
          await trackRun(runId, chatKey(ctx), null, p);
          return;
        }
        return showScreen(ctx, 'home');
      }
      return ctx.reply('Чтобы привязать бота, отправь /start и код с дашборда.');
    }
    if (String(ctx.from.id) !== String(ownerId())) return;
    await sendMenu(ctx.chat.id);
    return showScreen(ctx, 'home');
  });

  bot.use(async (ctx, next) => {
    // The user pressed "stop" on a live draft: stop that run.
    const stopped = ctx.update.stopped_message_generation;
    if (stopped) {
      const runId = Number(stopped.draft_id);
      if (live.has(runId)) stopRun(runId);
      return;
    }
    if (!ctx.from || String(ctx.from.id) !== String(ownerId())) return;
    // Only the private chat with the owner, or the owner's own group with topics (src/topics.js):
    // in any other group, results would leak to other members.
    if (ctx.chat && ctx.chat.type !== 'private' && !topics.isTopicGroup(ctx.chat.id)) return;
    // Messages sent while the Mac was asleep or restarting arrive late. A few minutes is
    // fine; an hour-old command is likely stale, so it is shown, not executed.
    const sent = ctx.message?.date;
    if (sent && Date.now() / 1000 - sent > 600) {
      const what = ctx.message.text ? `«${esc(cut(ctx.message.text, 200))}»` : 'голосовое';
      return ctx.reply(`⏸ Пропустил старое сообщение ${what}: я был недоступен. Если ещё актуально, отправь заново.`, HTML);
    }
    return next();
  });

  // While the setup in the chat runs, the owner's messages and its buttons go to it.
  bot.use(async (ctx, next) => {
    if (!chatsetup.chatSetupOn() || chatsetup.setupStep() === 'done') return next();
    const port = tgPort(ctx.chat.id);
    const data = ctx.callbackQuery?.data;
    try {
      if (data?.startsWith('cs:')) { await ctx.answerCallbackQuery().catch(cosmetic('Бот: ответ на кнопку')); await chatsetup.onButton(port, data); return; }
      if (ctx.callbackQuery) return next();
      const text = ctx.message?.text;
      if (!text) { if (ctx.message) await ctx.reply('Пока идёт настройка, ответь, пожалуйста, текстом.'); return; }
      const r = await chatsetup.onText(port, text, ctx.message.message_id);
      if (r?.done) {
        await sendMenu(ctx.chat.id, '⌨️ Меню внизу, задачи пиши прямо сюда.');
        const p = currentProject();
        const runId = startRun({ projectId: p.id, prompt: ONBOARDING_PROMPT, origin: 'bot' });
        await trackRun(runId, chatKey(ctx), null, p);
      }
    } catch (e) { await ctx.reply(`⚠️ ${esc(e.message)}`, HTML).catch(logged('Бот: ответ с ошибкой')); }
  });

  bot.command('menu', async (ctx) => { await sendMenu(ctx.chat.id); return showScreen(ctx, 'home'); });
  bot.command('app', (ctx) => (config.publicUrl?.startsWith('https://')
    ? ctx.reply('📱 Пульт:', { reply_markup: new InlineKeyboard().webApp('Открыть пульт', config.publicUrl) })
    : ctx.reply('Нет https-адреса для Mini App. Включи туннель (TUNNEL=cloudflared) или задай PUBLIC_URL.')));
  // A one-time sign-in link for the dashboard in a plain browser (Mac, Safari).
  bot.command('login', async (ctx) => {
    if (ctx.chat.type !== 'private' || String(ctx.from?.id) !== String(ownerId())) return;
    const link = (await import('./web.js')).makeLoginLink();
    await ctx.reply(link ? `🔑 <a href="${link}">Войти в пульт</a>\nСсылка одноразовая и работает 10 минут.` : 'У пульта нет https-адреса (PUBLIC_URL).', { ...HTML, link_preview_options: { is_disabled: true } });
  });
  // «✅ Пустить» under a sign-in request from a browser (src/web.js requestLogin).
  bot.callbackQuery(/^login:(.+)$/, async (ctx) => {
    if (String(ctx.from?.id) !== String(ownerId())) return ctx.answerCallbackQuery();
    const ok = (await import('./web.js')).approveLogin(ctx.match[1]);
    await ctx.answerCallbackQuery({ text: ok ? 'Пустил' : 'Запрос устарел, нажми «Войти» ещё раз' });
    await ctx.editMessageText(ok ? '✅ Пустил в пульт. Браузер откроется сам.' : '⌛ Запрос устарел.').catch(cosmetic('Бот: вход в пульт'));
  });
  bot.command('status', (ctx) => showScreen(ctx, 'home'));
  bot.command('inbox', (ctx) => showScreen(ctx, 'inbox'));
  bot.command('ignore', (ctx) => showScreen(ctx, 'ign'));
  // Widgets (src/widgets.js and personal modules): /today, /work, /money, /spin, /trade, /ads…
  const openWidget = async (chatId, kind) => {
    try {
      const m = await widgets.sendWidget(chatId, kind);
      if (kind === 'board' || kind === 'work') await bot.api.pinChatMessage(chatId, m.message_id, { disable_notification: true }).catch(cosmetic('Бот: закрепление'));
    } catch (e) { await bot.api.sendMessage(chatId, `Виджет не открылся: ${esc(e.message.slice(0, 150))}`, HTML); }
  };
  for (const { kind } of widgets.widgetKinds()) bot.command(kind, (ctx) => openWidget(ctx.chat.id, kind));
  bot.command('projects', (ctx) => showScreen(ctx, 'sess'));
  bot.command('schedule', (ctx) => showScreen(ctx, 'sched'));
  bot.command('setup', async (ctx) => {
    const p = currentProject();
    const runId = startRun({ projectId: p.id, prompt: `${ONBOARDING_PROMPT}\nВ памяти уже есть заметки (mainframe memory_list): не спрашивай то, что там уже есть, уточни только пробелы.`, origin: 'bot' });
    await trackRun(runId, chatKey(ctx), null, p);
  });
  // Which model works now, and a switch between providers. Keys are never sent here: only in the
  // dashboard (System → Model) or .env, a key in a chat would stay in its history.
  const modelScreen = () => {
    const m = modelState();
    const lines = [`🧠 <b>Модель:</b> ${esc(m.name)}`, `Основная: <code>${esc(m.main || '·')}</code>${m.fast && m.fast !== m.main ? `\nБыстрая: <code>${esc(m.fast)}</code>` : ''}`];
    if (!m.ready) lines.push('', '⚠️ Не хватает ключа или модели: задай их в пульте, «Система → Модель».');
    if (!m.connectors) lines.push('', 'Коннекторы claude.ai (Gmail, Календарь, Drive, Metricool) с этим провайдером не работают.');
    lines.push('', '<i>Ключ вводится только в пульте, не присылай его сюда.</i>');
    const kb = new InlineKeyboard();
    m.providers.filter((x) => x.id !== 'custom').forEach((x, i) => { kb.text(`${x.id === m.provider ? '✓ ' : ''}${x.name.replace(/\s*\(.*\)/, '')}`, `mdl:${x.id}`); if (i % 2 === 1) kb.row(); });
    return { text: lines.join('\n'), kb };
  };
  bot.command('model', async (ctx) => { const m = modelScreen(); return ctx.reply(m.text, { ...HTML, reply_markup: m.kb }); });
  bot.command('memory', async (ctx) => { const m = memoryScreen(); return ctx.reply(m.text, { ...HTML, ...(m.kb.inline_keyboard.length ? { reply_markup: m.kb } : {}) }); });
  bot.command('stop', async (ctx) => { stopAll(); return ctx.reply('⏹ <b>Всё остановил.</b> Автоматика на паузе.', { ...HTML, reply_markup: new InlineKeyboard().text('▶️ Включить', 'sys:resume').success() }); });
  bot.command('resume', async (ctx) => { resumeAll(); return ctx.reply('▶️ Автоматика включена.'); });

  bot.command('new', async (ctx) => {
    const [name, rawCwd] = (ctx.match || '').split('|').map((s) => s.trim());
    // /new alone: a fresh session in the current chat, with a short handoff from the old one.
    if (!name) {
      const p = currentProject();
      const ok = requestNewSession(p.id);
      return ctx.reply(ok ? `🆕 Следующее сообщение начнёт новую сессию в «${esc(p.name)}» с короткой передачей дел из прошлой.\nНовый проект: <code>/new Название | /путь/к/папке</code>` : `Сессия в «${esc(p.name)}» и так новая.`, HTML);
    }
    const cwd = rawCwd?.replace(/^~(?=\/)/, process.env.HOME);
    if (cwd && !cwd.startsWith('/')) return ctx.reply('Папка должна быть полным путём: /Users/… или ~/…');
    const res = run('INSERT INTO projects (name, cwd, created_at) VALUES (?, ?, ?)', name, cwd || `${config.workspaceDir}/${name}`, now());
    kvSet('bot_project', Number(res.lastInsertRowid));
    return sendMenu(ctx.chat.id, `🆕 Проект <b>${esc(name)}</b> создан, команды идут туда.`);
  });

  // What a reply (swipe) to one of the bot's messages means: a reply to an inbox card goes
  // to that person, a reply to a session result continues that session.
  // In the topics group a message works in its topic's project and is answered in that topic.
  // «Что сейчас» (/now) and «Ждёт тебя» (/wait): src/focus.js.
  registerFocus(bot, { chatKey });
  registerMessages(bot);

  registerButtons(bot, { sendMenu, trackRun, memoryScreen, pendingCard, undoMessage, undoLabels, openWidget, chatKey, modelScreen });

  bot.catch((e) => {
    botState.error = e.message;
    addLog('error', `Бот: ${e.message}`);
  });

  onInboxUpdate(async (item, reason) => {
    if (!ownerId() || !item) return;
    if (reason === 'noted') {
      const d = item.decision ? JSON.parse(item.decision) : {};
      if (d.finance) return;
      const msg = await sendOwner(`<i>· ${item.source === 'mail' ? '✉️' : '💬'} ${esc(item.name)}: ${esc(cut(item.text, 140))}${d.summary ? ' · без действий' : ''}</i>`, { disable_notification: true, topic: 'inbox' });
      return remember(msg, { inboxId: item.id });
    }
    const { text, kb } = inboxCard(item, reason);
    // Urgent rings; "can wait" and batches arrive silently.
    const quiet = item.urgency === 'подождёт' || (reason === 'batch' && item.urgency !== 'срочно');
    const msg = await sendOwner(text, { ...(kb.inline_keyboard.length ? { reply_markup: kb } : {}), ...(quiet ? { disable_notification: true } : {}), topic: 'inbox' });
    remember(msg, { inboxId: item.id });
  });

  // Memory: new notes to approve, and a warning when the rules stop fitting in full.
  bus.on('change', (e) => {
    if (e.type === 'memory' && e.pending) announcePending();
    if (e.type === 'memory_overflow') sendOwner(`🧠 <b>Память переполнена.</b> Правила и люди больше ${Number(e.max).toLocaleString("ru")} символов, эти заметки идут в сессии только заголовком: ${esc(e.titles.join(', '))}.\nНапиши «сожми память», и я объединю похожие заметки.`).catch(logged('Бот: уведомление о памяти'));
  });
  announcePending();

  startDelivery();

  bot.api.setMyCommands([
    { command: 'menu', description: 'Пульт и меню' },
    { command: 'now', description: 'Что сейчас: одно дело и первый шаг' },
    { command: 'wait', description: 'Ждёт тебя: что ждёт твоего решения' },
    { command: 'inbox', description: 'Входящие' },
    { command: 'ignore', description: 'Игнорируемые чаты: выбрать, чьи сообщения не нужны' },
    { command: 'projects', description: 'Сессии: куда идут команды' },
    { command: 'schedule', description: 'Задачи по расписанию' },
    { command: 'memory', description: 'Память: что я знаю, одобрить новое' },
    { command: 'model', description: 'Модель: какая работает, сменить провайдера' },
    { command: 'setup', description: 'Знакомство: рассказать о себе' },
    { command: 'app', description: 'Открыть пульт' },
    { command: 'new', description: 'Новая сессия (с передачей дел); /new Название | путь: новый проект' },
    { command: 'resume', description: 'Включить автоматику' },
    // Widgets: built-in ones and those optional modules bring, for example /trade.
    ...widgets.widgetKinds().filter((k) => !k.hidden).map((k) => ({ command: k.kind, description: String(k.description || k.kind).slice(0, 60) })),
  ]).catch(logged('Бот: список команд'));
  // Name and descriptions only when they changed: Telegram limits setMyName to a few calls a day.
  const nm = config.assistantName;
  const about = {
    name: nm,
    short: `${nm}: личный помощник. Пиши или говори задачу, я сделаю и расскажу.`,
    long: `Привет! Я ${nm}, твой личный помощник. Пиши или говори голосом, что нужно: разберу сообщения и почту, напомню о встречах, сделаю задачу и покажу, как идут дела. Отвечаю только своему владельцу.`,
  };
  if (kvGet('bot_about', '') !== JSON.stringify(about)) {
    Promise.all([
      bot.api.setMyName(about.name),
      bot.api.setMyShortDescription(about.short),
      bot.api.setMyDescription(about.long),
    ]).then(() => kvSet('bot_about', JSON.stringify(about))).catch((e) => addLog('error', `Имя бота: ${e.message.slice(0, 120)}`));
  }

  widgets.setWidgetApi(bot.api);
  widgets.startDayCard(ownerId);
  // Once a day: has Telegram opened HTML widgets for this bot? Then switch to them and say so once.
  widgets.startWidgetProbe(ownerId, (t) => sendOwner(t));
  bot.start({
    drop_pending_updates: false,
    allowed_updates: [...API_CONSTANTS.DEFAULT_UPDATE_TYPES, 'message_reaction', 'widget_query', 'shared_widget_query'],
    onStart: (me) => {
      botState.status = 'running';
      botState.username = me.username;
      addLog('system', `Бот @${me.username} запущен`);
      ensureStickerSet(bot.api, ownerId(), me.username);
      widgets.setWidgetBot(me.username);
      updateMenuButton();
      // Once: replace the old always-open keyboard with the compact one.
      // Once more: the menu got quick request buttons.
      if (ownerId() && kvGet('menu_version', 0) < 3) {
        kvSet('menu_version', 4);
        bot.api.sendMessage(ownerId(), '⌨️ В меню появились быстрые кнопки: нажал, и запрос ушёл. Меню открывается кнопкой ▦ в поле ввода. Поменять: напиши «поменяй кнопки…».', { reply_markup: mainKeyboard(currentProject()), disable_notification: true }).catch(logged('Бот: быстрые кнопки'));
      } else if (ownerId() && kvGet('menu_version', 0) < 4) {
        // Once more: «Что сейчас» and «Ждёт тебя» (src/focus.js).
        kvSet('menu_version', 4);
        bot.api.sendMessage(ownerId(), '⌨️ В меню две новые кнопки:\n⚡ <b>Что сейчас</b>: одно дело и первый шаг на 2 минуты (/now)\n🟡 <b>Ждёт тебя</b>: что ждёт твоего решения (/wait)', { parse_mode: 'HTML', reply_markup: mainKeyboard(currentProject()), disable_notification: true }).catch(logged('Бот: быстрые кнопки'));
      }
    },
  }).catch((e) => {
    botState.status = 'error';
    botState.error = e.message;
    addLog('error', `Бот не запустился: ${e.message}`);
  });
}

export function stopBot() {
  cancelPendingCard();
  return bot?.stop();
}
