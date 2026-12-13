// Demo pult: invented data for one made-up owner. Nothing here comes from a real mainframe.
// Alex runs a small coffee roastery with a café («Зерно и пар»): beans online, office coffee, barista classes.
// Every timestamp is counted back from the moment the demo opens, so the pult always looks fresh.

const H = 3600e3, DAY = 864e5;

// A tiny seeded random, so a reset gives the same pult every time.
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 0x3c6ef35f) >>> 0; return s / 2 ** 32; }; }

export const OWNER = 'Алекс';
export const ASSISTANT = 'Мила';
export const WAIT = 'ждёт Алекса';

const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ddmm = (t) => { const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; };

export function seed(now = Date.now()) {
  const r = rng(42);
  const ago = (h) => now - h * H;
  const dago = (d, h = 0) => now - d * DAY - h * H;
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  const at = (dayOff, hh, mm = 0) => day0.getTime() + dayOff * DAY + hh * H + mm * 60e3;
  const period = iso(now).slice(0, 7);
  const monthStart = new Date(day0.getFullYear(), day0.getMonth(), 1).getTime();
  const monthEnd = new Date(day0.getFullYear(), day0.getMonth() + 1, 1).getTime();

  /* ---------------- Team: the assistant, agents and one project ---------------- */
  const P = [
    [1, 'Главная сессия', 'Главный помощник Алекса: задачи из бота, расписание и память', 1],
    [2, 'Руководитель маркетинга', 'Ведёт отдел маркетинга: план месяца, собрания, отчёты'],
    [3, 'CRM-маркетолог', 'Доводит заявку до созвона: напоминания и follow-up'],
    [4, 'Контент-мейкер', 'Посты, рилсы и страницы сайта до заявки'],
    [5, 'Таргетолог', 'Реклама в соцсетях и новые заявки'],
    [6, 'Разведчик', 'Самые популярные посты конкурентов за день'],
    [7, 'Автор текстов', 'Посты в Threads, LinkedIn и Telegram'],
    [8, 'Продажник', 'От заявки до оплаты: созвоны, КП, дожим'],
    [9, 'Секретарь', 'Входящие, календарь, напоминания'],
    [10, 'Бухгалтер', 'Расходы, доходы, сверка счетов'],
    [11, 'Трейдер', 'Крипто-бот на демо-счёте'],
    [12, 'Аналитик', 'Сводки по продажам и соцсетям'],
    [13, 'Сайт кофейни', 'Сайт и интернет-магазин зерна'],
    [14, 'Старый чат-бот', 'Бот для заказов, заменён магазином'],
  ];
  const lastBy = {
    1: ['Собери сводку на утро', 'Доброе утро! Сегодня 3 созвона, 2 поста ждут одобрения, в кассе за вчера 48 300 ₽.'],
    2: ['Собрание отдела маркетинга', 'Итог собрания: усиливаем рилсы про обжарку, бюджет рекламы без изменений.'],
    3: ['Напомни заявкам без ответа', 'Написал 4 заявкам без ответа, двое ответили, один созвон назначен на завтра.'],
    4: ['Сделай рилс про новый сорт', 'Сценарий рилса про Эфиопию Иргачефф готов, ждёт съёмки.'],
    5: ['Проверь рекламу за неделю', 'Кампания «Кофе в офис» даёт заявку за 410 ₽, держим.'],
    6: ['Топ конкурентов за день', 'Нашёл 4 популярных поста конкурентов, лучший про латте-арт.'],
    7: ['Напиши пост про капучино', 'Пост готов и ждёт одобрения в «Маркетинг → Threads».'],
    8: ['Подготовь КП для коворкинга', 'КП для коворкинга «Улей» готово: 3 тарифа, от 18 000 ₽ в месяц.'],
    9: ['Что у меня завтра?', 'Завтра: дегустация в 11:00, созвон с поставщиком в 15:30.'],
    10: ['Сверь расходы за неделю', 'За неделю расходы 96 400 ₽, из них зерно 54 000 ₽. Всё сходится.'],
    11: ['Как дела у бота?', 'Бот на демо-счёте: 2 сделки за неделю, +1,8%.'],
    12: ['Сводка по продажам', 'Выручка за неделю 312 000 ₽, на 8% больше прошлой.'],
    13: ['Обнови цены в магазине', 'Цены обновил, новые сорта на главной.'],
    14: ['Отключи бота', 'Бот отключён, заказы теперь идут через сайт.'],
  };
  const projects = P.map(([id, name, description, def], i) => {
    const [prompt, result] = lastBy[id];
    const fin = id === 14 ? dago(20) : ago(1 + i * 2.3);
    return { id, name, cwd: '/home/alex/business', session_id: `demo-${id}`, description, keywords: '', is_default: def ? 1 : 0, created_at: dago(60 - i),
      running: id === 4, last: id === 4
        ? { id: 900, status: 'running', prompt: 'Нарисуй обложку к посту про зимние напитки', result: null, finished_at: null, started_at: ago(0.05) }
        : { id: 800 + id, status: 'done', prompt, result, finished_at: fin, started_at: fin - 4 * 60e3 } };
  });
  const team = {
    1: { nick: ASSISTANT, role: 'Главный помощник', job: 'задачи из бота, расписание и память' },
    13: { nick: 'Сайт «Зерно и пар»', job: 'Лендинг и интернет-магазин зерна', kind: 'project', archived: false },
    14: { archived: true },
  };
  const T = (name, nick, role, job) => ({ name, nick, role, job });
  const dashboard = {
    team: {
      marketing: [T('Руководитель маркетинга', 'Злата', 'Руководитель маркетинга', 'план, собрания, отчёты'), T('CRM-маркетолог', 'Марк', 'CRM-маркетолог', 'доводит заявку до созвона'),
        T('Контент-мейкер', 'Майя', 'Контент-мейкер', 'посты, рилсы и сайт'), T('Таргетолог', 'Яромир', 'Таргетолог', 'реклама и новые заявки'),
        T('Разведчик', 'Ося', 'Разведчик', 'популярные посты конкурентов'), T('Автор текстов', 'Агата', 'Автор текстов', 'посты в Threads, LinkedIn и Telegram')],
      crm: [T('Продажник', 'Рома', 'Продажник', 'от заявки до оплаты'), T('Секретарь', 'Ульяна', 'Секретарь', 'входящие и календарь')],
      finance: [T('Бухгалтер', 'Фил', 'Бухгалтер', 'расходы и доходы'), T('Трейдер', 'Кира', 'Трейдер', 'крипто-бот на демо-счёте')],
      other: [T('Аналитик', 'Гоша', 'Аналитик', 'сводки по продажам')],
    },
    projects: [{ name: 'Сайт кофейни', title: 'Сайт «Зерно и пар»', about: 'Лендинг и интернет-магазин зерна' }],
    hidden: [], rows: { crm: ['talk', 'offer'] },
    marketingStaff: [{ name: 'Злата', department: 'head' }, { name: 'Марк', department: 'crm' }, { name: 'Яромир', department: 'growth' }, { name: 'Агата', department: 'content' }, { name: 'Майя', department: 'content' }, { name: 'Ося', department: 'product' }],
    marketingSchedule: {},
    marketingPlan: { period, currency: 'RUB', targets: { spend: 40000, qualified: 25, revenue: 600000 }, sources: 'all', qualifiedStages: ['talk', 'offer', 'won'], expensesComplete: true },
    videoProject: 'Контент-мейкер', assistantName: ASSISTANT,
    features: { crm: true, trading: true, whatsapp: true, zalo: false, webchats: true },
  };

  /* ---------------- CRM ---------------- */
  const stageList = [['new', 'Заявка', 'open'], ['booking', 'Связались', 'open'], ['noanswer', 'Не отвечает', 'open'], ['talk', 'Созвон назначен', 'open'], ['offer', 'Созвон прошёл', 'open'], ['won', 'Оплата', 'won'], ['lost', 'Отказ', 'lost']]
    .map(([id, name, kind]) => ({ id, name, kind, system: ['new', 'won', 'lost'].includes(id) }));
  const C = [
    ['Ирина Соколова', 'Кафе «Пенка»', 'talk', 45000, 'Сайт: опт зерна', 'Созвон: дегустация трёх сортов', at(0, 16)],
    ['Аркадий Барсуков', 'Коворкинг «Улей»', 'offer', 72000, 'Реклама Meta: кофе в офис', 'Отправить договор', at(1, 11)],
    ['Марина Лапина', '', 'new', 6500, 'Instagram: комментарий «Хочу»', 'Написать про курс бариста', at(0, 12)],
    ['Ефим Тихонов', 'Студия йоги «Лотос»', 'booking', 18000, 'Threads: ответ под постом', 'Уточнить объём в месяц', at(0, 18)],
    ['Анна Крылова', 'Пекарня «Мука»', 'talk', 38000, 'Знакомые: рекомендация', 'Созвон про поставку зерна', at(1, 15, 30)],
    ['Виктор Ершов', 'IT-офис «Кодбаза»', 'won', 96000, 'Реклама Meta: кофе в офис', 'Первая поставка в понедельник', at(3, 10)],
    ['Светлана Орлова', '', 'noanswer', 6500, 'Telegram, написала сама', 'Напомнить через 2 дня', at(-1, 12)],
    ['Павел Гордеев', 'Барбершоп «Борода»', 'lost', 12000, 'Сайт: опт зерна', 'Причина: дорого', null],
    ['Екатерина Мельник', '', 'new', 3200, 'Реклама Meta: подарочные наборы', 'Отправить каталог наборов', at(0, 13)],
    ['Георгий Сафонов', 'Отель «Причал»', 'offer', 120000, 'LinkedIn: сообщение', 'Ждём решения управляющего', at(2, 12)],
    ['Юлия Зайцева', '', 'won', 6500, 'Instagram: директ', 'Курс бариста, группа в субботу', at(4, 10)],
    ['Роман Белов', 'Автосалон «Мотор»', 'booking', 54000, 'Реклама Meta: кофе в офис', 'Назначить созвон', at(0, 17)],
    ['Алина Фомина', '', 'talk', 6500, 'YouTube Shorts → Telegram', 'Созвон про курс', at(0, 19)],
    ['Святослав Жуков', 'Магазин «Фермер»', 'new', 22000, 'Сайт: опт зерна', 'Позвонить', at(0, 11)],
    ['Татьяна Громова', '', 'lost', 6500, 'Instagram: комментарий «Хочу»', 'Причина: не подошло время', null],
    ['Стас Кузьмин', 'Кондитерская «Безе»', 'won', 41000, 'Знакомые: рекомендация', 'Повторный заказ через месяц', at(25, 10)],
  ];
  const noteTexts = ['Попросила образцы, отправили 3 пачки по 250 г', 'Обсудили объём: около 8 кг в месяц', 'Интересует эспрессо-смесь и обучение персонала', 'Сравнивает с двумя поставщиками', 'Согласовали пробную поставку'];
  const clients = C.map(([name, company, stage, amount, source, next_step, next_at], i) => {
    const id = 101 + i, created = dago(1 + Math.floor(i * 1.7), i);
    const notes = noteTexts.slice(0, (i % 3) + 1).map((text, k) => ({ id: id * 10 + k, client_id: id, text, at: created + (k + 1) * 5 * H }));
    return { id, name, company, contact: '', stage, amount, currency: 'RUB', source, next_step, next_at, created_at: created, updated_at: created + 6 * H, post_id: null, post: null, notes };
  });
  const crm = { stages: Object.fromEntries(stageList.map((s) => [s.id, s.name])), stageList, clients };
  const crmPosts = { posts: [
    { id: 301, network: 'instagram', title: 'Рилс: как мы обжариваем Эфиопию', published_at: dago(3), url: 'https://example.com/demo/reel-roast', marked: true },
    { id: 302, network: 'threads', title: 'Почему капучино в офисе невкусный', published_at: dago(5), url: 'https://example.com/demo/office-cappuccino', marked: false },
    { id: 303, network: 'telegram', title: 'Новый сорт: Колумбия Уила', published_at: dago(6), url: 'https://example.com/demo/colombia', marked: false },
  ] };

  /* ---------------- Finance ---------------- */
  const fin = [
    ['Поставщик зерна «ГринБин»', 'зерно и закупки', -54000, 2], ['Аренда кофейни', 'аренда', -85000, 6], ['Зарплаты бариста', 'зарплаты', -120000, 8],
    ['Реклама Meta', 'маркетинг', -9800, 1], ['Реклама Meta', 'маркетинг', -8600, 8], ['Молоко «Фермер»', 'продукты и магазины', -12400, 1],
    ['Сервис онлайн-кассы', 'сервисы и подписки', -2900, 10], ['Хостинг сайта', 'сервисы и подписки', -1200, 12], ['Доставка СДЭК', 'транспорт и доставка', -4300, 3],
    ['Стаканы и крышки', 'продукты и магазины', -7600, 4], ['Электричество', 'прочее', -9200, 14], ['Сервисный центр кофемашины', 'прочее', -6500, 9],
    ['IT-офис «Кодбаза»: поставка', 'поступления', 96000, 2], ['Касса кофейни за неделю', 'поступления', 182400, 1], ['Интернет-магазин', 'поступления', 64300, 3],
    ['Курс бариста, 4 ученика', 'поступления', 26000, 5], ['Кондитерская «Безе»', 'поступления', 41000, 7], ['Касса кофейни за неделю', 'поступления', 171900, 8],
    ['Реклама Meta', 'маркетинг', -7400, 15], ['Упаковка для зерна', 'зерно и закупки', -11800, 11], ['Поставщик зерна «ГринБин»', 'зерно и закупки', -49000, 16],
  ];
  const items = fin.map(([merchant, category, amount, d], i) => ({ id: 501 + i, at: dago(d, i % 5), amount: Math.abs(amount), currency: 'RUB', merchant, category, note: '', source: amount > 0 ? 'банк' : 'чек',
    external_id: `demo-${i}`, created_at: dago(d), direction: amount > 0 ? 'in' : 'out', twin_id: null }));
  const sumBy = (rows) => { const m = {}; for (const x of rows) { const k = x.category; (m[k] ||= { category: k, currency: 'RUB', total: 0, n: 0 }); m[k].total += x.amount; m[k].n++; } return Object.values(m).sort((a, b) => b.total - a.total); };
  const outs = (since) => items.filter((x) => x.direction === 'out' && x.at >= since);
  const tot = (rows) => rows.length ? [{ currency: 'RUB', total: rows.reduce((a, x) => a + x.amount, 0), n: rows.length }] : [];
  const finance = {
    balances: [
      { account: 'Расчётный счёт', amount: 418600, currency: 'RUB', note: 'обновлено из банка', at: ago(3) },
      { account: 'Касса кофейни', amount: 23450, currency: 'RUB', note: 'на конец смены', at: ago(14) },
      { account: 'Карта для закупок', amount: 61200, currency: 'RUB', note: '', at: ago(26) },
    ],
    today: tot(outs(day0.getTime())), week: tot(outs(now - 7 * DAY)), month: tot(outs(monthStart)),
    incomeMonth: tot(items.filter((x) => x.direction === 'in' && x.at >= monthStart)), clientsMonth: [],
    categories: sumBy(outs(monthStart)), items,
    rates: { at: ago(5), date: null, rub: { RUB: 1, USD: 92, EUR: 99 }, base: { RUB: 1, USD: 92, EUR: 99 } },
  };

  /* ---------------- Projects' schedule ---------------- */
  const tasks = [
    [1, 'Утренняя сводка', '0 8 * * *', 1, 1], [2, 'Топ конкурентов за день', '30 8 * * *', 6, 1], [3, 'Посты на день', '0 9 * * *', 7, 1],
    [4, 'Напоминания заявкам без ответа', '0 11 * * 1-5', 3, 1], [5, 'Отчёт по рекламе', '0 19 * * *', 5, 1], [6, 'Сверка расходов', '0 20 * * 5', 10, 1],
    [7, 'Сводка продаж за неделю', '0 10 * * 1', 12, 1], [8, 'Проверка остатков зерна', '0 17 * * 3', 9, 0],
  ].map(([id, name, cron, project_id, enabled], i) => ({ id, name, cron, prompt: `${name}. Коротко, по делу.`, project_id, enabled, last_run_at: dago(1, i), last_status: 'done', next_run: enabled ? at(1, 8 + i) : null }));

  /* ---------------- Home: what runs, what waits ---------------- */
  const home = {
    running: [{ id: 900, status: 'running', prompt: 'Нарисуй обложку к посту про зимние напитки', origin: 'ui', started_at: ago(0.05), project: 'Контент-мейкер', project_id: 4, progress: { steps: 3, text: 'Рисует обложку к посту' } }],
    asked: [
      { id: 950, project: 'Продажник', project_id: 8, at: ago(0.7), title: 'Отель «Причал» просит скидку 10% за годовой договор',
        question: 'Даём скидку 10% за год или предлагаем бесплатное обучение персонала?', choices: ['Скидка 10%', 'Обучение бесплатно', 'Ни то, ни другое'],
        text: 'Отель «Причал» готов подписать годовой договор на 120 000 ₽ в месяц, но просит скидку 10%.\n\nВарианты:\n1. Скидка 10%: теряем 12 000 ₽ в месяц.\n2. Бесплатное обучение персонала (2 занятия): нам это стоит около 6 000 ₽.\n\nДаём скидку 10% за год или предлагаем бесплатное обучение персонала?', photos: 0 },
      { id: 951, project: 'Бухгалтер', project_id: 10, at: ago(2.5), title: 'Счёт за ремонт кофемашины выше обычного',
        question: 'Оплатить счёт сервисного центра на 6 500 ₽?', choices: ['Оплатить', 'Сначала уточнить'],
        text: 'Сервисный центр прислал счёт на 6 500 ₽ за замену уплотнителей. Обычно такой ремонт стоит 4 000–5 000 ₽.\n\nОплатить счёт сервисного центра на 6 500 ₽?', photos: 0 },
    ],
    recent: [{ id: 812, status: 'done', prompt: 'Сводка по продажам', started_at: ago(3), finished_at: ago(2.9), project: 'Аналитик', project_id: 12, progress: {} }],
    pendingMemory: [{ name: 'p-1', title: 'Алекс не любит длинные отчёты' }, { name: 'p-2', title: 'Скидки больше 10% только с согласия Алекса' }],
    inboxOpen: 4,
  };

  /* ---------------- State ---------------- */
  const state = {
    paused: false, authError: null, usage: { runs: 37, tokens: 1840000, out: 52000, cost: 6.4 }, claude: { limitUntil: null, breaker: null }, bridges: {},
    running: [900], counts: { inbox: 4, projects: 14, tasks: 8 },
    telegram: { enabled: true, process: 'running', client: 'connected', error: '', account: 'аккаунт Алекса' },
    bot: { configured: true, owner: true, status: 'running', username: 'demo_assistant_bot', error: null },
    tunnel: { status: 'static', url: 'https://demo.everydayagent.app' }, voice: { status: 'running', checkedAt: ago(5), language: 'ru' },
    mail: { status: 'scheduled', lastCheck: ago(2), error: '', times: ['09:00', '18:00'], enabled: true }, threads: { enabled: true },
    gpt: { connected: true, via: 'chatgpt', checkedAt: ago(1), error: '', login: null }, adhd: { on: false, ready: true },
    mcp: ['mainframe', 'telegram'], workspace: '/home/alex/business', pairingCode: null, offerUrl: '', postUrl: 'https://example.com/zerno', owner: OWNER, timezone: 'Europe/Moscow',
    publicUrl: 'https://demo.everydayagent.app', currency: 'RUB',
    model: { provider: 'claude', name: 'Claude', keySet: true, baseUrl: null, main: 'claude-opus', fast: 'claude-sonnet', connectors: true, ready: true,
      providers: [{ id: 'claude', name: 'Claude', base: null, main: 'claude-opus', fast: 'claude-sonnet', keys: null, docs: null }] },
    modules: [], dashboard,
  };

  /* ---------------- Inbox ---------------- */
  const conv = (lines) => JSON.stringify({ before: lines.map(([me, text, h]) => ({ me, text, date: new Date(ago(h)).toISOString() })) });
  const IN = [
    ['telegram', 'Ирина Соколова', 'Добрый день! А можно на дегустацию прийти не в четыре, а в пять?', 'routed', 0.3, 'сегодня', 'Ирина просит перенести дегустацию с 16:00 на 17:00', 'Конечно, ждём вас в 17:00!', conv([[true, 'Ирина, напоминаю: дегустация сегодня в 16:00', 3]])],
    ['whatsapp', 'Роман Белов', 'Сколько стоит кофемашина в аренду, если брать зерно у вас?', 'routed', 1.2, 'сегодня', 'Спрашивает про аренду кофемашины при закупке зерна', 'Роман, при закупке от 10 кг в месяц машина в аренду бесплатно. Удобно созвониться завтра в 11?', '{}'],
    ['instagram', 'Марина Лапина', 'Хочу на курс бариста! Когда ближайшая группа?', 'routed', 2, 'сегодня', 'Хочет на курс бариста', 'Марина, ближайшая группа в субботу в 10:00, осталось 2 места. Записать вас?', '{}'],
    ['mail', 'Поставщик «ГринБин»', 'Новый прайс на январь: Бразилия Сантос +4%, Эфиопия без изменений.', 'noted', 5, 'подождёт', 'Новый прайс поставщика на январь', null, JSON.stringify({ email: 'sales@greenbean.example', subject: 'Прайс на январь' })],
    ['threads', 'coffee.lover', 'А вы продаёте зерно в зёрнах или молотое?', 'routed', 6, 'подождёт', 'Вопрос под постом про обжарку', 'И то, и другое! Мелем под вашу кофеварку бесплатно.', JSON.stringify({ post_text: 'Как мы обжариваем Эфиопию: 12 минут и 205 градусов', post_id: 'p1' })],
    ['telegram', 'Ефим Тихонов', 'Спасибо, получил каталог. Посмотрю с партнёром и вернусь', 'done', 9, 'подождёт', 'Получил каталог, вернётся после обсуждения', null, '{}'],
    ['group', 'Чат бариста', 'Завтра смена с 8, кто открывает?', 'noted', 11, 'подождёт', 'Вопрос про завтрашнюю смену', null, JSON.stringify({ group: true, title: 'Чат бариста', lastSender: 'Лена' })],
    ['mail', 'Рассылка «Кофейный рынок»', 'Цены на арабику на бирже выросли на 3% за неделю', 'ignored', 20, null, 'Новостная рассылка', null, JSON.stringify({ email: 'news@coffeemarket.example', subject: 'Неделя на рынке кофе' })],
    ['whatsapp', 'Анна Крылова', 'Подтверждаю созвон завтра в 15:30', 'done', 26, 'подождёт', 'Подтвердила созвон', null, '{}'],
    ['telegram', 'Стас Кузьмин', 'Безе передаёт спасибо, зерно отличное! Повторим через месяц', 'replied', 30, 'подождёт', 'Довольный клиент, повторный заказ через месяц', null, '{}'],
    ['instagram', 'Юлия Зайцева', 'Оплатила курс, жду адрес', 'replied', 40, 'сегодня', 'Оплатила курс бариста', null, '{}'],
    ['mail', 'Банк', 'Выписка по счёту за ноябрь готова', 'noted', 50, null, 'Выписка за месяц', null, JSON.stringify({ email: 'noreply@bank.example', subject: 'Выписка' })],
  ];
  const inboxAll = IN.map(([source, name, text, status, h, urgency, summary, draft, meta], i) => {
    const id = 1201 + i;
    return { id, source, chat_id: `c${id}`, name, username: null, text, last_message_id: 1000 + i, status, project_id: null,
      decision: { action: status === 'routed' ? 'ask' : 'note', summary, confidence: 0.9, urgency: urgency || '', need: status === 'routed' ? 'Одобрить или поправить короткий ответ' : '', reply_draft: draft || '', rule_exception: null },
      draft, run_id: null, created_at: ago(h), updated_at: ago(h), external_id: null, meta, urgency, rule_id: null, read_at: status === 'routed' && i < 3 ? null : ago(h - 0.1), cut: false };
  });
  const history = {};
  for (const i of inboxAll) history[i.id] = [
    { id: 1, out: false, date: i.created_at - 2 * DAY, text: 'Здравствуйте! Подскажите, пожалуйста' },
    { id: 2, out: true, date: i.created_at - 2 * DAY + 600e3, text: 'Здравствуйте! Конечно, чем помочь?' },
    { id: 3, out: false, date: i.created_at, text: i.text },
  ];
  const chats = {
    recent: inboxAll.filter((i) => i.source !== 'mail').map((i) => ({ chat_id: i.chat_id, name: i.name, username: null, source: i.source, ignored: false, last_at: i.created_at, n: 3, last_text: i.text })),
    ignored: [{ chat_id: 'c-spam', name: 'Розыгрыш призов', username: null, source: 'telegram', ignored: true, last_at: null, n: 2, last_text: null }],
  };
  const contacts = inboxAll.map((i) => ({ chat_id: i.chat_id, name: i.name, username: null, project_id: null, mode: 'ask', updated_at: i.created_at }));

  /* ---------------- Memory ---------------- */
  const planBody = `План маркетинга на месяц.
Период: ${ddmm(monthStart)} – ${ddmm(monthEnd - DAY)}.
Цель: 12 оплат, около $6 500 выручки с новых клиентов.
Расчёт: 600 переходов → 60 заявок → 25 созвонов → 12 оплат. Сейчас: 14 заявок, 6 созвонов.
Бюджет $430: реклама «Кофе в офис» и подарочные наборы к праздникам.
Время Алекса: 3 часа в неделю на созвоны и одобрение постов.

Отделы первыми:
1. Привлечение: реклама «Кофе в офис» на офисы рядом
2. Контент: рилсы про обжарку три раза в неделю
3. CRM: ответ на заявку в течение часа

Когда меняем план:
- заявка дороже 800 ₽ три дня подряд;
- меньше 2 созвонов в неделю.

Риск: декабрь, офисы закрывают бюджеты рано.`;
  const N = [
    ['user', 'owner-profile', 'Алекс: владелец кофейни и обжарки «Зерно и пар»', 'Кто такой Алекс и чем занимается', 'Алекс держит кофейню и небольшую обжарку. Продаёт зерно в интернет-магазине, возит кофе в офисы, проводит курсы бариста. Пишет коротко, любит цифры.'],
    ['user', 'owner-schedule', 'Распорядок Алекса', 'Когда удобно писать и звонить', 'С 8 до 11 Алекс в кофейне, созвоны лучше после 14:00. По воскресеньям не беспокоить, кроме срочного.'],
    ['feedback', 'short-answers', 'Отвечать коротко и с цифрами', 'Как писать Алексу', 'Сначала главное одной строкой, потом цифры. Без вступлений.', true],
    ['feedback', 'discounts', 'Скидки до 10% можно без вопросов', 'Правило по скидкам', 'Скидку до 10% продажник даёт сам. Больше 10% только с согласия Алекса.', false],
    ['feedback', 'posts-approve', 'Посты только после одобрения', 'Правило публикаций', 'Ни один пост не выходит без «да» Алекса в пульте.', true],
    ['feedback', 'tone', 'Тон бренда: тёплый, без пафоса', 'Как пишем от имени кофейни', 'Пишем как бариста другу: просто, тепло, без восклицательных знаков через слово.'],
    ['project', 'office-coffee', 'Кофе в офис: условия', 'Тарифы для офисов', 'От 10 кг в месяц кофемашина в аренду бесплатно. Три тарифа: 18 000, 36 000 и 72 000 ₽ в месяц.'],
    ['project', 'barista-course', 'Курс бариста', 'Как устроен курс', '4 занятия по субботам, 6 500 ₽, группы до 6 человек.'],
    ['project', 'marketing-plan', 'План маркетинга на месяц', 'Цели, бюджет и правила плана', planBody],
    ['project', 'suppliers', 'Поставщики зерна', 'У кого берём зерно', 'Основной поставщик «ГринБин», запасной «Кофе-Импорт». Заказ по вторникам.'],
    ['people', 'barista-team', 'Команда кофейни', 'Бариста и смены', 'Лена и Тихон работают посменно, Лена старшая. График в чате бариста.'],
    ['people', 'key-clients', 'Ключевые клиенты', 'Кого держать в приоритете', 'IT-офис «Кодбаза» и кондитерская «Безе»: повторные заказы каждый месяц.'],
    ['reference', 'shop-links', 'Ссылки магазина', 'Где что лежит', 'Сайт и магазин: example.com/zerno. Каталог для офисов в PDF у продажника.'],
    ['reference', 'equipment', 'Оборудование', 'Кофемашина и обжарочный аппарат', 'Кофемашина на 2 группы, обжарочный аппарат на 5 кг. Сервис раз в квартал.'],
  ];
  const notes = N.map(([type, name, title, description, body, always], i) => ({ file: `${name}.md`, name, title, description, type, always: Boolean(always), unverified: false, rule: type === 'feedback',
    replaces: [], expected: '', proposal: '', updated: iso(dago(i + 1)), replaced_by: '', replaced_at: '', mtime: dago(i + 1), body }));
  const pending = [
    { file: 'p-1.md', name: 'p-1', target_name: 'short-answers', title: 'Алекс не любит длинные отчёты', description: 'Предложение из вчерашнего разговора', type: 'feedback', always: false, unverified: true, rule: true, replaces: [], expected: '', proposal: '', updated: iso(now), replaced_by: '', replaced_at: '', mtime: ago(5), body: 'Отчёты не длиннее 5 строк, остальное по запросу.' },
    { file: 'p-2.md', name: 'p-2', target_name: 'discounts', title: 'Скидки больше 10% только с согласия Алекса', description: 'Уточнение правила', type: 'feedback', always: false, unverified: true, rule: true, replaces: [], expected: '', proposal: '', updated: iso(now), replaced_by: '', replaced_at: '', mtime: ago(8), body: 'Продажник сам даёт до 10%, больше только после «да».' },
  ];
  const memory = { notes, pending, types: { user: 'О владельце', feedback: 'Правила', project: 'Проекты', reference: 'Справка', people: 'Люди' },
    stats: { total: 5240, byKind: [{ kind: 'chat', n: 2100 }, { kind: 'session', n: 1800 }, { kind: 'mail', n: 900 }, { kind: 'memory', n: 14 }], tgMessages: 18400, tgChats: 120, vectors: { docs: 5240, pieces: 9800, waiting: 0, modelLoaded: true } }, dir: 'memory' };

  /* ---------------- Marketing ---------------- */
  const D0 = iso(now), D1 = iso(dago(1)), D2 = iso(dago(2)), Dp1 = iso(now + DAY);
  const post = (id, day, network, topic, text, status, extra = {}) => ({ id, day, network, style_id: 1, topic, text, top_id: null, author: 'Автор текстов', status, url: status === 'вышел' ? 'https://example.com/demo/post' : '',
    views: null, reactions: null, leads: null, at: ago(10 + id % 7), updated_at: ago(2 + id % 5), approved_at: null, published_at: status === 'вышел' ? ago(20 + id % 9) : null, image: null, image_prompt: '', image_state: '', image_error: '',
    review: null, review_state: '', review_at: null, idea_id: null, style: 'История из кофейни', ...extra });
  const posts = [
    post(701, D0, 'threads', 'Зимние напитки', 'Пряный раф с апельсином вернулся в меню. Готовим на нашем эспрессо из Бразилии, сироп варим сами. Приходите греться.', WAIT),
    post(702, D0, 'telegram', 'Новый сорт', 'Эфиопия Иргачефф: черника, жасмин и лёгкая кислинка. Обжарили вчера, в магазине с сегодняшнего дня.', WAIT),
    post(703, D0, 'linkedin', 'Кофе в офис', 'Как мы посчитали, что хороший кофе в офисе окупается: 12 минут очереди в кофейню у каждого сотрудника в день.', WAIT),
    post(704, D1, 'threads', 'Латте-арт', 'Сердечко на капучино учится за одно занятие. Розетта за три. Тюльпан за терпение.', 'вышел', { views: 3400, reactions: 210, leads: 2 }),
    post(705, D1, 'telegram', 'Курс бариста', 'В субботу новая группа курса бариста. 4 занятия, своя кофемашина у каждого.', 'вышел', { views: 1250, reactions: 64, leads: 3 }),
    post(706, D2, 'linkedin', 'Поставщики', 'Почему мы не меняем поставщика зерна третий год.', 'вышел', { views: 890, reactions: 41, leads: 1 }),
    post(707, Dp1, 'threads', 'Декаф', 'Декаф, который не стыдно пить: швейцарская водная обработка.', 'одобрен'),
    post(708, Dp1, 'instagram', 'Обжарка', 'Рилс: 12 минут обжарки за 30 секунд.', 'черновик'),
  ];
  const top = [
    { id: 601, day: D0, source: 'Кофейня «Чашка» (пример)', url: 'https://example.com/rival/1', title: 'Латте-арт за 15 секунд: тюльпан на скорость', views: 48000, forwards: 900, reactions: 3100, why: 'Короткое видео с вызовом, комментарии «а я так смогу?»', at: ago(6) },
    { id: 602, day: D0, source: 'Обжарка «Пламя» (пример)', url: 'https://example.com/rival/2', title: 'Сравнили 5 сортов вслепую с гостями', views: 31000, forwards: 640, reactions: 1800, why: 'Слепой тест: гости спорят в комментариях', at: ago(7) },
    { id: 603, day: D1, source: 'Кофе-бар «Зёрнышко» (пример)', url: 'https://example.com/rival/3', title: 'Сколько стоит открыть кофейню: честная смета', views: 27000, forwards: 1200, reactions: 950, why: 'Цифры и личная история', at: ago(30) },
    { id: 604, day: D1, source: 'Кофейня «Чашка» (пример)', url: 'https://example.com/rival/4', title: 'Какой кофе брать в офис: гайд', views: 15000, forwards: 410, reactions: 520, why: 'Полезный список, сохраняют', at: ago(31) },
  ];
  const videos = [
    { id: 651, title: 'Латте-арт на скорость: бариста против владельца', hook: 'Кто нарисует тюльпан быстрее?', points: 'таймер; два бариста; реакция гостей', cta: 'Приходи на курс бариста', top_id: 601, author: 'Разведчик', status: 'новая', at: ago(5), updated_at: ago(5), format: 'два человека в кадре, таймер на экране', script: '1. Таймер на экране.\n2. Алекс и Лена рисуют тюльпан.\n3. Гости выбирают победителя.\n4. Призыв: курс бариста в субботу.', post_net: '', script_at: ago(4), post_at: null },
    { id: 652, title: 'Слепой тест: супермаркет против свежей обжарки', hook: 'Отличат ли гости?', points: '3 чашки; гости; итог', cta: 'Зерно в магазине', top_id: 602, author: 'Разведчик', status: 'снять', at: ago(30), updated_at: ago(20), format: 'скринкаст + гости', script: 'Три чашки, гости угадывают свежую обжарку.', post_net: '', script_at: ago(28), post_at: null },
    { id: 653, title: '12 минут обжарки за 30 секунд', hook: 'Что происходит с зерном', points: 'цвет; треск; аромат', cta: 'Свежая обжарка каждую неделю', top_id: null, author: 'Контент-мейкер', status: 'снято', at: ago(60), updated_at: ago(40), format: 'таймлапс', script: 'Таймлапс обжарки с подписями.', post_net: 'instagram', script_at: ago(58), post_at: null },
    { id: 654, title: 'Сколько стоит чашка капучино на самом деле', hook: 'Разбираем цену', points: 'зерно; молоко; аренда', cta: 'Подпишись', top_id: 603, author: 'Разведчик', status: 'новая', at: ago(3), updated_at: ago(3), format: 'говорящая голова', script: '', post_net: '', script_at: null, post_at: null },
  ];
  const styles = [
    { id: 1, kind: 'текст', name: 'История из кофейни', how: 'Случай за стойкой, вывод в конце', author: 'Автор текстов', at: dago(20), posts: 14, out: 9, views: 2100, reactions: 120, leads: 6, last: ago(20) },
    { id: 2, kind: 'текст', name: 'Цифры и расчёт', how: 'Одна цифра в начале, расчёт, вывод', author: 'Автор текстов', at: dago(18), posts: 8, out: 6, views: 1500, reactions: 70, leads: 4, last: ago(40) },
    { id: 3, kind: 'текст', name: 'Гайд-список', how: '5 пунктов, сохраняют', author: 'Автор текстов', at: dago(15), posts: 5, out: 4, views: 1900, reactions: 95, leads: 2, last: ago(70) },
  ];
  const funnel = (k) => ({ ideas: 14 * k, drafted: 12 * k, approved: 10 * k, published: 9 * k, measured: 7 * k, views: 12400 * k, reactions: 640 * k, leads: 9 * k, rejected: 2, videos: 3, shot: 2 });
  const mkt = {
    overview: { from: monthStart, to: monthEnd, period, groups: [{ currency: 'RUB', amount: 25800 }], launches: [{ id: 707, network: 'threads', status: 'одобрен', day: Dp1, text: 'Декаф, который не стыдно пить' }], at: ago(1) },
    pulse: {
      funnel: { days: 7, cur: funnel(1), prev: { ...funnel(1), ideas: 11, drafted: 10, published: 7, views: 9800, reactions: 510, leads: 6 }, waiting: 3, queue: 1 },
      best: [{ url: 'https://example.com/demo/post', text: 'Сердечко на капучино учится за одно занятие. Розетта за три.', network: 'threads', style: 'История из кофейни', day: D1, views: 3400, er: 6.2, leads: 2 },
        { url: 'https://example.com/demo/post', text: 'В субботу новая группа курса бариста.', network: 'telegram', style: 'Гайд-список', day: D1, views: 1250, er: 5.1, leads: 3 }],
      times: [{ network: 'threads', best: { hour: 9 } }, { network: 'telegram', best: { hour: 19 } }],
      networks: [{ network: 'threads', posts: 12, measured: 10, views: 28000, er: 5.4, leads: 7 }, { network: 'telegram', posts: 9, measured: 9, views: 11200, er: 4.8, leads: 6 }, { network: 'linkedin', posts: 4, measured: 3, views: 2600, er: 3.9, leads: 2 }],
      alerts: [{ dept: 'content', text: '3 поста ждут одобрения с утра' }, { dept: 'growth', text: 'Заявка с рекламы подорожала на 12% за 3 дня' }],
    },
    dept: 'head', cols: ['сделать', 'в работе', WAIT, 'готово'],
    depts: { head: 'Руководитель маркетинга', product: 'Конкуренты', growth: 'Привлечение', content: 'Контент и бренд', crm: 'CRM-маркетинг', analytics: 'Аналитика' },
    tasks: [
      { id: 1, dept: 'growth', owner: 'Яромир', title: 'Запустить рекламу подарочных наборов', note: `С собрания №4, срок ${ddmm(now + 2 * DAY).slice(0, 5)}`, status: 'в работе', created_by: 'Злата', created_at: dago(2), updated_at: ago(5) },
      { id: 2, dept: 'content', owner: 'Майя', title: 'Снять рилс «Слепой тест»', note: 'Сценарий готов', status: 'сделать', created_by: 'Злата', created_at: dago(1), updated_at: ago(10) },
      { id: 3, dept: 'crm', owner: 'Марк', title: 'Скрипт напоминания для заявок без ответа', note: '', status: WAIT, created_by: 'Злата', created_at: dago(3), updated_at: ago(3) },
      { id: 4, dept: 'product', owner: 'Ося', title: 'Разобрать цены 5 конкурентов на зерно', note: '', status: 'готово', created_by: 'Злата', created_at: dago(6), updated_at: dago(1) },
      { id: 5, dept: 'content', owner: 'Агата', title: 'Серия постов «Кофе в офис»', note: `срок ${ddmm(now + DAY).slice(0, 5)}`, status: 'в работе', created_by: 'Злата', created_at: dago(2), updated_at: ago(7) },
    ],
    reports: [
      { id: 1, dept: 'head', author: 'Злата', kind: 'утро', text: 'Доброе утро! За вчера 3 новые заявки, 2 с рекламы «Кофе в офис». Сегодня: одобрить 3 поста, снять рилс «Слепой тест». Заявка с рекламы 410 ₽, в плане до 800 ₽.', run_id: 1, at: at(0, 8, 5) },
      { id: 2, dept: 'growth', author: 'Привлечение', kind: 'отчёт', text: 'Реклама «Кофе в офис»: 4 800 показов, 96 переходов, 2 заявки. Расход 820 ₽.', run_id: 2, at: at(-1, 19) },
      { id: 3, dept: 'content', author: 'Автор текстов', kind: 'день', text: 'Написала 3 поста на сегодня, все ждут одобрения.', run_id: 3, at: at(0, 9, 10) },
      { id: 4, dept: 'crm', author: 'CRM-маркетинг', kind: 'вечер', text: 'Напомнил 4 заявкам, 2 ответили, 1 созвон назначен.', run_id: 4, at: at(-1, 20) },
    ],
    content: { topDay: D0, top: top.filter((x) => x.day === D0), topWeek: top, posts, ideaPosts: [], waiting: posts.filter((p) => p.status === WAIT), videos, styles },
  };

  /* ---------------- Social ---------------- */
  const series = (n, base, spread) => [...Array(n)].map((_, i) => ({ d: iso(now - (n - 1 - i) * DAY), v: Math.max(0, Math.round(base + (r() - 0.4) * spread + i * base * 0.01)) }));
  const snTop = (titles, unit) => titles.map((title, i) => ({ title, url: 'https://example.com/demo/post', at: iso(dago(i * 3 + 1)), v: Math.round(5000 / (i + 1)), sub: [{ label: 'лайки', v: Math.round(300 / (i + 1)) }, { label: 'комментарии', v: Math.round(40 / (i + 1)) }] }));
  const social = {
    at: ago(1), days: 30, nets: [
      { id: 'instagram', name: 'Instagram', followers: 4820, views: 61200, viewsTotal: 410000 },
      { id: 'threads', name: 'Threads', followers: 1930, views: 28000, viewsTotal: 120000 },
      { id: 'youtube', name: 'YouTube', followers: 860, views: 15400, viewsTotal: 98000 },
      { id: 'telegram', name: 'Telegram', followers: 2310, views: 11200, viewsTotal: 240000 },
    ], followers: 9920, views: 115800, source: 'direct', sources: 'Демо-данные', adsSync: { account: 'demo', since: iso(dago(30)), until: D0, days: 30, currency: 'RUB' }, missing: null,
    ads: { days: 30, filled: 30, impressions: 148000, clicks: 2960, spend: 25800, currency: 'RUB', sources: ['Meta'], last: D0 },
  };
  const sn = (net, name, stats, eng, chartLabel, base, titles) => ({ net, name, at: ago(1), days: 30, sources: 'Демо-данные', stats, eng, charts: [{ label: chartLabel, days: series(30, base, base * 0.8) }], top: { label: 'Топ за 30 дней', unit: 'просмотров', items: snTop(titles) } });
  const sn_instagram = sn('instagram', 'Instagram', [{ k: 'followers', label: 'Подписчики', v: 4820, sign: false, cap: 'всего' }, { k: 'views', label: 'Просмотры', v: 61200, sign: false, cap: '30 дней' }, { k: 'delta', label: 'Прирост', v: 214, sign: true, cap: '30 дней' }, { k: 'reach', label: 'Охват', v: 38400, sign: false, cap: '30 дней' }],
    [{ label: 'Лайки', v: 3900 }, { label: 'Комментарии', v: 410 }, { label: 'Сохранения', v: 620 }, { label: 'Репосты', v: 280 }], 'Просмотры по дням', 2000,
    ['Рилс: 12 минут обжарки за 30 секунд', 'Латте-арт: сердечко за одно занятие', 'Как выбрать зерно для турки', 'Утро в кофейне', 'Новый сорт: Эфиопия']);
  const sn_threads = sn('threads', 'Threads', [{ k: 'followers', label: 'Подписчики', v: 1930 }, { k: 'views', label: 'Просмотры', v: 28000 }, { k: 'replies', label: 'Ответы', v: 340 }, { k: 'likes', label: 'Лайки', v: 2100 }],
    [{ label: 'Вовлечённость', v: 5.4 }], 'Просмотры по дням', 900, ['Сердечко на капучино', 'Почему капучино в офисе невкусный', 'Декаф, который не стыдно пить', 'Сколько стоит чашка', 'Зимний раф']);
  const sn_telegram = sn('telegram', 'Telegram', [{ k: 'followers', label: 'Подписчики', v: 2310 }, { k: 'views', label: 'Просмотры', v: 11200 }, { k: 'posts', label: 'Посты', v: 18 }, { k: 'avg', label: 'В среднем на пост', v: 620 }],
    [{ label: 'Реакции', v: 540 }, { label: 'Пересылки', v: 120 }, { label: 'Комментарии', v: 85 }], 'Просмотры по дням', 380, ['Новый сорт: Колумбия Уила', 'Курс бариста в субботу', 'Как хранить зерно', 'График на праздники', 'Подарочные наборы']);
  const sn_youtube = sn('youtube', 'YouTube', [{ k: 'followers', label: 'Подписчики', v: 860, sign: false, cap: 'всего' }, { k: 'views', label: 'Просмотры', v: 15400, sign: false, cap: '30 дней' }, { k: 'minutes', label: 'Минуты просмотра', v: 9200, sign: false, cap: '30 дней' }, { k: 'delta', label: 'Прирост', v: 48, sign: true, cap: '30 дней' }],
    [{ label: 'Лайки', v: 720 }, { label: 'Комментарии', v: 64 }, { label: 'Репосты', v: 31 }], 'Просмотры по дням', 500, ['Обжарка за 30 секунд', 'Тюльпан на скорость', 'Слепой тест зерна', 'Капучино дома без кофемашины', 'Как мы открывали кофейню']);
  const sn_ads = { net: 'ads', name: 'Реклама', at: ago(1), days: 30, sources: 'Демо-данные',
    stats: [{ k: 'impressions', label: 'Показы', v: 148000, money: false }, { k: 'clicks', label: 'Переходы', v: 2960, money: false }, { k: 'spend', label: 'Расход', v: 25800, money: true }, { k: 'cpc', label: 'Цена перехода', v: 8.7, money: true }],
    eng: [{ label: 'CTR, %', v: 2 }, { label: 'Заявки', v: 31 }, { label: 'Цена заявки', v: 832 }],
    charts: [{ label: 'Показы по дням', days: series(30, 4900, 2500), money: false }, { label: 'Расход по дням', days: series(30, 860, 400), money: true }],
    top: { label: 'Кампании', unit: '₽', items: [
      { title: 'Кофе в офис', v: 14200, money: true, sub: [{ label: 'показы', v: 82000 }, { label: 'переходы', v: 1700 }, { label: 'заявки', v: 19 }, { label: 'цена заявки', v: 747 }] },
      { title: 'Подарочные наборы', v: 7400, money: true, sub: [{ label: 'показы', v: 41000 }, { label: 'переходы', v: 820 }, { label: 'заявки', v: 8 }, { label: 'цена заявки', v: 925 }] },
      { title: 'Курс бариста', v: 4200, money: true, sub: [{ label: 'показы', v: 25000 }, { label: 'переходы', v: 440 }, { label: 'заявки', v: 4 }, { label: 'цена заявки', v: 1050 }] }] },
    currency: 'RUB', account: 'demo' };

  /* ---------------- Pipeline ---------------- */
  const stage = (key, name, nav, agentId, agentName, need, today, perDay, reason) => ({ key, name, nav, agent: { id: agentId, name: agentName, project: agentName, mac: false }, busy: [], stuck: [], need, today, perDay,
    last: { at: ago(2), status: 'готово', reason, result: 'Готово', run_id: 800 + agentId } });
  const pipeline = { on: true, hours: [8, 22], at: ago(0.2),
    counts: { idea: { unused: 4, topToday: 2, videos: 4, made7: 6 }, content: { draft: 1, waiting: 3, approved: 1, today: 3, published7: 9 }, ads: { waiting: 1, approved: 1, live: 2, adable: 2, spend30: 25800 }, leads7: 9 },
    crm: { open: 10, new7: 6, won: 3, total: 16 },
    stages: [stage('idea', 'Идеи', 'marketing/ideas', 6, 'Разведчик', '', 2, 2, 'свежих идей в запасе 4'), stage('content', 'Контент', 'marketing/threads', 7, 'Автор текстов', '', 3, 3, 'сегодня постов 3 из 3'),
      stage('ads', 'Реклама', 'marketing/analytics', 5, 'Таргетолог', 'вышедших постов без рекламы: 2', 1, 1, 'вышедших постов без рекламы: 2'), stage('clients', 'Клиенты', 'crm', 3, 'CRM-маркетолог', 'открытых заявок: 10', 4, 5, 'открытых заявок: 10')],
    moves: [1, 2, 3, 4, 5, 6].map((i) => ({ id: i, stage: ['clients', 'ads', 'content', 'idea'][i % 4], agent: ['CRM-маркетолог', 'Таргетолог', 'Автор текстов', 'Разведчик'][i % 4], reason: 'по плану дня', status: 'готово', result: 'Сделано', run_id: 820 + i, at: ago(i * 1.5) })),
    campaigns: [
      { id: 1, title: 'Подарочные наборы к Новому году', network: 'instagram', post_id: null, text: 'Наборы из трёх сортов и кружки. Доставка по городу за день.', audience: 'город, 25–45, интерес «кофе», «подарки»', budget: 9000, currency: 'RUB', status: WAIT, spend: null, clicks: null, leads: null, url: '', note: '', author: 'Привлечение', at: ago(4), updated_at: ago(4), approved_at: null, started_at: null, stopped_at: null, post_network: null },
      { id: 2, title: 'Кофе в офис', network: 'instagram', post_id: null, text: 'Кофемашина в аренду бесплатно при закупке зерна от 10 кг.', audience: 'офисы в 3 км, руководители', budget: 15000, currency: 'RUB', status: 'идёт', spend: 14200, clicks: 1700, leads: 19, url: '', note: '', author: 'Привлечение', at: dago(20), updated_at: ago(6), approved_at: dago(19), started_at: dago(19), stopped_at: null, post_network: null },
    ] };

  /* ---------------- Meetings ---------------- */
  const people = [{ id: 2, name: 'Злата', dept: 'Маркетинг' }, { id: 8, name: 'Рома', dept: 'Продажи' }, { id: 10, name: 'Фил', dept: 'Деньги' }];
  const agenda = ['Что сделано за вчера', 'Цифры: заявки, созвоны, оплаты', 'Что мешает', 'Задачи на сегодня', 'Что нужно от Алекса'];
  const lastMeet = { id: 4, place: '', status: 'готово', extra: 'Готовимся к праздникам', summary: 'Декабрь: делаем ставку на подарочные наборы и офисы.\nРеклама «Кофе в офис» работает, держим бюджет.\nКонтент: рилсы про обжарку 3 раза в неделю.',
    asks: ['Одобрить бюджет 9 000 ₽ на рекламу подарочных наборов', 'Решить, даём ли скидку отелю «Причал»'],
    tasks: [{ owner: 'Злата', title: 'План постов на праздники', due: ddmm(now + 2 * DAY).slice(0, 5), mkt_id: 5, sent: true }, { owner: 'Рома', title: 'КП для отеля «Причал»', due: ddmm(now + DAY).slice(0, 5), mkt_id: 0, sent: true }, { owner: 'Фил', title: 'Свести расходы на маркетинг за месяц', due: ddmm(now + 3 * DAY).slice(0, 5), mkt_id: 0, sent: true }],
    error: '', started_at: ago(20), finished_at: ago(19.6),
    msgs: [{ id: 1, author: ASSISTANT, project_id: null, text: 'Собрание №4 началось', at: ago(20) }, { id: 2, author: 'Злата', project_id: 2, text: 'Вчера 3 заявки, 2 с рекламы. Предлагаю запустить подарочные наборы.', at: ago(19.9) },
      { id: 3, author: 'Рома', project_id: 8, text: 'Отель «Причал» на финише, просят скидку. Вопрос к Алексу.', at: ago(19.85) }, { id: 4, author: 'Фил', project_id: 10, text: 'Расходы на маркетинг 25 800 ₽ из 40 000 ₽ плана.', at: ago(19.8) },
      { id: 5, author: OWNER, project_id: null, text: 'Наборы да, скидку решу сегодня.', at: ago(19.7) }, { id: 6, author: ASSISTANT, project_id: 1, text: 'Итог отправил в Telegram.', at: ago(19.6) }] };
  const place = (pl, title, chair, ppl) => ({ place: pl, title, chair, people: ppl, agenda, current: null, recent: [] });
  const meet = { nekit: ASSISTANT, place: '', title: 'Собрание руководителей', chair: ASSISTANT, people, agenda, current: null, recent: [lastMeet],
    places: { marketing: place('marketing', 'Маркетинг', 'Злата', [{ id: 3, name: 'Марк', dept: 'CRM-маркетолог: доводит заявку до созвона' }, { id: 4, name: 'Майя', dept: 'Контент-мейкер: посты и рилсы' }, { id: 5, name: 'Яромир', dept: 'Таргетолог: реклама' }, { id: 6, name: 'Ося', dept: 'Разведчик: посты конкурентов' }, { id: 7, name: 'Агата', dept: 'Автор текстов' }]),
      crm: place('crm', 'Продажи', 'Рома', [{ id: 9, name: 'Ульяна', dept: 'Секретарь: входящие и календарь' }]), finance: place('finance', 'Деньги', 'Фил', [{ id: 11, name: 'Кира', dept: 'Трейдер: крипто-бот на демо-счёте' }]) } };

  /* ---------------- School (coffee club) ---------------- */
  const school = { name: 'Клуб «Кофе дома»', url: 'https://example.com/demo/club', price: '490 ₽ в месяц', payUrl: '', connected: true,
    totals: { subscribers: 64, paying: 58, newMonth: 9, cancelled: 3, users: 212, posts: 37, questionsWeek: 6 }, revenue: { RUB: 28420 },
    subscribers: ['Мария К.', 'Илья П.', 'Ольга С.', 'Артур Н.', 'Зоя Л.', 'Кирилл Д.'].map((who, i) => ({ who, source: i === 5 ? 'owner' : 'tribute', until: now + (5 + i * 4) * DAY, status: i === 2 ? 'cancelled' : 'active' })),
    payments: ['Мария К.', 'Илья П.', 'Ольга С.', 'Артур Н.'].map((who, i) => ({ who, at: dago(i * 2 + 1), event: ['new_subscription', 'renewed_subscription', 'cancelled_subscription', 'new_subscription'][i], amount: 490, currency: 'RUB' })),
    rubrics: [{ slug: 'brew', title: 'Заваривание', emoji: '☕', n: 12 }, { slug: 'beans', title: 'Зерно', emoji: '🌱', n: 9 }, { slug: 'gear', title: 'Техника', emoji: '⚙️', n: 8 }, { slug: 'recipes', title: 'Рецепты', emoji: '📖', n: 8 }],
    posts: [{ id: 1, title: 'Воронка V60: пошаговый рецепт', rubric: 'brew', free: true, at: dago(2), views: 410 }, { id: 2, title: 'Как читать этикетку зерна', rubric: 'beans', free: false, at: dago(5), views: 280 }],
    questions: [{ who: 'Илья П.', at: ago(5), text: 'Какой помол для гейзерной кофеварки?' }, { who: 'Зоя Л.', at: dago(2), text: 'Можно ли хранить зерно в морозилке?' }] };

  /* ---------------- Trading (demo account only) ---------------- */
  const SYM = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'TONUSDT'], PR = [96000, 3600, 210, 2.3, 5.4];
  const closed = [...Array(12)].map((_, i) => { const s = i % 4, entry = PR[s] * (0.97 + r() * 0.04), exit = entry * (1 + (r() - 0.4) * 0.05), qty = 100 / entry;
    return { id: 400 + i, symbol: SYM[s], mode: 'demo', qty, cost: 100, entry, stop: entry * 0.97, take: null, opened_at: dago(i * 2 + 2), status: 'closed', exit, closed_at: dago(i * 2 + 1), pnl: (exit - entry) * qty, reason: exit > entry ? 'цель' : 'стоп', order_id: `d${i}`, strategy: 'dip', why_in: 'просадка к средней', peak: null }; });
  const pnlTotal = closed.reduce((a, x) => a + x.pnl, 0);
  let cum = 0;
  const trading = {
    settings: { mode: 'demo', symbols: SYM, perTrade: 100, maxOpen: 3, dailyLoss: 30, strategies: ['breakout', 'ma50', 'dip'] }, strategyNames: { breakout: 'Пробой', ma50: 'Средняя 50', dip: 'Покупка просадки' }, hasKeys: true,
    balance: { total: 1000 + pnlTotal, coins: [{ coin: 'USDT', qty: 820, usd: 820 }, { coin: 'BTC', qty: 0.0012, usd: 115 }, { coin: 'ETH', qty: 0.012, usd: 43 }, { coin: 'SOL', qty: 0.1, usd: 21 }] }, balanceError: null, lossToday: 0,
    open: [], closed, totals: { n: closed.length, pnl: pnlTotal, wins: closed.filter((x) => x.pnl > 0).length },
    forecasts: SYM.map((symbol, i) => ({ id: 30 + i, symbol, made_at: ago(2), candle_at: ago(2), price: PR[i], direction: ['up', 'flat', 'down', 'up', 'flat'][i], score: 0.6, due_at: ago(-22), result_price: null, change_pct: null, correct: null, prob_up: [0.62, 0.5, 0.41, 0.58, 0.49][i], samples: 120, avg_change: 0.4 })),
    accuracy: SYM.map((symbol) => ({ symbol, n: 40, hit: 22 + Math.floor(r() * 6) })),
    backtest: { at: dago(1), version: 1, rows: SYM.map((symbol) => { const st = () => ({ all: { n: 30, wins: 17, retPct: 12 + r() * 10, ddPct: 8 }, year: { n: 12, wins: 7, retPct: 4 + r() * 6, ddPct: 5 } });
      return { symbol, from: dago(900), yearFromT: dago(365), to: now, strat: { breakout: st(), ma50: st(), dip: st() }, holdAllPct: 80, holdYearPct: 20, forecastHitPct: 55, forecastHit: 22, forecastN: 40 }; }) },
    market: SYM.map((symbol, i) => { const p = PR[i]; const k = [...Array(42)].map((_, j) => { const o = p * (0.95 + r() * 0.1); return [now - (42 - j) * 4 * H, o, o * 1.01, o * 0.99, o * (0.995 + r() * 0.01)]; });
      return { symbol, price: p, avg50: p * 0.98, max20: p * 1.05, min10: p * 0.94, fc: { direction: ['up', 'flat', 'down', 'up', 'flat'][i], probUp: 0.55, samples: 120, avgChange: 0.3 }, rsi: 45 + i * 4, avg20: p * 0.99, dipAt: p * 0.95, k, vsAvgPct: 2, toMaxPct: -5, change24Pct: (r() - 0.5) * 6 }; }),
    nextCheck: ago(-0.5), bySymbol: SYM.slice(0, 4).map((symbol) => { const l = closed.filter((x) => x.symbol === symbol); return { symbol, n: l.length, pnl: l.reduce((a, x) => a + x.pnl, 0), wins: l.filter((x) => x.pnl > 0).length }; }),
    byStrategy: [{ strategy: 'dip', n: closed.length, pnl: pnlTotal, wins: closed.filter((x) => x.pnl > 0).length, lastOpen: dago(2) }],
    pnlSeries: [...closed].reverse().map((x) => [x.closed_at, (cum += x.pnl)]),
    balanceHistory: [...Array(60)].map((_, i) => [now - (60 - i) * DAY, 1000 + (i / 60) * pnlTotal + (r() - 0.5) * 6]),
    events: [{ at: ago(1), who: 'watch', text: 'Проверил рынок: сигналов нет' }, { at: ago(5), who: 'watch', text: 'ETH у средней, жду просадки' }], lastCheck: ago(0.5) };

  /* ---------------- Misc feeds ---------------- */
  const notif = { items: [
    { id: 'n1', kind: 'ask', title: 'Продажник ждёт решения', body: 'Скидка отелю «Причал»', url: '/#home?ask=950', tag: 'ask950', at: ago(0.7) },
    { id: 'n2', kind: 'lead', title: 'Новая заявка', body: 'Екатерина Мельник: подарочные наборы', url: '/#crm?deal=109', tag: 'lead109', at: ago(1.5) },
    { id: 'n3', kind: 'inbox', title: 'Ирина Соколова', body: 'Просит перенести дегустацию', url: '/#inbox?msg=1201', tag: 'i1201', at: ago(0.3) },
    { id: 'n4', kind: 'done', title: 'Аналитик закончил', body: 'Сводка по продажам готова', url: '/#team?proj=12', tag: 'p12', at: ago(2.9) },
    { id: 'n5', kind: 'done', title: 'Автор текстов закончил', body: '3 поста ждут одобрения', url: '/#marketing/threads', tag: 'p7', at: ago(6) },
  ] };
  const worklog = [
    ['Маркетинг', 'Пост про зимний раф', 'Маркетинг → Threads', 'на проверке'], ['Продажи', 'КП для коворкинга «Улей»', 'CRM, сделка «Улей»', 'сделано'], ['Сайт кофейни', 'Новые цены в магазине', 'example.com/zerno', 'выложено'],
    ['Маркетинг', 'Сценарий рилса «Слепой тест»', 'Шортс и рилсы', 'сделано'], ['Деньги', 'Сверка расходов за неделю', 'Финансы', 'сделано'], ['Аналитика', 'Сводка продаж за неделю', 'Telegram', 'сделано'],
    ['Маркетинг', 'Реклама «Кофе в офис»', 'Meta, кампания', 'выложено'], ['Продажи', 'Напоминания 4 заявкам', 'CRM', 'сделано'],
  ].map(([project, title, location, status], i) => ({ id: 70 + i, at: ago(1 + i * 5), project, title, location, status, run_id: 800 + i, source: 'session', updated_at: ago(1 + i * 5) }));
  const log = [
    ['run', 'Контент-мейкер начал: обложка к посту про зимние напитки'], ['inbox', 'Новое сообщение: Ирина Соколова (Telegram)'], ['run', 'Аналитик закончил: сводка по продажам'],
    ['cron', 'По расписанию: Посты на день'], ['inbox', 'Новое сообщение: Роман Белов (WhatsApp)'], ['mail', 'Почта проверена: 3 новых письма'], ['run', 'Продажник закончил: КП для коворкинга'],
    ['cron', 'По расписанию: Топ конкурентов за день'], ['telegram', 'Бот на связи'], ['system', 'Мейнфрейм запущен'],
  ].map(([kind, message], i) => ({ id: 3000 - i, kind, message, run_id: null, created_at: ago(0.1 + i * 0.9) }));
  const todos = { open: [{ id: 1, title: 'Заказать стаканы 300 мл', created_at: ago(20) }, { id: 2, title: 'Позвонить в сервис кофемашины', created_at: ago(30) }, { id: 3, title: 'Утвердить меню на праздники', created_at: ago(44) }],
    done: [{ id: 4, title: 'Оплатить аренду', created_at: dago(3), done_at: dago(1) }] };
  const sessions = { sessions: [{ id: 's1', device: 'Этот браузер', created_at: dago(3), expires_at: now + 27 * DAY, current: true }, { id: 's2', device: 'iPhone', created_at: dago(10), expires_at: now + 20 * DAY, current: false }] };

  // Chat history for every employee: a couple of finished runs.
  const timelines = {};
  for (const p of projects) {
    const [prompt, result] = lastBy[p.id];
    const t0 = p.last.started_at || ago(5);
    const runs = [
      { id: 700 + p.id, project_id: p.id, prompt: 'Привет! Что умеешь?', origin: 'ui', status: 'done', result: `Привет, ${OWNER}! ${p.description}. Напиши задачу обычными словами.`, started_at: t0 - 2 * DAY, finished_at: t0 - 2 * DAY + 30e3, events: [] },
      p.id === 4 ? { id: 900, project_id: 4, prompt: p.last.prompt, origin: 'ui', status: 'running', result: null, started_at: p.last.started_at, finished_at: null, events: [] }
        : { id: 800 + p.id, project_id: p.id, prompt, origin: p.id === 1 ? 'cron' : 'ui', status: 'done', result, started_at: t0, finished_at: p.last.finished_at, events: [] },
    ];
    timelines[p.id] = runs;
  }

  for (const a of home.asked) timelines[a.project_id].push({ id:a.id, project_id:a.project_id, prompt:'Подготовь решение', origin:'ui', status:'done', result:`${a.text}\n[[кнопки: ${a.choices.join(' | ')}]]`, started_at:a.at - 30000, finished_at:a.at, events:[] });
  return { v: 1, born: now, projects, team, state, home, crm, crmPosts, finance, tasks, inboxAll, history, chats, contacts, memory, mkt, social,
    sn_instagram, sn_threads, sn_telegram, sn_youtube, sn_ads, pipeline, meet, school, trading, notif, worklog, log, todos, sessions, timelines,
    wa: { state: 'open', qr: null, me: 'WhatsApp кофейни', error: null, at: ago(1), linked: true }, zalo: { state: 'close', qr: null, me: '', error: null, at: ago(1), linked: false, via: 'server' },
    web: { instagram: { at: ago(1), chats: 14 }, whatsapp: { at: ago(1), chats: 9, linked: true } }, outbox: [], seq: 5000 };
}
