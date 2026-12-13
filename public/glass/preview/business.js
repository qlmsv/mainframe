import { contactMatches, filterClients, movementKind, postTarget } from '../context.js';
import { marketingMetrics } from '../marketing-metrics.js';
import {
  state,
  data,
  encode,
  I,
  member,
  byId,
  stamp,
  number,
  money,
  button,
  form,
  submit,
  field,
  textarea,
  select,
  avatar,
  pill,
  row,
  section,
  fold,
  split,
  tabs,
  page,
  columns,
  empty,
  prose,
  mutation,
  filterSearch,
  matches,
  navigate,
  isWaiting,
  showStatus,
  confirmAction,
  synthetic,
} from './core.js';
const numeric = (label, name, value) => field(label, name, value, 'type="number" min="0" step="any"');
const localTime = (ms) =>
  ms ? new Date(Number(ms) - new Date(Number(ms)).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
const stages = () =>
  data.crm?.stageList || Object.entries(data.crm?.stages || {}).map(([id, name]) => ({ id, name }));
const stageOptions = () => stages().map((s) => [s.id, s.name]);
function dealEditor(c = {}) {
  const posts = data.crmPosts?.posts || [];
  const options = [
    ['', 'Не указана'],
    ...posts.map((p) => [p.id, p.network + ' · ' + (p.topic || p.text?.slice(0, 45) || p.id)]),
  ];
  if (c.post_id && !posts.some((p) => p.id === c.post_id)) options.push([c.post_id, '№' + c.post_id]);
  return form(
    'deal-edit-' + (c.id || 'new'),
    field('Имя', 'name', c.name, 'required') +
      field('Компания', 'company', c.company) +
      field('Контакт', 'contact', c.contact) +
      numeric('Сумма', 'amount', c.amount) +
      field('Валюта', 'currency', c.currency || 'RUB', 'maxlength="3" required') +
      field('Источник', 'source', c.source) +
      select('Публикация', 'post_id', options, c.post_id) +
      submit(c.id ? 'Сохранить' : 'Создать сделку'),
    (v) =>
      mutation(
        c.id ? 'crm/' + c.id : 'crm',
        { ...v, amount: v.amount === '' ? null : Number(v.amount), post_id: v.post_id || null },
        'POST',
        (r) => {
          if (!c.id) {
            state.forms.delete('deal-edit-new');
            navigate(r.id ? 'crm?deal=' + r.id : 'crm');
          }
        },
      ),
  );
}
function stageEditor() {
  return fold(
    'Настроить этапы',
    stages()
      .map((s) =>
        fold(
          s.name,
          form(
            'stage-' + s.id,
            field('Название', 'name', s.name, 'required') +
              (!s.system
                ? select(
                    'Группа',
                    'kind',
                    [
                      ['open', 'В работе'],
                      ['won', 'Успех'],
                      ['lost', 'Отказ'],
                    ],
                    s.kind,
                  )
                : '') +
              submit('Сохранить'),
            (v) => mutation('crm/stages/' + encode(s.id), v, 'PATCH'),
          ) +
            (!s.system
              ? button(
                  'Удалить',
                  confirmAction('Перенести сделки в «Заявки» и удалить этап?', () =>
                    mutation('crm/stages/' + encode(s.id) + '?to=new', {}, 'DELETE'),
                  ),
                  'pv-danger',
                )
              : ''),
        ),
      )
      .join('') +
      form(
        'stage-new',
        field('Название этапа', 'name', '', 'required') +
          select('После этапа', 'after', stageOptions()) +
          submit('Добавить', 'pv-soft'),
        (v) => mutation('crm/stages', { ...v, kind: 'open' }, 'POST', () => state.forms.delete('stage-new')),
      ),
  );
}
function crm(q) {
  if (!data.crm) return page(empty('CRM недоступна'));
  const clients = data.crm.clients || [],
    stage = byId(stages(), q.get('stage'));
  const filtered = filterClients(clients, {
    from: q.get('from'),
    to: q.get('to'),
    sources: q.getAll('source'),
    stage: stage?.id,
  }).filter((c) => matches('crm', [c.name, c.company, c.contact].join(' ')));
  const line = (c) =>
    row(
      c.name,
      c.next_step || c.company,
      'crm?deal=' + c.id,
      avatar(c.name || '?', 'pv-sand'),
      pill(byId(stages(), c.stage)?.name || c.stage),
    );
  const due = filtered
    .filter(
      (c) => c.next_at && c.next_at < new Date().setHours(24, 0, 0, 0) && byId(stages(), c.stage)?.kind === 'open',
    )
    .sort((a, b) => a.next_at - b.next_at);
  const view = q.get('view') || 'list';
  const switches = tabs(
    [
      ['list', 'Список'],
      ['board', 'Доска'],
    ],
    view,
    (id) => {
      const next = new URLSearchParams(q);
      next.set('view', id);
      next.delete('deal');
      return 'crm?' + next;
    },
  );
  const filters = fold(
    'Фильтры',
    form(
      'crm-filter',
      select('Этап', 'stage', [['', 'Все'], ...stageOptions()], q.get('stage')) +
        select(
          'Источник',
          'source',
          [['*', 'Все'], ...new Set(clients.map((c) => c.source))].map((v) =>
            Array.isArray(v) ? v : [v, v || 'Без источника'],
          ),
          q.get('source') ?? '*',
        ) +
        submit('Показать', 'pv-soft'),
      (v) => {
        const next = new URLSearchParams(q);
        if (v.stage) next.set('stage', v.stage);
        else next.delete('stage');
        if (v.source === '*') next.delete('source');
        else next.set('source', v.source);
        navigate('crm?' + next);
      },
    ),
  );
  const list =
    filterSearch('crm', 'Клиент, компания, контакт') +
    switches +
    filters +
    section('Кому написать сегодня', due.map(line).join('') || empty('Нет назначенных контактов')) +
    (q.has('from') || q.has('source')
      ? row('Выборка из аналитики', q.getAll('source').join(', '), 'crm', pill('Сбросить'))
      : '') +
    button(I('plus', 17) + 'Новая сделка', 'crm?edit=new', 'pv-primary') +
    stageEditor();
  const c = byId(clients, q.get('deal'));
  if (q.get('edit') === 'new') return split(list, section('Новая сделка', dealEditor()));
  if (c) {
    const origin = q.get('originMsg'),
      messages = (data.inbox || [])
        .filter((i) => contactMatches(i, c))
        .sort((a, b) => Number(String(b.id) === origin) - Number(String(a.id) === origin));
    const stageEdit = form(
      'deal-stage-' + c.id,
      select('Этап', 'stage', stageOptions(), c.stage) +
        field('Следующий шаг', 'next_step', c.next_step) +
        field('Когда', 'next_at', localTime(c.next_at), 'type="datetime-local"') +
        field('Причина отказа, если есть', 'reason') +
        submit('Сохранить'),
      ({ reason, ...v }) =>
        mutation('crm/' + c.id, {
          ...v,
          next_at: v.next_at || null,
          ...(reason ? { note: 'Причина отказа: ' + reason } : {}),
        }),
    );
    const linked = messages
      .map((i) => row(String(i.id) === origin ? 'Исходное сообщение' : i.name, i.text, 'inbox?msg=' + i.id))
      .join('');
    const detail =
      section(
        c.name,
        row(c.company, c.contact, null, '', pill(money(c.amount, c.currency))) +
          row('Источник', c.source, c.post_id ? 'marketing/content?post=' + c.post_id : null) +
          row('Создана', stamp(c.created_at)) +
          stageEdit +
          (byId(stages(), c.stage)?.kind === 'won' || c.stage === 'paid'
            ? empty('Этап оплаты указан. Связь с банковской операцией отсутствует.')
            : '') +
          fold(
            'Реквизиты',
            dealEditor(c) +
              button(
                'Удалить сделку',
                confirmAction('Удалить сделку вместе с заметками?', () =>
                  mutation('crm/' + c.id, {}, 'DELETE', () => navigate('crm')),
                ),
                'pv-danger',
              ),
          ),
      ) +
      section('Переписка', linked || empty('Нет точного совпадения по контакту в загруженных сообщениях')) +
      section(
        'Заметки',
        form(
          'note-' + c.id,
          textarea('Новая заметка', 'text') + submit('Сохранить заметку', 'pv-soft'),
          (v) =>
            v.text.trim() &&
            mutation('crm/' + c.id + '/note', v, 'POST', () => state.forms.delete('note-' + c.id)),
        ) + (c.notes || []).map((n) => row(n.text, stamp(n.at))).join(''),
      );
    return split(list, detail);
  }
  if (q.has('deal')) return split(list, empty('Сделка недоступна'));
  if (view === 'board')
    return page(
      list +
        '<div class="pv-board">' +
        stages()
          .map((s) =>
            section(
              s.name,
              filtered
                .filter((c) => c.stage === s.id)
                .map(line)
                .join(''),
            ),
          )
          .join('') +
        '</div>',
    );
  return split(list + section('Все сделки', filtered.map(line).join(''), pill(filtered.length)), '');
}
const networks = [
  ['threads', 'Threads'],
  ['instagram', 'Instagram'],
  ['telegram', 'Telegram'],
  ['linkedin', 'LinkedIn'],
];
function planEditor(plan) {
  return fold(
    'Изменить план',
    form(
      'marketing-plan',
      field('Месяц', 'period', plan.period, 'type="month" required') +
        field('Валюта', 'currency', plan.currency || 'RUB', 'required maxlength="3"') +
        numeric('Расходы', 'spend', plan.targets?.spend) +
        numeric('Целевые заявки', 'qualified', plan.targets?.qualified) +
        numeric('Выручка', 'revenue', plan.targets?.revenue) +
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
        submit('Сохранить план'),
      (v) =>
        mutation(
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
}
function metrics(q) {
  const plan = data.state?.dashboard?.marketingPlan || {},
    overview = data.mkt?.overview;
  const period = q.get('period') || plan.period || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return empty('Неверный месяц');
  const [year, month] = period.split('-').map(Number);
  const from = (period === overview?.period && overview.from) || new Date(year, month - 1, 1).getTime(),
    to = (period === overview?.period && overview.to) || new Date(year, month, 1).getTime();
  const cohort = filterClients(data.crm?.clients || [], { from, to }).filter((c) => c.stage !== 'dup');
  const sources = [...new Set(cohort.map((c) => c.source || ''))];
  const source = q.get('source');
  const targets = marketingMetrics(overview, plan, data.crm);
  const filters = form(
    'analytics-filter',
    field('Месяц создания заявки', 'period', period, 'type="month" required') +
      select(
        'Источник',
        'source',
        [['*', 'Все'], ...sources.map((s) => [s, s || 'Без источника'])],
        source ?? '*',
      ) +
      submit('Применить', 'pv-soft'),
    (v) =>
      navigate(
        'marketing/analytics?period=' + encode(v.period) + (v.source === '*' ? '' : '&source=' + encode(v.source)),
      ),
  );
  const rows = sources
    .filter((s) => source === null || s === source)
    .map((s) =>
      row(
        s || 'Без источника',
        'Созданы в ' + period,
        'crm?from=' + from + '&to=' + to + '&source=' + encode(s),
        null,
        pill(cohort.filter((c) => (c.source || '') === s).length),
      ),
    )
    .join('');
  const fact =
    overview?.period === period
      ? (overview.groups || []).map((g) => row('Расходы', money(g.amount, g.currency))).join('')
      : '';
  return columns(
    section('Заявки по источникам', filters + (data.crm ? rows || empty('Нет заявок') : empty('CRM недоступна'))) +
      section(
        'План · ' + (plan.period || 'не задан'),
        row('Расходы', money(plan.targets?.spend, plan.currency)) +
          row('Целевые заявки', number(targets.active ? targets.qualified : null)) +
          row('Выручка', money(plan.targets?.revenue, plan.currency)) +
          planEditor(plan),
      ),
    section('Факт за месяц', fact || empty('Нет данных за выбранный месяц')) +
      socialMetrics() +
      section(
        'Данные и период',
        empty(
          'Переход в CRM использует дату создания заявки и точное значение источника. Поступления автоматически со сделками не связываются.',
        ),
      ),
  );
}
function socialMetrics() {
  const social = data.socialDetail;
  if (!social) return '';
  const value = (x) => (x.money ? money(x.v, social.currency) : number(x.v));
  const stats = (social.stats || []).map((x) => row(x.label, x.cap, null, '', pill(value(x)))).join('');
  const charts = (social.charts || [])
    .map((x) => {
      const days = x.days || [],
        max = Math.max(1, ...days.map((d) => d.v));
      return fold(
        x.label,
        (x.money && !state.showMoney
          ? ''
          : `<div class="pv-chart" aria-hidden="true">${days.map((d) => '<i style="height:' + Math.max(1, Math.round((d.v / max) * 100)) + '%"></i>').join('')}</div>`) +
          days.map((d) => row(d.d, x.money ? money(d.v, social.currency) : number(d.v))).join(''),
      );
    })
    .join('');
  return section(
    social.name || 'Показатели сети',
    stats +
      charts +
      ((social.top?.items || []).length
        ? fold(
            social.top.label || 'Лучшее',
            (social.top.items || []).map((x) => row(x.title, x.at, null, '', pill(value(x)))).join(''),
          )
        : ''),
  );
}
function publication(post) {
  const path = 'mkt/posts/' + post.id;
  const update = (status) => () => mutation(path, { status }, 'PATCH');
  const wait = data.mkt?.cols?.find(isWaiting) || 'ждёт Кая';
  const edits = fold(
    'Изменить текст',
    form(
      'post-' + post.id,
      textarea('Текст', 'text', post.text) + submit('Сохранить правки'),
      (v) => v.text.trim() && mutation(path, v, 'PATCH'),
    ),
  );
  const actions = isWaiting(post.status)
    ? button('Одобрить', confirmAction('Одобрить сохранённый текст?', update('одобрен')), 'pv-primary') +
      button('Отклонить', confirmAction('Отклонить публикацию?', update('отказ')))
    : post.status === 'черновик'
      ? button('На согласование', update(wait), 'pv-primary')
      : post.status === 'отказ'
        ? button('Вернуть на согласование', update(wait), 'pv-soft')
        : '';
  const images = post.image
    ? synthetic
      ? empty('Демо-обложка готова')
      : `<img class="pv-photo" alt="Обложка" src="/api/mkt/posts/${post.id}/image">`
    : '';
  const ai = fold(
    'Обложка и GPT',
    post.image_state === 'busy'
      ? empty('Обложка создаётся')
      : form(
          'cover-' + post.id,
          field('Описание обложки', 'prompt', post.image_prompt) + submit('Создать обложку', 'pv-soft'),
          (v) => mutation(path + '/cover', v),
        ) +
          (post.image
            ? button(
                'Убрать обложку',
                confirmAction('Убрать обложку?', () => mutation(path + '/cover', {}, 'DELETE')),
              )
            : '') +
          (post.review_state === 'busy'
            ? empty('Идёт проверка')
            : button('Проверить текст', () => mutation(path + '/review'), 'pv-soft')) +
          prose(
            typeof post.review === 'string'
              ? post.review
              : post.review?.text || post.review?.summary || post.image_error || '',
          ),
  );
  const results = ['одобрен', 'вышел'].includes(post.status)
    ? fold(
        'Отметить выход и результаты',
        form(
          'stats-' + post.id,
          field('Ссылка', 'url', post.url, 'type="url"') +
            numeric('Просмотры', 'views', post.views) +
            numeric('Реакции', 'reactions', post.reactions) +
            numeric('Заявки', 'leads', post.leads) +
            submit('Сохранить результат'),
          (v) => mutation(path, { ...v, status: 'вышел' }, 'PATCH'),
        ),
      )
    : '';
  return section(
    post.topic || 'Публикация',
    row(post.network, showStatus(post.status) + ' · ' + post.day) +
      images +
      prose(post.text) +
      '<div class="pv-actions">' +
      actions +
      '</div>' +
      edits +
      ai +
      results,
  );
}
function ideas(content, rivals = false) {
  const videos = content.videos || [];
  if (rivals)
    return section(
      'Конкуренты',
      (content.topWeek || content.top || [])
        .map((x) =>
          fold(
            x.title,
            row(x.source, x.views == null ? 'Нет данных' : number(x.views) + ' просмотров') +
              prose(x.why) +
              (videos.some((v) => v.top_id === x.id)
                ? pill('В банке идей')
                : button('В банк идей', () => mutation('mkt/top/' + x.id + '/idea'), 'pv-primary')),
          ),
        )
        .join(''),
    );
  return section(
    'Банк идей',
    fold(
      'Своя идея',
      form(
        'idea-new',
        field('Тема', 'title', '', 'required') + field('Первое предложение', 'hook') + submit('Добавить идею'),
        (v) => mutation('mkt/video', v, 'POST', () => state.forms.delete('idea-new')),
      ),
    ) +
      videos
        .filter((v) => v.status !== 'отказ')
        .map((v) =>
          fold(
            v.title,
            prose(v.hook) +
              prose(v.points) +
              prose(v.script) +
              form(
                'idea-post-' + v.id,
                select('Сеть', 'network', networks) + submit('Подготовить пост', 'pv-soft'),
                (x) => mutation('mkt/video/' + v.id + '/post', x),
              ) +
              (v.script
                ? button('К съёмке', 'marketing/shorts')
                : button('Подготовить сценарий', () => mutation('mkt/video/' + v.id + '/script'), 'pv-soft')) +
              button(
                'Убрать',
                confirmAction('Убрать идею?', () => mutation('mkt/video/' + v.id, { status: 'отказ' }, 'PATCH')),
              ),
          ),
        )
        .join(''),
  );
}
function pipeline() {
  const p = data.pipeline;
  if (!p) return empty('Данные конвейера недоступны');
  const stages = (p.stages || [])
    .map((x) =>
      row(
        x.name || x.key,
        x.need || x.stuck?.join(', '),
        null,
        '',
        button(
          'Запустить',
          confirmAction('Запустить этап сейчас?', () => mutation('pipeline/' + encode(x.key) + '/run')),
        ),
      ),
    )
    .join('');
  const campaigns = (p.campaigns || [])
    .map((x) =>
      fold(
        x.title,
        prose(x.text) +
          row(showStatus(x.status), money(x.budget, x.currency)) +
          (isWaiting(x.status)
            ? ['одобрена', 'отказ']
            : x.status === 'одобрена'
              ? ['идёт']
              : x.status === 'идёт'
                ? ['стоп']
                : []
          )
            .map((status) =>
              button(
                { одобрена: 'Одобрить', отказ: 'Отклонить', идёт: 'Отметить запуск', стоп: 'Остановить' }[status],
                confirmAction('Изменить статус кампании?', () =>
                  mutation('mkt/campaigns/' + x.id, { status }, 'PATCH'),
                ),
                'pv-soft',
              ),
            )
            .join(''),
      ),
    )
    .join('');
  return section(
    'Конвейер',
    row(
      p.on ? 'Включён' : 'На паузе',
      '',
      null,
      '',
      button(
        p.on ? 'Приостановить' : 'Включить',
        confirmAction('Изменить режим конвейера?', () => mutation('pipeline', { on: !p.on }, 'PUT')),
        'pv-soft',
      ),
    ) +
      stages +
      fold('Кампании', campaigns || empty()),
  );
}
function marketing(q, path) {
  const m = data.mkt;
  if (!m) return page(empty('Маркетинг недоступен'));
  const c = m.content || {},
    posts = c.posts || [],
    tasks = m.tasks || [];
  const post =
    byId(posts, q.get('post')) || byId(c.waiting, q.get('post')) || byId(m.overview?.launches, q.get('post'));
  const task = byId(tasks, q.get('task'));
  const sub = path.split('/')[1] || 'overview';
  const active =
    q.has('post') || ['content', 'threads', 'instagram', 'telegram', 'linkedin', 'shorts'].includes(sub)
      ? 'content'
      : ['ideas', 'rivals'].includes(sub)
        ? 'ideas'
        : sub === 'analytics'
          ? 'analytics'
          : 'overview';
  const main = tabs(
    [
      ['overview', 'Обзор'],
      ['ideas', 'Идеи'],
      ['content', 'Контент'],
      ['analytics', 'Аналитика'],
    ],
    active,
    (k) => (k === 'overview' ? 'marketing' : 'marketing/' + k),
  );
  const postLine = (p) =>
    row(
      p.topic || p.text?.slice(0, 80),
      p.network + ' · ' + showStatus(p.status),
      postTarget(p),
      avatar(p.network || 'П', 'pv-blue'),
    );
  if (q.has('post'))
    return split(
      section(
        'Публикации',
        posts
          .filter((p) => !post || p.network === post.network)
          .map(postLine)
          .join(''),
      ),
      post ? publication(post) : empty('Публикации нет в текущей выборке'),
    );
  if (q.has('task'))
    return page(
      task
        ? section(
            task.title,
            prose(task.note) +
              form(
                'mkt-task-' + task.id,
                field('Ответственный', 'owner', task.owner) +
                  select(
                    'Статус',
                    'status',
                    (m.cols || []).map((v) => [v, showStatus(v)]),
                    task.status,
                  ) +
                  submit('Сохранить'),
                (v) => mutation('mkt/tasks/' + task.id, v, 'PATCH'),
              ),
          )
        : empty('Задача недоступна'),
    );
  if (active === 'analytics') return page(main + metrics(q));
  if (active === 'ideas')
    return page(
      main +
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
  if (active === 'content') {
    const categories = tabs([['content', 'Все'], ...networks, ['shorts', 'Видео']], sub, (k) => 'marketing/' + k);
    if (sub === 'shorts')
      return page(
        main +
          categories +
          socialMetrics() +
          section(
            'Шортсы и рилсы',
            (c.videos || [])
              .filter((v) => v.script && v.status !== 'отказ')
              .map((v) =>
                fold(
                  v.title,
                  prose(v.script) +
                    pill(v.status) +
                    button(
                      v.status === 'снять' ? 'Снято' : v.status === 'снято' ? 'Вернуть' : 'Снимать',
                      () =>
                        mutation(
                          'mkt/video/' + v.id,
                          { status: v.status === 'снять' ? 'снято' : v.status === 'снято' ? 'новая' : 'снять' },
                          'PATCH',
                        ),
                      'pv-soft',
                    ),
                ),
              )
              .join(''),
          ),
      );
    const selected = posts.filter((p) => sub === 'content' || p.network === sub);
    const dates = [...new Set(selected.map((p) => p.day))].sort().reverse();
    return page(
      main +
        categories +
        socialMetrics() +
        (dates
          .map((day) =>
            section(
              day || 'Без даты',
              selected
                .filter((p) => p.day === day)
                .map(postLine)
                .join(''),
            ),
          )
          .join('') || empty('Нет публикаций')),
    );
  }
  return page(
    main +
      columns(
        section('На согласовании', (c.waiting || []).map(postLine).join('')) +
          section(
            'Задачи отдела',
            fold(
              'Добавить задачу',
              form(
                'mkt-task-new',
                field('Задача', 'title', '', 'required') + field('Ответственный', 'owner') + submit('Добавить'),
                (v) =>
                  mutation('mkt/tasks', { ...v, dept: 'head' }, 'POST', () => state.forms.delete('mkt-task-new')),
              ),
            ) +
              tasks
                .map((t) => row(t.title, t.owner + ' · ' + showStatus(t.status), 'marketing?task=' + t.id))
                .join(''),
          ),
        pipeline() +
          section(
            'Отчёты',
            (m.reports || []).map((r) => fold(r.author + ' · ' + stamp(r.at), prose(r.text))).join(''),
          ),
      ),
  );
}
function finance(q, path) {
  const trading = path === 'finance/trading';
  const header =
    data.state?.dashboard?.features?.trading === false
      ? ''
      : tabs(
          [
            ['finance', 'Доходы и расходы'],
            ['finance/trading', 'Трейдинг'],
          ],
          trading ? 'finance/trading' : 'finance',
          (k) => k,
        );
  if (trading) {
    const t = data.trading;
    if (!t) return page(header + empty('Трейдинг недоступен'));
    const positions = (rows) =>
      (rows || [])
        .map((x) =>
          row(x.symbol, stamp(x.opened_at || x.closed_at), null, '', pill(money(x.pnl ?? x.cost, 'USD'))),
        )
        .join('');
    return page(
      header +
        columns(
          section(
            t.settings?.mode === 'demo' ? 'Демо-счёт' : 'Торговый счёт',
            row('Баланс', money(t.balance?.total, 'USD')) + row('Итог', money(t.totals?.pnl, 'USD')),
          ) +
            section('Открытые позиции', positions(t.open)) +
            section('Закрытые позиции', positions(t.closed)),
          section(
            'Стратегии',
            (t.byStrategy || [])
              .map((x) => row(t.strategyNames?.[x.strategy] || x.strategy, money(x.pnl, 'USD')))
              .join(''),
          ) +
            section(
              'Прогнозы',
              (t.forecasts || [])
                .map((x) =>
                  row(
                    x.symbol,
                    stamp(x.made_at) +
                      ' · ' +
                      ({ up: 'Рост', down: 'Снижение', flat: 'Без изменений' }[x.direction] || '—'),
                  ),
                )
                .join(''),
            ),
        ),
    );
  }
  const f = data.finance;
  if (!f?.items) return page(header + empty('Операции недоступны'));
  const kind = q.get('kind') || 'all',
    labels = [
      ['in', 'Поступления'],
      ['out', 'Расходы'],
      ['other', 'Переводы и обмены'],
    ];
  const totals = labels
    .map(([type, label]) => {
      const currencies = new Map();
      for (const i of f.items.filter((x) => movementKind(x) === type && x.amount != null))
        currencies.set(i.currency, (currencies.get(i.currency) || 0) + Number(i.amount));
      return row(
        label,
        [...currencies].map(([c, v]) => money(v, c)).join(' · ') || 'Нет операций',
        'finance?kind=' + type,
      );
    })
    .join('');
  const list = f.items.filter((i) => kind === 'all' || movementKind(i) === kind);
  return page(
    header +
      columns(
        section(
          'Операции',
          tabs([['all', 'Все'], ...labels], kind, (k) => 'finance?kind=' + k) +
            (list
              .map((i) =>
                row(
                  i.merchant || i.category,
                  stamp(i.at) + ' · ' + i.category,
                  null,
                  '',
                  pill(money(i.amount, i.currency)),
                ),
              )
              .join('') || empty('Таких операций в выборке нет')),
        ),
        section(
          'Загруженная выборка',
          empty('Обновлено ' + stamp(state.financeAt) + ' · до 300 операций. Валюты считаются отдельно.') + totals,
        ) +
          section(
            'Счета и кошельки',
            (f.balances || [])
              .map((b) => row(b.account, stamp(b.at), null, '', pill(money(b.amount, b.currency))))
              .join(''),
          ) +
          section(
            'Списания по категориям',
            (f.categories || []).map((x) => row(x.category, money(x.total, x.currency))).join(''),
          ),
      ),
  );
}
export const business = { crm, marketing, finance };
export function searchAll() {
  const word = state.filters.global?.trim();
  const sections = [
    ['Сегодня', 'home'],
    ['Входящие', 'inbox'],
    ['Чаты', 'chat'],
    ['Продажи', 'crm'],
    ['Маркетинг', 'marketing'],
    ['Банк идей', 'marketing/ideas'],
    ['Контент', 'marketing/content'],
    ['Аналитика', 'marketing/analytics'],
    ['Деньги', 'finance'],
    ['Трейдинг', 'finance/trading'],
    ['Команда', 'team'],
    ['Расписание', 'team/schedule'],
    ['Собрания', 'team/meet'],
    ['Память', 'memory'],
    ['Система', 'system'],
    ['Профиль', 'profile'],
  ];
  const options = [
    ...sections
      .filter(
        ([, k]) =>
          data.state?.dashboard?.features?.[k.split('/')[0]] !== false &&
          (k !== 'finance/trading' || data.state?.dashboard?.features?.trading !== false),
      )
      .map(([t, k]) => [t, 'Раздел', k]),
    ...(data.projects || [])
      .filter((p) => !data.team?.[p.id]?.archived)
      .map((p) => [member(p), 'Переписка', 'chat?proj=' + p.id]),
    ...(data.crm?.clients || []).map((c) => [c.name, c.company || c.contact, 'crm?deal=' + c.id]),
    ...(data.mkt?.content?.posts || []).map((p) => [p.topic, p.network, postTarget(p)]),
  ];
  return page(
    filterSearch('global', 'Раздел, сотрудник, сделка или публикация') +
      (word
        ? section(
            'Результаты',
            options
              .filter(([t, sub]) => matches('global', t + ' ' + sub))
              .slice(0, 25)
              .map(([t, sub, url]) => row(t, sub, url))
              .join('') || empty('Совпадений нет'),
          ) + row('Искать в памяти и истории', word, 'memory?q=' + encode(word))
        : ''),
  );
}
