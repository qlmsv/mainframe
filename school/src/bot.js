// The Telegram bot: entry to the school, payment, the AI curator, and the owner's publishing:
// forward or send any post to the bot, pick a section, and it is in the school.
import { Bot, GrammyError, InlineKeyboard } from 'grammy';
import { htmlToText, summarize, telegramToHtml } from './format.js';
import { afterCommand, readPost, splitTitle } from './telegram-post.js';
import { lookupSubscriber } from './tribute.js';

const DAY = 24 * 60 * 60 * 1000;
const dateRu = (ms) => new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{ config: import('./config.js').Config, store: import('./store.js').Store,
 *   curator: ReturnType<typeof import('./curator.js').createCurator>, log?: (...a: any[]) => void,
 *   botInfo?: any }} deps botInfo skips the getMe call; tests pass it
 */
export function createBot({ config, store, curator, log = console.log, botInfo }) {
  const bot = new Bot(config.botToken, botInfo ? { botInfo } : {});
  const { school } = config;
  const isOwner = (id) => config.ownerIds.includes(id);
  // Deep links go in the query: Telegram puts its own launch data in the URL hash.
  const appUrl = (open = '') => (config.publicUrl ? `${config.publicUrl}/${open ? `?open=${encodeURIComponent(open)}` : ''}` : '');
  /**
   * The owner's posts waiting for a rubric, then for "broadcast". Keyed by a short id that rides
   * in the buttons, so several posts can be in flight at once.
   * @type {Map<string, { post: ReturnType<typeof readPost>, chatId: number, messageId: number, postId?: number }>}
   */
  const drafts = new Map();
  let draftSeq = 0;
  let awaitingPost = false;

  // ── Keyboards and texts ───────────────────────────────
  function mainKeyboard(tgId) {
    const kb = new InlineKeyboard();
    if (config.publicUrl) kb.webApp('📚 Открыть школу', appUrl()).row();
    if (!store.hasAccess(tgId)) {
      if (school.payUrl) kb.url(`💳 Подписка: ${school.price}`, school.payUrl).row();
      kb.text('🔄 Я оплатил, проверить', 'check-payment');
    }
    return kb;
  }

  function postButtons(posts) {
    if (!config.publicUrl || !posts.length) return undefined;
    const kb = new InlineKeyboard();
    for (const p of posts) kb.webApp(`📖 ${p.title}`.slice(0, 64), appUrl(`post-${p.id}`)).row();
    return kb;
  }

  function publishedKeyboard(key, postId) {
    const p = store.post(postId);
    const kb = new InlineKeyboard();
    if (config.publicUrl) kb.webApp('Открыть', appUrl(`post-${postId}`));
    kb.text(`📣 Разослать (${store.activeSubscriberIds().filter((id) => !isOwner(id)).length})`, `pub-send:${key}`).row();
    kb.text(p?.pinned ? '📌 Убрать из «С чего начать»' : '📌 В «С чего начать»', `pub-pin:${postId}`).row();
    kb.text(p?.free ? '🔒 Только подписчикам' : '🔓 Открыть всем', `pub-free:${postId}`).text('🗑 Удалить', `pub-del:${postId}`);
    return kb;
  }

  /** Redraws the buttons under a publish confirmation after a toggle. */
  async function refreshPublished(ctx, postId) {
    const key = [...drafts].find(([, d]) => d.postId === postId)?.[0];
    if (key) await ctx.editMessageReplyMarkup({ reply_markup: publishedKeyboard(key, postId) }).catch(() => {});
  }

  const paywallText = () => `Это доступно участникам школы.\n\nПодписка: ${school.price}. После оплаты в Tribute доступ откроется сам за пару секунд.`;

  function statusText(tgId) {
    const sub = store.subscription(tgId);
    if (!sub || Number(sub.expires_at) <= Date.now()) return 'Подписки сейчас нет.';
    const until = dateRu(Number(sub.expires_at));
    if (sub.status === 'cancelled') return `Доступ открыт до ${until}. Продление выключено.`;
    return `Подписка активна, оплачено до ${until}.`;
  }

  // ── Everyone ──────────────────────────────────────────
  bot.use(async (ctx, next) => {
    if (ctx.from && !ctx.from.is_bot) store.touchUser(ctx.from);
    await next();
  });

  // Groups and channels are not the school's place: the bot only talks in private chats.
  bot.chatType(['group', 'supergroup', 'channel']).use(() => {});

  bot.command('start', async (ctx) => {
    const name = ctx.from.first_name ? `, ${ctx.from.first_name}` : '';
    const text = store.hasAccess(ctx.from.id) || isOwner(ctx.from.id)
      ? `Привет${name}! Ты в «${school.name}».\n\n📚 Всё новое в приложении школы, кнопка ниже.\n🤖 А мне можно писать любые вопросы: я куратор и отвечу по материалам школы.\n\n${statusText(ctx.from.id)}`
      : `Привет${name}! Это «${school.name}»: место, где я выкладываю полезное про ИИ. Знания, как на нём зарабатывать, как разрабатывать, как мыслить, хаки и новости.\n\nВнутри:\n— разделы: ИИ, заработок, разработка, мышление, хаки\n— с чего начать, закладки, поиск и новости\n— ИИ-куратор прямо в этом чате, отвечает по материалам школы\n\nПодписка: ${school.price}. Загляни в приложение: часть материалов открыта бесплатно.`;
    await ctx.reply(text, { reply_markup: mainKeyboard(ctx.from.id) });
  });

  bot.command(['status', 'me'], (ctx) => ctx.reply(statusText(ctx.from.id), { reply_markup: mainKeyboard(ctx.from.id) }));

  bot.command('help', (ctx) => ctx.reply(
    'Как пользоваться:\n— «Открыть школу» в меню: разделы, с чего начать, закладки, поиск, новости.\n— Пиши мне вопрос обычным сообщением, я отвечу по материалам школы.\n— /new начинает разговор с куратором заново.\n— /status показывает подписку.'
    + (isOwner(ctx.from.id)
      ? '\n\nДля тебя:\n— Перешли мне любой пост или пришли видео, фото, файл: я спрошу раздел и опубликую. Первая строка станет заголовком.\n— /post и следом текст: опубликовать набранный текст.\n— /posts последние публикации, /pin номер (в «С чего начать»), /free номер, /delete номер.\n— /stats цифры, /grant id|@ник дни, /revoke id|@ник, /reload перечитать файлы.'
      : ''),
  ));

  bot.command('new', async (ctx) => {
    curator.reset(ctx.from.id);
    await ctx.reply('Начали с чистого листа. О чём поговорим?');
  });

  bot.callbackQuery('check-payment', async (ctx) => {
    const tgId = ctx.from.id;
    if (!store.hasAccess(tgId) && config.tribute.apiKey) {
      try {
        const found = await lookupSubscriber(config.tribute, tgId);
        if (found && found.expiresAt > Date.now()) {
          store.saveSubscription({ tgId, status: found.status === 'active' ? 'active' : 'cancelled', expiresAt: found.expiresAt, subscriptionId: found.subscriptionId, source: 'tribute' });
        }
      } catch (error) {
        log('tribute lookup failed:', error.message);
      }
    }
    if (store.hasAccess(tgId)) {
      await ctx.answerCallbackQuery({ text: 'Доступ открыт!' });
      await ctx.reply(`Готово, доступ открыт. ${statusText(tgId)}`, { reply_markup: mainKeyboard(tgId) });
    } else {
      await ctx.answerCallbackQuery({ text: 'Оплата пока не пришла. Если только что оплатил, подожди минуту.', show_alert: true });
    }
  });

  // ── Owner: publishing ─────────────────────────────────
  const owner = bot.filter((ctx) => Boolean(ctx.from && isOwner(ctx.from.id)));

  /** Holds the post and asks for its rubric. */
  async function askRubric(ctx, post) {
    const rubrics = store.rubrics();
    if (!rubrics.length) return ctx.reply('Разделов пока нет: они задаются папками в content.');
    const key = String(++draftSeq);
    drafts.set(key, { post, chatId: ctx.chat.id, messageId: ctx.msg.message_id });
    const kb = new InlineKeyboard();
    rubrics.forEach((r, i) => {
      kb.text(`${r.emoji} ${r.title}`.trim(), `pub:${key}:${r.slug}`);
      if (i % 2 === 1) kb.row();
    });
    kb.row().text('Не публиковать', `pub-cancel:${key}`);
    await ctx.reply('Опубликовать в школе? Выбери раздел:', { reply_parameters: { message_id: ctx.msg.message_id }, reply_markup: kb });
  }

  owner.command('post', async (ctx) => {
    const { text, entities } = afterCommand(ctx.msg.text, ctx.msg.entities);
    if (text.trim()) return askRubric(ctx, { text, entities, media: null });
    awaitingPost = true;
    await ctx.reply('Пришли текст поста следующим сообщением. Первая строка станет заголовком.');
  });

  // Forwards and anything with a file are posts to publish; plain typed text goes to the curator.
  owner.on('message', async (ctx, next) => {
    const msg = ctx.msg;
    if (msg.text?.startsWith('/')) return next();
    const post = readPost(msg);
    if (!awaitingPost && !msg.forward_origin && !post.media) return next();
    awaitingPost = false;
    if (!post.text.trim() && !post.media) return ctx.reply('Тут нечего публиковать.');
    await askRubric(ctx, post);
  });

  owner.callbackQuery(/^pub:(\d+):(.+)$/, async (ctx) => {
    const [, key, rubric] = ctx.match;
    const draft = drafts.get(key);
    if (!draft || draft.postId) return ctx.answerCallbackQuery({ text: 'Этот пост уже обработан' });
    const r = store.rubrics().find((x) => x.slug === rubric);
    if (!r) return ctx.answerCallbackQuery({ text: 'Нет такого раздела' });
    const { title, body, entities } = splitTitle(draft.post.text, draft.post.entities);
    const html = telegramToHtml(body, entities);
    const text = htmlToText(html);
    const name = title || 'Без заголовка';
    draft.postId = store.upsertPost({
      slug: `tg/${draft.chatId}/${draft.messageId}`, rubric, title: name, summary: summarize(text), html, text,
      mediaType: draft.post.media?.type ?? null, mediaFileId: draft.post.media?.fileId ?? null, source: 'bot',
    });
    await ctx.answerCallbackQuery({ text: 'Опубликовано' });
    await ctx.editMessageText(`✅ Опубликовано в «${r.title}»: ${name}`, { reply_markup: publishedKeyboard(key, draft.postId) });
  });

  owner.callbackQuery(/^pub-cancel:(\d+)$/, async (ctx) => {
    drafts.delete(ctx.match[1]);
    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Не публикую.');
  });

  owner.callbackQuery(/^pub-free:(\d+)$/, async (ctx) => {
    const p = store.post(Number(ctx.match[1]));
    if (!p) return ctx.answerCallbackQuery({ text: 'Пост удалён' });
    store.setFree(Number(p.id), !p.free);
    await ctx.answerCallbackQuery({ text: p.free ? 'Теперь только для подписчиков' : 'Теперь открыт всем' });
    await refreshPublished(ctx, Number(p.id));
  });

  owner.callbackQuery(/^pub-pin:(\d+)$/, async (ctx) => {
    const p = store.post(Number(ctx.match[1]));
    if (!p) return ctx.answerCallbackQuery({ text: 'Пост удалён' });
    store.setPinned(Number(p.id), !p.pinned);
    await ctx.answerCallbackQuery({ text: p.pinned ? 'Убрал из «С чего начать»' : 'Добавил в «С чего начать»' });
    await refreshPublished(ctx, Number(p.id));
  });

  owner.callbackQuery(/^pub-del:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const ok = store.deletePost(id);
    for (const [key, d] of drafts) if (d.postId === id) drafts.delete(key);
    await ctx.answerCallbackQuery({ text: ok ? 'Удалено' : 'Уже удалено' });
    await ctx.editMessageText('🗑 Пост удалён из школы.');
  });

  owner.callbackQuery(/^pub-send:(\d+)$/, async (ctx) => {
    const draft = drafts.get(ctx.match[1]);
    if (!draft?.postId || !store.post(draft.postId)) return ctx.answerCallbackQuery({ text: 'Пост не найден' });
    drafts.delete(ctx.match[1]);
    await ctx.answerCallbackQuery({ text: 'Рассылаю' });
    await ctx.editMessageReplyMarkup();
    // A copy of the owner's own message keeps its formatting and file exactly as posted.
    const kb = config.publicUrl ? new InlineKeyboard().webApp('📚 Открыть в школе', appUrl(`post-${draft.postId}`)) : undefined;
    const ids = store.activeSubscriberIds().filter((id) => !isOwner(id));
    let sent = 0;
    for (const id of ids) {
      try {
        await bot.api.copyMessage(id, draft.chatId, draft.messageId, { reply_markup: kb });
        sent++;
      } catch (error) {
        log(`broadcast to ${id} failed:`, error?.description || error?.message);
      }
      await sleep(50); // well under Telegram's 30 messages a second
    }
    await ctx.reply(`📣 Разослал: ${sent} из ${ids.length}.`);
  });

  // ── Owner: everything else ────────────────────────────
  owner.command('posts', async (ctx) => {
    const rubrics = new Map(store.rubrics().map((r) => [r.slug, r]));
    const lines = store.feed({ limit: 30 }).map((p) => `${p.id}. ${rubrics.get(p.rubric)?.emoji ?? ''} ${p.title}${p.pinned ? ' 📌' : ''}${p.free ? ' (бесплатно)' : ''}`);
    await ctx.reply(`${lines.join('\n') || 'Публикаций пока нет.'}\n\nУдалить: /delete номер. Открыть всем или закрыть: /free номер. В «С чего начать»: /pin номер.`);
  });

  owner.command('delete', async (ctx) => {
    const p = store.post(Number(ctx.match.trim()));
    if (!p) return ctx.reply('Нет такого поста. Номера в /posts.');
    if (p.source === 'file') return ctx.reply(`Этот пост из файла content/…/${String(p.slug).split('/').pop()}.md: удали файл и сделай /reload.`);
    store.deletePost(Number(p.id));
    await ctx.reply(`Удалил «${p.title}».`);
  });

  owner.command('free', async (ctx) => {
    const p = store.post(Number(ctx.match.trim()));
    if (!p) return ctx.reply('Нет такого поста. Номера в /posts.');
    store.setFree(Number(p.id), !p.free);
    await ctx.reply(`«${p.title}» теперь ${p.free ? 'только для подписчиков' : 'открыт всем'}.`);
  });

  owner.command('pin', async (ctx) => {
    const p = store.post(Number(ctx.match.trim()));
    if (!p) return ctx.reply('Нет такого материала. Номера в /posts.');
    store.setPinned(Number(p.id), !p.pinned);
    await ctx.reply(p.pinned ? `«${p.title}» убран из «С чего начать».` : `«${p.title}» теперь в «С чего начать».`);
  });

  owner.command('stats', async (ctx) => {
    const s = store.stats();
    await ctx.reply(`Пользователей: ${s.users}\nС доступом: ${s.active} (из них не продлят: ${s.cancelling})\nНовых подписок за неделю: ${s.newWeek}\nПубликаций: ${s.posts}\nВопросов куратору за сутки: ${s.questionsToday}`);
  });

  const resolveUser = (arg) => {
    if (/^\d+$/.test(arg || '')) return Number(arg);
    const u = arg ? store.userByUsername(arg) : null;
    return u ? Number(u.tg_id) : null;
  };

  owner.command('grant', async (ctx) => {
    const [who, daysArg] = ctx.match.trim().split(/\s+/);
    const tgId = resolveUser(who);
    const days = Number(daysArg || 30);
    if (!tgId || !Number.isFinite(days) || days <= 0) return ctx.reply('Формат: /grant 123456789 30 или /grant @ник 30. Человек с ником должен хоть раз написать боту.');
    const until = store.grantDays(tgId, days);
    await ctx.reply(`Выдал доступ до ${dateRu(until)}.`);
    await safeSend(tgId, `Тебе открыт доступ к «${school.name}» до ${dateRu(until)}. Добро пожаловать!`, { reply_markup: mainKeyboard(tgId) });
  });

  owner.command('revoke', async (ctx) => {
    const tgId = resolveUser(ctx.match.trim());
    if (!tgId) return ctx.reply('Формат: /revoke 123456789 или /revoke @ник');
    store.grantDays(tgId, 0);
    await ctx.reply('Доступ закрыт.');
  });

  owner.command('reload', async (ctx) => {
    const { syncContent } = await import('./content.js');
    const r = syncContent(store, config.contentDir);
    await ctx.reply(`Разделов: ${r.rubrics}, материалов в файлах: ${r.posts}, обновлено: ${r.changed}, удалено: ${r.removed}.`);
  });

  // ── Curator ───────────────────────────────────────────
  bot.on('message:text', async (ctx) => {
    const tgId = ctx.from.id;
    const question = ctx.msg.text.trim();
    if (question.startsWith('/')) return ctx.reply('Не знаю такой команды. /help подскажет.');
    if (!store.hasAccess(tgId) && !isOwner(tgId)) return ctx.reply(paywallText(), { reply_markup: mainKeyboard(tgId) });
    if (!curator.enabled) return ctx.reply('Куратор скоро заработает. Пока загляни в школу.', { reply_markup: mainKeyboard(tgId) });
    if (curator.remainingToday(tgId) <= 0) return ctx.reply('На сегодня вопросы закончились, лимит обновится через сутки. А пока загляни в школу.');
    if (question.length > 4000) return ctx.reply('Слишком длинно. Сократи вопрос до пары абзацев.');

    await ctx.replyWithChatAction('typing').catch(() => {});
    const typing = setInterval(() => ctx.replyWithChatAction('typing').catch(() => {}), 4500);
    try {
      const answer = await curator.ask(tgId, question);
      await ctx.reply(answer.text, { reply_markup: postButtons(answer.posts) });
    } catch (error) {
      log('curator failed:', error?.message || error);
      await ctx.reply('Куратор сейчас не ответил. Попробуй ещё раз через минуту.');
    } finally {
      clearInterval(typing);
    }
  });

  bot.on('message', (ctx) => ctx.reply('Я понимаю текстовые вопросы. Напиши, что хочешь узнать.'));

  bot.catch((err) => log('bot error:', err.error instanceof GrammyError ? err.error.description : err.error));

  // ── Used from outside the bot ─────────────────────────
  /** @returns {Promise<boolean>} */
  async function safeSend(chatId, text, extra = {}) {
    try {
      await bot.api.sendMessage(chatId, text, extra);
      return true;
    } catch (error) {
      log(`send to ${chatId} failed:`, error?.description || error?.message);
      return false;
    }
  }

  const SENDERS = {
    photo: 'sendPhoto', video: 'sendVideo', animation: 'sendAnimation', document: 'sendDocument',
    audio: 'sendAudio', voice: 'sendVoice', video_note: 'sendVideoNote',
  };

  /** Sends a post's video or file to the person's chat with the bot. */
  async function sendPostMedia(chatId, post) {
    const method = SENDERS[post.media_type];
    if (!method || !post.media_file_id) return false;
    const extra = post.media_type === 'video_note' ? {} : { caption: String(post.title).slice(0, 1000) };
    await bot.api[method](chatId, post.media_file_id, extra);
    return true;
  }

  /** Messages after a Tribute webhook. */
  async function onPayment(result) {
    if (!result.tgId) return;
    const tgId = result.tgId;
    if (result.action === 'new') {
      await safeSend(tgId, `Оплата прошла, добро пожаловать в «${school.name}»! 🎉\n\nОткрывай школу кнопкой ниже, а вопросы пиши прямо сюда: я куратор и помогу разобраться.`, { reply_markup: mainKeyboard(tgId) });
      const sub = store.subscription(tgId);
      for (const id of config.ownerIds) await safeSend(id, `💰 Новая подписка: ${tgId}${sub?.price ? `, ${Number(sub.price) / 100} ${sub.currency || ''}` : ''}. Всего с доступом: ${store.activeSubscriberIds().length}.`);
    } else if (result.action === 'renewed') {
      await safeSend(tgId, `Подписка продлена. ${statusText(tgId)} Спасибо, что ты с нами!`);
    } else if (result.action === 'cancelled') {
      await safeSend(tgId, `Продление подписки выключено. ${statusText(tgId)}`);
      for (const id of config.ownerIds) await safeSend(id, `Отписка: ${tgId}. ${statusText(tgId)}`);
    }
  }

  /** Two days before paid time runs out without renewal, a reminder with the pay button. */
  async function remindEnding() {
    for (const sub of store.endingSoon(2 * DAY)) {
      const tgId = Number(sub.tg_id);
      store.markReminded(tgId);
      await safeSend(tgId, `Доступ к «${school.name}» закончится ${dateRu(Number(sub.expires_at))}. Чтобы не потерять материалы и куратора, продли подписку.`, {
        reply_markup: school.payUrl ? new InlineKeyboard().url(`💳 Продлить: ${school.price}`, school.payUrl) : undefined,
      });
    }
  }

  async function setup() {
    await bot.api.setMyCommands([
      { command: 'start', description: 'Главное меню' },
      { command: 'new', description: 'Новый разговор с куратором' },
      { command: 'status', description: 'Моя подписка' },
      { command: 'help', description: 'Как пользоваться' },
    ]);
    if (config.publicUrl) {
      await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Школа', web_app: { url: appUrl() } } });
    }
  }

  return { bot, setup, sendPostMedia, onPayment, remindEnding, safeSend };
}
