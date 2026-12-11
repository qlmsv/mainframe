// @ts-check
// Every key the core keeps in the kv table, with what it holds. kv is a JSON blob store without a
// schema: this list is the schema's stand-in. test/kv-keys.test.js fails when src/ uses a key that
// is not listed here. Optional modules (personal/, modules/) keep their own keys and are not checked.
export const KV_KEYS = {
  // Оповещения (alerts.js)
  alerts_last_log: 'id последней разобранной строки журнала',
  alerts_sent: 'когда какое оповещение уже уходило (антиспам)',
  alerts_sites: 'состояние проверяемых сайтов',
  alerts_urls: 'адреса сайтов, которые проверяются',
  digest_tasks: 'задачи, попадающие в утреннюю сводку',
  // Claude и сессии (agent.js, limits.js)
  auth_error: 'последняя ошибка входа в Claude',
  claude_breaker: 'предохранитель: Claude не отвечает',
  claude_limit: 'до какого времени исчерпан лимит подписки',
  paused: 'автоматика на паузе',
  birthdays: 'поздравления с днём рождения: вкл/выкл, режим, время, свои исключения (birthdays.js)',
  birthdays_run: 'поздравления: когда был сбор дат и разбор именинников, карточка на одобрении (birthdays.js)',
  adhd_mode: 'режим СДВГ (скилл i-have-adhd) в ответах владельцу, по умолчанию включён (adhd.js)',
  session_ctx: 'размер контекста по сессиям',
  session_rotate: 'когда сессии последний раз менялись',
  session_soft_hinted: 'каким сессиям уже подсказали /new',
  worklog_seen: 'какие прогоны уже попали в реестр работ',
  recall_seen: 'какие заметки и ссылки recall уже ушли в сессию (не слать повторно)',
  // Маркетинг (routes/marketing.js)
  mkt_plan: 'план маркетинга на месяц из пульта: период, валюта, цели, источники, этапы',
  pipeline_on: 'конвейер Идеи → Контент → Реклама → Клиенты включён (по умолчанию да) или на паузе из пульта',
  pipeline_agents: 'конвейер: кто ведёт этап, если не по отделу из marketingStaff ({ idea: «имя проекта» })',
  mkt_ads: 'показы и переходы рекламы по дням (social.js, mkt_ads_day)',
  social_stats: 'снимок подписчиков и просмотров соцсетей для Главной (social.js), держится 6 часов',
  ig_token: 'продлённый токен Instagram Login для цифр Главной (social.js), обновляется раз в неделю',
  // Бот и меню (bot.js, botui.js, quickbuttons.js, topics.js)
  bot_about: 'описание бота, выставленное в Telegram',
  bot_project: 'текущий проект в чате владельца',
  cron_last_report: 'последний отчёт по расписанию',
  memory_card_text: 'текст карточки памяти в чате',
  menu_version: 'версия меню команд, уже отправленная в Telegram',
  owner_tg_id: 'Telegram id владельца после привязки',
  quick_buttons: 'быстрые кнопки меню',
  focus_snooze: '«Позже» в «Что сейчас» и «Ждёт тебя» (focus.js): ключ пункта → до какого времени скрыт',
  topic_group: 'группа с темами для проектов',
  // MAX (max.js)
  max_marker: 'курсор чтения обновлений MAX',
  owner_max_id: 'id владельца в MAX',
  // Мосты к компьютеру (bridges.js, modes.js)
  bridge_computer: 'привязанный компьютер',
  bridge_tokens: 'ключи мостов компьютера',
  // Входящие, почта, группы (dispatcher.js, feed.js, mail.js, mailbox.js, groups.js, google.js, threads.js)
  feed_offset: 'курсор ленты Telegram',
  google_email: 'привязанный аккаунт Google',
  google_scopes: 'выданные Google права',
  groups_last: 'курсоры чтения рабочих групп',
  imap_last_uid: 'последнее прочитанное письмо IMAP',
  inbox_batches: 'пачки входящих, ждущие разбора',
  mail_outbox: 'письма, ждущие одобрения',
  mail_since: 'с какого времени читать почту',
  threads_since: 'с какого времени брать комментарии Threads',
  threads_token: 'обновлённый токен Threads и от какого токена из .env он',
  watch_groups: 'группы, за которыми следит мейнфрейм',
  // Память и поиск (memory.js, recall.js, semantic.js, scheduler.js)
  memory_announced: 'о каких заметках памяти уже сказали',
  memory_auto: 'автоматическое сохранение памяти включено',
  memory_full_size: 'размер памяти при последнем переполнении',
  memory_overflow_day: 'день последнего предупреждения о переполнении',
  memory_sleep_task: 'id ночной задачи уборки памяти',
  recall_inbox_last: 'курсор индексации входящих',
  recall_run_last: 'курсор индексации сессий',
  recall_tg_chats: 'чаты Telegram для поиска по истории',
  recall_tg_last: 'курсоры индексации чатов Telegram',
  recall_tg_pos: 'с какого чата продолжить индексацию',
  semantic_index_at: 'когда векторы последний раз обновлялись',
  // Настройка (setup.js, chatsetup.js)
  chat_setup: 'шаги знакомства в чате',
  chat_setup_done: 'знакомство в чате закончено',
  setup_bot: 'бот, выбранный при установке',
  setup_connect_done: 'подключение при установке закончено',
  setup_done: 'установка закончена',
  // Пульт, пуши, виджеты (web.js, push.js, widgets.js)
  push_feed: 'последние пуш-уведомления',
  push_subs: 'подписки браузеров на пуши',
  team_meta: 'роли и описания агентов для пульта',
  widget_day_sent: 'день последней отправки дневного виджета',
  widget_probe_day: 'день последней проверки виджетов',
  widgets_allowed: 'Telegram разрешил HTML-виджеты',
};

// Keys built at run time: prefix -> what it holds.
export const KV_PREFIXES = {
  memx_last_: 'курсор извлечения памяти по проекту',
  task_run_: 'какая задача расписания запустила прогон',
};
