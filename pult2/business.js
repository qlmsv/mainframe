import {
  s,
  d,
  mask,
  e,
  enc,
  find,
  fmt,
  amount,
  btn,
  row,
  avatar,
  tag,
  form,
  field,
  select,
  area,
  submit,
  fold,
  group,
  split,
  empty,
  go,
  guard,
  search,
  match,
  tabs,
  write,
  offline,
  notice,
} from './core.js';
import { marketingMetrics } from '../public/glass/marketing-metrics.js';
import { contactMatches, filterClients, movementKind, postTarget } from '../public/glass/context.js';
const wrap = (html) => '<div class="content scroll">' + html + '</div>';
const cols = (a, b) => '<div class="columns"><div>' + a + '</div><div>' + b + '</div></div>';
const text = (t) => `<p class="prose">${e(mask(t))}</p>`;
const dt = (t) =>
  t ? new Date(Number(t) - new Date(Number(t)).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
const stageOptions = () => d.crm.stageList.map((x) => [x.id, x.name]);
const fieldNum = (label, name, v) => field(label, name, v, 'type="number" step="any" min="0"');
const editStages = () =>
  fold(
    'Этапы продаж',
    d.crm.stageList
      .map((x) =>
        fold(
          x.name,
          form(
            field('Название', 'name', x.name, 'required') +
              (!x.system
                ? select(
                    'Группа',
                    'kind',
                    [
                      ['open', 'В работе'],
                      ['won', 'Успех'],
                      ['lost', 'Отказ'],
                    ],
                    x.kind,
                  )
                : '') +
              submit('Сохранить'),
            (v) => write('crm/stages/' + enc(x.id), v, 'PATCH'),
          ) +
            (!x.system
              ? btn(
                  'Удалить',
                  guard('Перенести сделки в «Заявки» и удалить этап?', () =>
                    write('crm/stages/' + enc(x.id) + '?to=new', {}, 'DELETE'),
                  ),
                  'danger',
                )
              : ''),
        ),
      )
      .join('') +
      form(
        field('Новый этап', 'name', '', 'required') +
          select('Вставить после', 'after', stageOptions()) +
          submit('Добавить этап', 'soft'),
        (v, f) => write('crm/stages', { ...v, kind: 'open' }, 'POST', () => f.reset()),
      ),
  );
function edit(c = {}) {
  const posts = (d.crmPosts?.posts || []).map((p) => [
    p.id,
    p.network + ' · ' + (p.topic || p.text?.slice(0, 45) || p.id),
  ]);
  if (c.post_id && !posts.some(([id]) => id === c.post_id))
    posts.push([c.post_id, 'Связанная публикация №' + c.post_id]);
  return form(
    field('Имя', 'name', c.name, 'required') +
      field('Компания', 'company', c.company) +
      field('Контакт', 'contact', c.contact) +
      fieldNum('Сумма', 'amount', c.amount) +
      field('Валюта', 'currency', c.currency || 'RUB', 'maxlength="3" required') +
      field('Источник', 'source', c.source) +
      select('Публикация', 'post_id', [['', 'Не указана'], ...posts], c.post_id) +
      submit(c.id ? 'Сохранить' : 'Создать сделку'),
    (v) => {
      const body = { ...v, amount: v.amount === '' ? null : Number(v.amount), post_id: v.post_id || null };
      return write(c.id ? 'crm/' + c.id : 'crm', body, 'POST', (r) => {
        if (!c.id) go(r.id ? 'crm?deal=' + r.id : 'crm');
      });
    },
  );
}
function deal(c, q) {
  const origin = q.get('originMsg'),
    linked = (d.inbox || []).filter((x) => contactMatches(x, c));
  const path = 'crm/' + c.id,
    stage = find(d.crm.stageList, c.stage);
  const messages = linked
    .sort((a, b) => Number(String(b.id) === origin) - Number(String(a.id) === origin))
    .map((i) => row(String(i.id) === origin ? 'Исходное сообщение' : i.name, i.text, 'inbox?msg=' + i.id))
    .join('');
  return (
    group(
      c.name,
      row(c.company || c.contact, c.contact, null, '', tag(amount(c.amount, c.currency))) +
        row('Источник', c.source, c.post_id ? 'marketing/content?post=' + c.post_id : null) +
        row('Создана', fmt(c.created_at)) +
        (stage?.kind === 'won' || c.stage === 'paid'
          ? empty('Указан этап оплаты. Связь с банковской операцией отсутствует.')
          : '') +
        form(
          select('Этап', 'stage', stageOptions(), c.stage) +
            field('Следующий шаг', 'next_step', c.next_step) +
            field('Дата контакта', 'next_at', dt(c.next_at), 'type="datetime-local"') +
            field('Причина отказа, если есть', 'why') +
            submit('Сохранить'),
          ({ why, ...v }) =>
            write(path, {
              ...v,
              next_at: v.next_at || null,
              ...(why.trim() ? { note: 'Причина отказа: ' + why } : {}),
            }),
        ) +
        fold(
          'Реквизиты сделки',
          edit(c) +
            btn(
              'Удалить сделку',
              guard('Удалить сделку вместе с заметками?', () => write(path, {}, 'DELETE', () => go('crm'))),
              'danger',
            ),
        ),
    ) +
    group('Переписка', messages || empty('В загруженных сообщениях нет точного совпадения по контакту')) +
    group(
      'Заметки',
      form(area('Новая заметка', 'text') + submit('Добавить', 'soft'), (v, f) =>
        write(path + '/note', v, 'POST', () => f.reset()),
      ) + (c.notes || []).map((n) => row(n.text, fmt(n.at))).join(''),
    )
  );
}
function crm(q) {
  if (!d.crm?.stageList) return empty('CRM недоступна');
  const stages = d.crm.stageList;
  const filters = { from: q.get('from'), to: q.get('to'), stage: q.get('stage'), sources: q.getAll('source') };
  const clients = filterClients(d.crm.clients, filters)
    .filter((c) => !filters.from || c.stage !== 'dup')
    .filter((c) => match('crm', c.name + ' ' + c.contact + ' ' + c.company));
  const line = (c) =>
    row(
      c.name,
      c.next_step || c.company,
      'crm?deal=' + c.id,
      avatar(c.name || '?', 'sand'),
      tag(find(stages, c.stage)?.name || c.stage),
    );
  const due = clients
    .filter(
      (c) => c.next_at && c.next_at < new Date().setHours(24, 0, 0, 0) && find(stages, c.stage)?.kind === 'open',
    )
    .sort((a, b) => a.next_at - b.next_at);
  const board = q.get('view') === 'board';
  const list =
    search('Клиент или компания', 'crm') +
    tabs(
      [
        ['list', 'Список'],
        ['board', 'Доска'],
      ],
      board ? 'board' : 'list',
      (id) => {
        const qp = new URLSearchParams(q);
        qp.set('view', id);
        qp.delete('deal');
        return 'crm?' + qp;
      },
    ) +
    (filters.from || filters.sources.length
      ? row(
          filters.sources.join(', ') || 'Все источники',
          fmt(+filters.from) + ' — ' + fmt(+filters.to - 1),
          'crm',
          tag('Сбросить'),
        )
      : '') +
    group('Кому написать сегодня', due.map(line).join('') || empty('Нет запланированных контактов')) +
    btn('Новая сделка', 'crm?edit=new', 'soft') +
    editStages();
  const c = find(clients, q.get('deal')) || find(d.crm.clients, q.get('deal'));
  if (board && !q.has('deal') && !q.has('edit'))
    return wrap(
      list +
        `<div class="board">${stages
          .map((x) =>
            group(
              x.name,
              clients
                .filter((c) => c.stage === x.id)
                .map(line)
                .join(''),
            ),
          )
          .join('')}</div>`,
    );
  return split(
    list + group('Все сделки', clients.map(line).join(''), tag(clients.length)),
    q.has('edit')
      ? group('Новая сделка', edit())
      : c
        ? deal(c, q)
        : q.has('deal')
          ? empty('Сделка недоступна')
          : '',
  );
}
const nets = [
  ['threads', 'Threads'],
  ['instagram', 'Instagram'],
  ['telegram', 'Telegram'],
  ['linkedin', 'LinkedIn'],
];
const waiting = (t) => String(t).startsWith('ждёт ');
const label = (t) => (waiting(t) ? 'На согласовании' : t);
const planEditor = (plan) =>
  fold(
    'Изменить план',
    form(
      field('Месяц', 'period', plan.period, 'type="month" required') +
        field('Валюта', 'currency', plan.currency || 'RUB', 'required maxlength="3"') +
        fieldNum('Расходы', 'spend', plan.targets?.spend) +
        fieldNum('Заявки', 'qualified', plan.targets?.qualified) +
        fieldNum('Выручка', 'revenue', plan.targets?.revenue) +
        field(
          'Источники через | или * для всех',
          'sources',
          Array.isArray(plan.sources) ? plan.sources.join('|') : '*',
        ) +
        field('ID целевых этапов через |', 'stages', plan.qualifiedStages?.join('|')) +
        select(
          'Расходы внесены полностью',
          'complete',
          [
            ['no', 'Нет'],
            ['yes', 'Да'],
          ],
          plan.expensesComplete ? 'yes' : 'no',
        ) +
        submit('Записать план'),
      (v) =>
        write(
          'mkt/plan',
          {
            period: v.period,
            currency: v.currency,
            targets: { spend: v.spend, qualified: v.qualified, revenue: v.revenue },
            allSources: v.sources === '*',
            sources: v.sources.split('|'),
            qualifiedStages: v.stages.split('|'),
            expensesComplete: v.complete === 'yes',
          },
          'PUT',
        ),
    ),
  );
function analytics(q) {
  const plan = d.state.dashboard?.marketingPlan || {};
  const period = q.get('period') || plan.period || new Date().toISOString().slice(0, 7);
  const [year, month] = period.split('-').map(Number);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return empty('Проверь период');
  const overview = d.mkt.overview;
  const from = (period === overview?.period && overview.from) || new Date(year, month - 1, 1).getTime();
  const to = (period === overview?.period && overview.to) || new Date(year, month, 1).getTime();
  const list = filterClients(d.crm?.clients || [], { from, to }).filter((c) => c.stage !== 'dup');
  const source = q.get('source');
  const sources = [...new Set(list.map((x) => x.source ?? ''))];
  const cohorts = sources
    .filter((k) => source === null || k === source)
    .map((k) =>
      row(
        k || 'Без источника',
        'Созданы в ' + period,
        'crm?from=' + from + '&to=' + to + '&source=' + enc(k),
        tag(list.filter((c) => (c.source ?? '') === k).length),
      ),
    )
    .join('');
  const selectors = form(
    field('Дата создания заявки', 'period', period, 'type="month" required') +
      select(
        'Источник',
        'source',
        [['*', 'Все'], ...sources.map((x) => [x, x || 'Без источника'])],
        source ?? '*',
      ) +
      submit('Показать'),
    (v) =>
      go('marketing/analytics?period=' + enc(v.period) + (v.source === '*' ? '' : '&source=' + enc(v.source))),
  );
  const spend =
    overview?.period === period
      ? (overview.groups || []).map((g) => row('Расходы ' + period, amount(g.amount, g.currency))).join('')
      : '';
  const ads = d.social?.ads;
  const facts = marketingMetrics(overview, plan, d.crm);
  return cols(
    group('Заявки', selectors + (d.crm ? cohorts || empty('Нет заявок') : empty('CRM недоступна'))) +
      group(
        'План · ' + (plan.period || 'не задан'),
        row('Целевые заявки по правилам плана', facts.active ? (facts.qualified ?? '—') : '—') +
          row('Бюджет', amount(plan.targets?.spend, plan.currency)) +
          row('Целевые заявки', plan.targets?.qualified ?? '—') +
          row('Выручка', amount(plan.targets?.revenue, plan.currency)) +
          planEditor(plan),
      ),
    social() +
      group('Фактические расходы', spend || empty('Нет данных за выбранный месяц')) +
      group(
        'Соцсети · ' + (d.social?.days || '—') + ' дн.',
        (d.social?.nets || [])
          .map((n) =>
            row(
              n.name,
              'Подписчики ' + (n.followers ?? '—') + ' · Просмотры ' + (n.views ?? '—'),
              nets.some(([k]) => k === n.id) ? 'marketing/' + n.id : null,
            ),
          )
          .join('') +
          (ads ? row('Реклама', 'Клики ' + (ads.clicks ?? '—') + ' · Показы ' + (ads.impressions ?? '—')) : ''),
      ),
  );
}
function post(p) {
  const path = 'mkt/posts/' + p.id;
  const patch = (status) => () => write(path, { status }, 'PATCH');
  const canEdit = !['вышел', 'отказ'].includes(p.status);
  const editor = form(area('Текст публикации', 'text', p.text) + submit('Сохранить правки'), (v) =>
    write(path, v, 'PATCH'),
  );
  const cover = p.image
    ? offline
      ? empty('Демо-обложка готова')
      : `<img class="cover" src="/api/mkt/posts/${enc(p.id)}/image" alt="Обложка">`
    : '';
  const ai = fold(
    'Обложка и проверка GPT',
    (p.image_state === 'busy'
      ? empty('Обложка создаётся')
      : form(field('Описание обложки', 'prompt', p.image_prompt) + submit('Создать обложку', 'soft'), (v) =>
          write(path + '/cover', v),
        )) +
      (p.image
        ? btn(
            'Убрать обложку',
            guard('Убрать обложку?', () => write(path + '/cover', {}, 'DELETE')),
          )
        : '') +
      (p.review_state === 'busy'
        ? empty('Идёт проверка')
        : btn('Проверить текст', () => write(path + '/review'), 'soft')) +
      text(
        p.review?.text || p.review?.summary || (typeof p.review === 'string' && p.review) || p.image_error || '',
      ),
  );
  const actions = waiting(p.status)
    ? btn('Одобрить', guard('Одобрить сохранённый текст?', patch('одобрен')), 'primary') +
      btn('Отклонить', guard('Отклонить пост?', patch('отказ')))
    : p.status === 'черновик'
      ? btn('На согласование', patch(offline ? 'ждёт Алекса' : 'ждёт Кая'), 'primary')
      : '';
  const stats = ['одобрен', 'вышел'].includes(p.status)
    ? fold(
        'Ссылка и результаты',
        form(
          field('Ссылка', 'url', p.url, 'type="url"') +
            fieldNum('Просмотры', 'views', p.views) +
            fieldNum('Реакции', 'reactions', p.reactions) +
            fieldNum('Заявки', 'leads', p.leads) +
            submit('Отметить выход и сохранить'),
          (v) => write(path, { ...v, status: 'вышел' }, 'PATCH'),
        ),
      )
    : '';
  return group(
    p.topic || 'Публикация',
    row(p.network, label(p.status) + ' · ' + p.day) +
      cover +
      text(p.text) +
      '<div class="actions">' +
      actions +
      '</div>' +
      (canEdit ? fold('Править', editor) + ai : '') +
      stats,
  );
}
function ideas(c, rivals) {
  const videos = c.videos || [];
  const add = fold(
    'Новая идея',
    form(
      field('Тема', 'title', '', 'required') + field('Первое предложение', 'hook') + submit('Добавить'),
      (v, f) => write('mkt/video', v, 'POST', () => f.reset()),
    ),
  );
  if (rivals)
    return group(
      'Конкуренты',
      (c.topWeek || c.top || [])
        .map((x) =>
          fold(
            x.title,
            text(x.source) +
              row('Просмотры', x.views ?? '—') +
              text(x.why) +
              (videos.some((y) => y.top_id === x.id)
                ? tag('Уже в банке')
                : btn('В банк идей', () => write('mkt/top/' + x.id + '/idea'), 'primary')),
          ),
        )
        .join(''),
    );
  return group(
    'Банк идей',
    add +
      videos
        .filter((v) => v.status !== 'отказ')
        .map((v) => {
          const path = 'mkt/video/' + v.id;
          return fold(
            v.title,
            text(v.hook) +
              text(v.points) +
              text(v.script) +
              form(select('Сеть', 'network', nets) + submit('Подготовить пост'), (x) =>
                write(path + '/post', x, 'POST', () => notice('Запрос принят. Проверь контент.')),
              ) +
              (v.script
                ? btn('К съёмке', 'marketing/shorts')
                : btn('Подготовить сценарий', () => write(path + '/script'), 'soft')) +
              btn(
                'Убрать',
                guard('Убрать идею?', () => write(path, { status: 'отказ' }, 'PATCH')),
              ),
          );
        })
        .join(''),
  );
}
function pipeline() {
  const p = d.pipeline;
  if (!p) return '';
  const next = { одобрена: ['идёт'], идёт: ['стоп'] };
  return group(
    'Конвейер',
    row(
      p.on ? 'Включён' : 'На паузе',
      '',
      null,
      '',
      btn(
        p.on ? 'Приостановить' : 'Включить',
        guard('Изменить режим конвейера?', () => write('pipeline', { on: !p.on }, 'PUT')),
        'soft',
      ),
    ) +
      (p.stages || [])
        .map((x) =>
          row(
            x.name || x.key,
            x.need || x.stuck?.join(', '),
            null,
            '',
            btn(
              'Запустить',
              guard('Запустить этап сейчас?', () => write('pipeline/' + enc(x.key) + '/run')),
            ),
          ),
        )
        .join('') +
      fold(
        'Кампании',
        (p.campaigns || [])
          .map(
            (x) =>
              row(x.title, label(x.status) + ' · ' + amount(x.budget, x.currency)) +
              text(x.text) +
              (waiting(x.status) ? ['одобрена', 'отказ'] : next[x.status] || [])
                .map((status) =>
                  btn(
                    e(status),
                    guard('Изменить статус кампании?', () => write('mkt/campaigns/' + x.id, { status }, 'PATCH')),
                    'soft',
                  ),
                )
                .join(''),
          )
          .join('') || empty(),
      ),
  );
}
function marketing(q, path) {
  const m = d.mkt;
  if (!m) return empty('Данные маркетинга недоступны');
  const c = m.content || {},
    posts = c.posts || [],
    tasks = m.tasks || [];
  const p =
      find(posts, q.get('post')) || find(c.waiting, q.get('post')) || find(m.overview?.launches, q.get('post')),
    t = find(tasks, q.get('task'));
  const sub = path.split('/')[1],
    net = p?.network || sub;
  const main = ['ideas', 'rivals'].includes(sub)
    ? 'ideas'
    : ['analytics', 'ads', 'growth', 'crm'].includes(sub)
      ? 'analytics'
      : p || ['content', 'shorts', 'video', ...nets.map((x) => x[0])].includes(sub)
        ? 'content'
        : 'overview';
  const head = tabs(
    [
      ['overview', 'Обзор'],
      ['ideas', 'Идеи'],
      ['content', 'Контент'],
      ['analytics', 'Аналитика'],
    ],
    main,
    (k) => (k === 'overview' ? 'marketing' : 'marketing/' + k),
  );
  const item = (x) => row(x.topic || x.text?.slice(0, 60), x.network + ' · ' + label(x.status), postTarget(x));
  if (q.has('post'))
    return split(
      group(
        'Публикации · ' + (net || ''),
        posts
          .filter((x) => x.network === net)
          .map(item)
          .join(''),
      ),
      p ? post(p) : empty('Публикации нет в загруженной выборке'),
    );
  if (q.has('task'))
    return wrap(
      t
        ? group(
            t.title,
            text(t.note) +
              form(
                field('Ответственный', 'owner', t.owner) +
                  select(
                    'Статус',
                    'status',
                    (m.cols || []).map((v) => [v, label(v)]),
                    t.status,
                  ) +
                  submit('Сохранить'),
                (v) => write('mkt/tasks/' + t.id, v, 'PATCH'),
              ),
          )
        : empty('Задача недоступна'),
    );
  if (main === 'analytics') return wrap(head + analytics(q));
  if (main === 'ideas')
    return wrap(
      head +
        tabs(
          [
            ['ideas', 'Банк идей'],
            ['rivals', 'Конкуренты'],
          ],
          sub,
          (k) => 'marketing/' + k,
        ) +
        ideas(c, sub === 'rivals'),
    );
  if (main === 'content') {
    const filter = tabs([['content', 'Все'], ...nets, ['shorts', 'Видео']], net, (k) => 'marketing/' + k);
    if (['shorts', 'video'].includes(sub))
      return wrap(
        head +
          filter +
          social() +
          group(
            'Шортсы и рилсы',
            (c.videos || [])
              .filter((x) => x.script && x.status !== 'отказ')
              .map((x) =>
                fold(
                  x.title,
                  text(x.script) +
                    tag(x.status) +
                    btn(
                      x.status === 'снять' ? 'Снято' : x.status === 'снято' ? 'Вернуть' : 'Снимать',
                      () =>
                        write(
                          'mkt/video/' + x.id,
                          { status: x.status === 'снять' ? 'снято' : x.status === 'снято' ? 'новая' : 'снять' },
                          'PATCH',
                        ),
                      'soft',
                    ),
                ),
              )
              .join(''),
          ),
      );
    const days = new Map();
    for (const x of posts.filter((x) => net === 'content' || net === x.network)) {
      if (!days.has(x.day)) days.set(x.day, []);
      days.get(x.day).push(x);
    }
    return wrap(
      head +
        filter +
        social() +
        ([...days.keys()]
          .sort()
          .reverse()
          .map((day) => group(day || 'Без даты', days.get(day).map(item).join('')))
          .join('') || empty('Нет публикаций')),
    );
  }
  return wrap(
    head +
      cols(
        group('На согласовании', (c.waiting || []).map(item).join('')) +
          group(
            'Задачи отдела',
            fold(
              'Новая задача',
              form(
                field('Задача', 'title', '', 'required') + field('Ответственный', 'owner') + submit('Создать'),
                (v, f) => write('mkt/tasks', { ...v, dept: 'head' }, 'POST', () => f.reset()),
              ),
            ) +
              tasks.map((x) => row(x.title, x.owner + ' · ' + label(x.status), 'marketing?task=' + x.id)).join(''),
          ),
        pipeline() +
          group(
            'Сводка отдела',
            (m.reports || []).map((r) => fold(r.author + ' · ' + fmt(r.at), text(r.text))).join(''),
          ),
      ),
  );
}
function finance(q, path) {
  const trade = path === 'finance/trading',
    t = d.trading,
    f = d.finance;
  const head =
    d.state.dashboard?.features?.trading !== false
      ? tabs(
          [
            ['finance', 'Движения'],
            ['finance/trading', 'Трейдинг'],
          ],
          path,
          (k) => k,
        )
      : '';
  if (trade) {
    if (!t) return wrap(head + empty('Трейдинг недоступен'));
    const positions = (a) =>
      (a || [])
        .map((x) =>
          row(x.symbol, fmt(x.opened_at) + ' · ' + x.status, null, '', tag(amount(x.pnl ?? x.cost, 'USD'))),
        )
        .join('');
    return wrap(
      head +
        cols(
          group(
            t.settings?.mode === 'demo' ? 'Демо-счёт' : 'Торговый счёт',
            row('Баланс', amount(t.balance?.total, 'USD')) + row('Итог', amount(t.totals?.pnl, 'USD')),
          ) +
            group('Открытые позиции', positions(t.open)) +
            group('Закрытые позиции', positions(t.closed)),
          group(
            'Стратегии',
            (t.byStrategy || [])
              .map((x) => row(t.strategyNames?.[x.strategy] || x.strategy, amount(x.pnl, 'USD')))
              .join(''),
          ) +
            group(
              'Прогнозы',
              (t.forecasts || [])
                .map((x) =>
                  row(
                    x.symbol,
                    fmt(x.made_at) +
                      ' · ' +
                      ({ up: 'рост', flat: 'без изменений', down: 'снижение' }[x.direction] || '—'),
                  ),
                )
                .join(''),
            ),
        ),
    );
  }
  if (!f?.items) return wrap(head + empty('Операции недоступны'));
  const kind = q.get('kind') || 'all',
    types = [
      ['in', 'Поступления'],
      ['out', 'Расходы'],
      ['other', 'Прочее'],
    ];
  const totals = types
    .map(([key, t]) => {
      const sums = new Map();
      for (const x of f.items.filter((x) => movementKind(x) === key && x.amount != null))
        sums.set(x.currency, (sums.get(x.currency) || 0) + Number(x.amount));
      return row(t, [...sums].map(([c, v]) => amount(v, c)).join(' · ') || 'Нет операций', 'finance?kind=' + key);
    })
    .join('');
  const rows = f.items
    .filter((x) => kind === 'all' || kind === movementKind(x))
    .map((x) =>
      row(x.merchant || x.category, fmt(x.at) + ' · ' + x.category, null, '', tag(amount(x.amount, x.currency))),
    )
    .join('');
  return wrap(
    head +
      cols(
        group(
          'Операции',
          tabs([['all', 'Все'], ...types], kind, (k) => 'finance?kind=' + k) +
            (rows || empty('В выборке нет таких операций')),
        ),
        group(
          'В загруженной выборке',
          text('Загружено ' + fmt(s.financeAt) + ' · до 300 операций. Обмены и переводы выделены отдельно.') +
            totals,
        ) +
          group(
            'Счета и кошельки',
            (f.balances || [])
              .map((x) => row(x.account, fmt(x.at), null, '', tag(amount(x.amount, x.currency))))
              .join(''),
          ) +
          group(
            'Списания по категориям',
            (f.categories || []).map((x) => row(x.category, amount(x.total, x.currency))).join(''),
          ),
      ),
  );
}
export const views = { crm, marketing, finance };

function social() {
  const n = d.details;
  if (!n) return '';
  const display = (x) => (x.money ? amount(x.v, n.currency) : (x.v ?? '—'));
  const stats = (n.stats || []).map((x) => row(x.label, x.cap, null, '', tag(display(x)))).join('');
  const trends = (n.charts || [])
    .map((chart) => {
      const series = chart.days || [],
        max = Math.max(1, ...series.map((x) => x.v));
      if (!series.length) return '';
      const values = series.map((x) => row(x.d, chart.money ? amount(x.v, n.currency) : x.v)).join('');
      const graph =
        chart.money && !s.money
          ? ''
          : `<div class="trend" aria-hidden="true">${series.map((x) => `<i style="height:${Math.max(1, Math.round((100 * x.v) / max))}%"></i>`).join('')}</div>`;
      return fold(chart.label, graph + values);
    })
    .join('');
  const top = (n.top?.items || []).map((x) => row(x.title, x.at, null, '', tag(display(x)))).join('');
  return group(n.name || 'Показатели', stats + trends + (top ? fold(n.top.label || 'Лучшие материалы', top) : ''));
}
