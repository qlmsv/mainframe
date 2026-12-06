// The Telegram bot: entry to the school, payment, the AI curator, and the owner's tools for
// publishing lessons and news straight from Telegram.
import { Bot, GrammyError, InlineKeyboard } from 'grammy';
import { telegramToHtml, htmlToText, summarize } from './format.js';
import { afterCommand, readPost, splitTitle } from './telegram-post.js';
import { lookupSubscriber } from './tribute.js';

const DAY = 24 * 60 * 60 * 1000;
const dateRu = (ms) => new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{ config: import('./config.js').Config, store: import('./store.js').Store,
 *   curator: ReturnType<typeof import('./curator.js').createCurator>, log?: (...a: any[]) => void }} deps
 */
export function createBot({ config, store, curator, log = console.log, botInfo }) {
  // botInfo skips the getMe call; tests pass it.
  const bot = new Bot(config.botToken, botInfo ? { botInfo } : {});
  const { school } = config;
  const isOwner = (id) => config.ownerIds.includes(id);
  // Deep links go in the query: Telegram puts its own launch data in the URL hash.
  const appUrl = (open = '') => (config.publicUrl ? `${config.publicUrl}/${open ? `?open=${encodeURIComponent(open)}` : ''}` : '');
  /** Owner's half-finished action: waiting for a lesson or news post, or a section for a lesson. */
  const pending = new Map();

  // ── Keyboards ─────────────────────────────────────────
  function mainKeyboard(tgId) {
    const kb = new InlineKeyboard();
    if (config.publicUrl) kb.webApp('📚 Открыть школу', appUrl()).row();
    if (!store.hasAccess(tgId)) {
      if (school.payUrl) kb.url(`💳 Подписка: ${school.price}`, school.payUrl).row();
      kb.text('🔄 Я оплатил, проверить', 'check-payment');
    }
    return kb;
  }

  function lessonButtons(lessons) {
    if (!config.publicUrl || !lessons.length) return undefined;
    const kb = new InlineKeyboard();
    for (const l of lessons) kb.webApp(`📖 ${l.title}`.slice(0, 64), appUrl(`lesson-${l.id}`)).row();
    return kb;
  }

  function paywallText() {
    return `Это доступно участникам школы.\n\nПодписка: ${school.price}. После оплаты в Tribute доступ откроется сам за пару секунд.`;
  }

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
    const access = store.hasAccess(ctx.from.id);
    const text = access
      ? `Привет${name}! Ты в «${school.name}».\n\n📚 Уроки и новости в приложении школы, кнопка ниже.\n🤖 А мне можно писать любые вопросы: я куратор и отвечу по материалам школы.\n\n${statusText(ctx.from.id)}`
      : `Привет${name}! Это «${school.name}»: как применять ИИ, зарабатывать на нём, разрабатывать продукты, мыслить и пользоваться хаками, которые экономят часы.\n\nЧто внутри:\n— уроки по разделам с удобной навигацией\n— новости и свежие находки\n— ИИ-куратор прямо в этом чате, отвечает по материалам школы\n\nПодписка: ${school.price}. Загляни в приложение: часть уроков открыта бесплатно.`;
    await ctx.reply(text, { reply_markup: mainKeyboard(ctx.from.id) });
  });

  bot.command(['status', 'me'], (ctx) => ctx.reply(statusText(ctx.from.id), { reply_markup: mainKeyboard(ctx.from.id) }));

  bot.command('help', (ctx) => ctx.reply(
    'Как пользоваться:\n— «Открыть школу» в меню: разделы, уроки, новости, прогресс.\n— Пиши мне вопрос обычным сообщением, я отвечу по материалам школы.\n— /new начинает разговор с куратором заново.\n— /status показывает подписку.'
    + (isOwner(ctx.from.id) ? '\n\nДля тебя:\n/lesson добавить урок (следующим сообщением или пересылкой поста)\n/news текст: новость (или /news и пост следующим сообщением)\n/lessons список уроков\n/stats цифры\n/grant id|@ник дни, /revoke id|@ник\n/reload перечитать уроки из файлов\n/cancel отменить' : ''),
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

  // ── Owner ─────────────────────────────────────────────
  const owner = bot.filter((ctx) => Boolean(ctx.from && isOwner(ctx.from.id)));

  owner.command('cancel', async (ctx) => {
    pending.delete(ctx.from.id);
    await ctx.reply('Отменил.');
  });

  owner.command('stats', async (ctx) => {
    const s = store.stats();
    await ctx.reply(`Пользователей: ${s.users}\nС доступом: ${s.active} (из них не продлят: ${s.cancelling})\nНовых подписок за неделю: ${s.newWeek}\nУроков: ${s.lessons}\nВопросов куратору за сутки: ${s.questionsToday}`);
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
    await ctx.reply(`Разделов: ${r.sections}, уроков в файлах: ${r.lessons}, обновлено: ${r.changed}, удалено: ${r.removed}.`);
  });

  owner.command('lessons', async (ctx) => {
    const sections = store.catalog(ctx.from.id);
    const lines = [];
    for (const s of sections) {
      lines.push(`\n${s.emoji} ${s.title}`);
      for (const l of s.lessons) lines.push(`  ${l.id}. ${l.title}${l.free ? ' (бесплатно)' : ''}`);
    }
    await ctx.reply(`${lines.join('\n').trim() || 'Уроков пока нет.'}\n\nУдалить урок, добавленный через бота: /dellesson номер. Сделать бесплатным или платным: /free номер.`);
  });

  owner.command('dellesson', async (ctx) => {
    const l = store.lesson(Number(ctx.match.trim()));
    if (!l) return ctx.reply('Нет такого урока. Номера в /lessons.');
    if (l.source === 'file') return ctx.reply(`Этот урок из файла ${l.slug}.md в папке content: удали файл и сделай /reload.`);
    store.deleteLesson(Number(l.id));
    await ctx.reply(`Удалил «${l.title}».`);
  });

  owner.command('free', async (ctx) => {
    const l = store.lesson(Number(ctx.match.trim()));
    if (!l) return ctx.reply('Нет такого урока. Номера в /lessons.');
    store.upsertLesson({ ...rowToLesson(l), free: !l.free });
    await ctx.reply(`«${l.title}» теперь ${l.free ? 'только для подписчиков' : 'открыт всем'}.`);
  });

  owner.command('lesson', async (ctx) => {
    if (!store.sections().length) return ctx.reply('Сначала нужны разделы: они задаются папками в content.');
    pending.set(ctx.from.id, { mode: 'lesson' });
    await ctx.reply('Пришли или перешли пост урока. Первая строка станет названием, остальное текстом. Можно с видео, фото или файлом. /cancel отменит.');
  });

  owner.command('news', async (ctx) => {
    const { text, entities } = afterCommand(ctx.msg.text, ctx.msg.entities);
    if (!text.trim()) {
      pending.set(ctx.from.id, { mode: 'news' });
      return ctx.reply('Пришли или перешли пост новости. /cancel отменит.');
    }
    await saveNews(ctx, text, entities);
  });

  async function saveNews(ctx, text, entities) {
    const html = telegramToHtml(text, entities);
    const id = store.addNews({ html, text: htmlToText(html) });
    pending.set(ctx.from.id, { mode: 'news-sent', newsId: id, text, entities });
    const kb = new InlineKeyboard().text(`📣 Разослать (${store.activeSubscriberIds().length})`, 'news-broadcast').text('Только в ленту', 'news-quiet').row().text('🗑 Удалить', `news-del:${id}`);
    await ctx.reply('Новость в ленте школы. Разослать подписчикам в бота?', { reply_markup: kb });
  }

  owner.callbackQuery('news-quiet', async (ctx) => {
    pending.delete(ctx.from.id);
    await ctx.answerCallbackQuery({ text: 'Оставил только в ленте' });
    await ctx.editMessageReplyMarkup();
  });

  owner.callbackQuery(/^news-del:(\d+)$/, async (ctx) => {
    store.deleteNews(Number(ctx.match[1]));
    pending.delete(ctx.from.id);
    await ctx.answerCallbackQuery({ text: 'Удалил' });
    await ctx.editMessageText('Новость удалена.');
  });

  owner.callbackQuery('news-broadcast', async (ctx) => {
    const p = pending.get(ctx.from.id);
    if (p?.mode !== 'news-sent') return ctx.answerCallbackQuery({ text: 'Эта новость уже обработана' });
    pending.delete(ctx.from.id);
    await ctx.answerCallbackQuery({ text: 'Рассылаю' });
    await ctx.editMessageReplyMarkup();
    const kb = config.publicUrl ? new InlineKeyboard().webApp('📚 Открыть школу', appUrl()) : undefined;
    const ids = store.activeSubscriberIds();
    let sent = 0;
    for (const id of ids) {
      if (await safeSend(id, p.text, { entities: p.entities, reply_markup: kb })) sent++;
      await sleep(50); // well under Telegram's 30 messages a second
    }
    await ctx.reply(`Разослал: ${sent} из ${ids.length}.`);
  });

  owner.callbackQuery(/^lesson-section:(.+)$/, async (ctx) => {
    const p = pending.get(ctx.from.id);
    if (p?.mode !== 'lesson-section') return ctx.answerCallbackQuery({ text: 'Начни заново: /lesson' });
    const section = ctx.match[1];
    if (!store.sections().some((s) => s.slug === section)) return ctx.answerCallbackQuery({ text: 'Нет такого раздела' });
    pending.delete(ctx.from.id);
    const { title, body, entities } = splitTitle(p.post.text, p.post.entities);
    const html = telegramToHtml(body, entities);
    const text = htmlToText(html);
    const id = store.upsertLesson({
      slug: `bot/${Date.now()}`, section, title: title || 'Урок без названия', summary: summarize(text), html, text,
      mediaType: p.post.media?.type ?? null, mediaFileId: p.post.media?.fileId ?? null,
      position: store.nextLessonPosition(section), source: 'bot',
    });
    await ctx.answerCallbackQuery({ text: 'Урок добавлен' });
    const kb = new InlineKeyboard();
    if (config.publicUrl) kb.webApp('Открыть', appUrl(`lesson-${id}`));
    kb.text('Сделать бесплатным', `lesson-free:${id}`);
    await ctx.editMessageText(`Урок №${id} «${title}» добавлен.`, { reply_markup: kb });
  });

  owner.callbackQuery(/^lesson-free:(\d+)$/, async (ctx) => {
    const l = store.lesson(Number(ctx.match[1]));
    if (!l) return ctx.answerCallbackQuery({ text: 'Урок не найден' });
    store.upsertLesson({ ...rowToLesson(l), free: true });
    await ctx.answerCallbackQuery({ text: 'Теперь открыт всем' });
    await ctx.editMessageReplyMarkup();
  });

  // The owner's next post after /lesson or /news.
  owner.on('message', async (ctx, next) => {
    const p = pending.get(ctx.from.id);
    if (!p || ctx.msg.text?.startsWith('/')) return next();
    const post = readPost(ctx.msg);
    if (p.mode === 'news') {
      if (!post.text.trim()) return ctx.reply('В новости нужен текст.');
      return saveNews(ctx, post.text, post.entities);
    }
    if (p.mode === 'lesson') {
      if (!post.text.trim()) return ctx.reply('Нужен текст: первая строка станет названием урока.');
      pending.set(ctx.from.id, { mode: 'lesson-section', post });
      const kb = new InlineKeyboard();
      for (const s of store.sections()) kb.text(`${s.emoji} ${s.title}`.trim(), `lesson-section:${s.slug}`).row();
      return ctx.reply('В какой раздел?', { reply_markup: kb });
    }
    return next();
  });

  // ── Curator ───────────────────────────────────────────
  bot.on('message:text', async (ctx) => {
    const tgId = ctx.from.id;
    const question = ctx.msg.text.trim();
    if (question.startsWith('/')) return ctx.reply('Не знаю такой команды. /help подскажет.');
    if (!store.hasAccess(tgId) && !isOwner(tgId)) return ctx.reply(paywallText(), { reply_markup: mainKeyboard(tgId) });
    if (!curator.enabled) return ctx.reply('Куратор скоро заработает. Пока загляни в уроки.', { reply_markup: mainKeyboard(tgId) });
    if (curator.remainingToday(tgId) <= 0) return ctx.reply('На сегодня вопросы закончились, лимит обновится через сутки. А пока загляни в уроки.');
    if (question.length > 4000) return ctx.reply('Слишком длинно. Сократи вопрос до пары абзацев.');

    await ctx.replyWithChatAction('typing').catch(() => {});
    const typing = setInterval(() => ctx.replyWithChatAction('typing').catch(() => {}), 4500);
    try {
      const answer = await curator.ask(tgId, question);
      await ctx.reply(answer.text, { reply_markup: lessonButtons(answer.lessons) });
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

  /** Sends a lesson's video or file to the person's chat with the bot. */
  async function sendLessonMedia(chatId, lesson) {
    const method = SENDERS[lesson.media_type];
    if (!method || !lesson.media_file_id) return false;
    const extra = lesson.media_type === 'video_note' ? {} : { caption: String(lesson.title).slice(0, 1000) };
    await bot.api[method](chatId, lesson.media_file_id, extra);
    return true;
  }

  /** Messages after a Tribute webhook. */
  async function onPayment(result) {
    if (!result.tgId) return;
    const tgId = result.tgId;
    if (result.action === 'new') {
      await safeSend(tgId, `Оплата прошла, добро пожаловать в «${school.name}»! 🎉\n\nОткрывай школу кнопкой ниже, а вопросы пиши прямо сюда: я куратор и помогу разобраться.`, { reply_markup: mainKeyboard(tgId) });
      const u = store.subscription(tgId);
      for (const id of config.ownerIds) await safeSend(id, `💰 Новая подписка: ${tgId}${u?.price ? `, ${u.price / 100} ${u.currency || ''}` : ''}. Всего с доступом: ${store.activeSubscriberIds().length}.`);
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
      await safeSend(tgId, `Доступ к «${school.name}» закончится ${dateRu(Number(sub.expires_at))}. Чтобы не потерять уроки и куратора, продли подписку.`, {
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

  return { bot, setup, sendLessonMedia, onPayment, remindEnding, safeSend };
}

function rowToLesson(l) {
  return {
    slug: String(l.slug), section: String(l.section), title: String(l.title), summary: String(l.summary),
    html: String(l.html), text: String(l.text), mediaType: l.media_type, mediaFileId: l.media_file_id,
    free: Boolean(l.free), position: Number(l.position), source: String(l.source), digest: l.digest,
  };
}
