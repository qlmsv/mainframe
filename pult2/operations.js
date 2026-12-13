import {
  s,
  d,
  mask,
  e,
  enc,
  I,
  person,
  fmt,
  find,
  avatar,
  row,
  btn,
  form,
  field,
  area,
  select,
  submit,
  search,
  match,
  empty,
  split,
  group,
  tabs,
  fold,
  write,
  guard,
  go,
  redraw,
  offline,
  request,
  notice,
} from './core.js';
import { preferences, login } from './profile.js';
const wrap = (body) => '<div class="content scroll">' + body + '</div>';
const text = (value) => '<p class="prose">' + e(mask(value)) + '</p>';
const active = () => (d.projects || []).filter((p) => !d.team?.[p.id]?.archived);
const yn = [
  ['1', 'Включено'],
  ['0', 'Отключено'],
];
const remove = (path, prompt, done) =>
  btn(
    'Удалить',
    guard(prompt, () => write(path, {}, 'DELETE', done)),
    'danger',
  );
function profileForm(p = {}) {
  const info = d.team?.[p.id] || {};
  return form(
    field('Имя', 'nick', info.nick || p.name, 'required maxlength="40"') +
      field('Роль', 'role', info.role, 'maxlength="40"') +
      field('Обязанности', 'job', info.job, 'maxlength="120"') +
      (!p.is_default
        ? select(
            'Тип',
            'kind',
            [
              ['agent', 'Сотрудник'],
              ['project', 'Проект'],
            ],
            info.kind,
          ) +
          field('Отдел', 'place', info.place || 'other') +
          field('Папка', 'cwd', p.cwd)
        : '') +
      area('Инструкции', 'description', p.description) +
      submit(p.id ? 'Сохранить профиль' : 'Добавить'),
    async ({ cwd, description, ...meta }) => {
      if (s.busy.has('person')) return;
      s.busy.add('person');
      let id = p.id;
      try {
        if (!id)
          id = (await request('/api/projects', 'POST', { name: meta.nick, description, ...(cwd ? { cwd } : {}) }))
            .id;
        else if (description !== p.description || (cwd && cwd !== p.cwd))
          await request('/api/projects/' + id, 'PATCH', { description, ...(cwd ? { cwd } : {}) });
        await request('/api/team/' + id, 'POST', meta);
        if (!p.id) go('team?member=' + id);
        else await s.refresh();
      } catch (err) {
        if (id && !p.id) {
          go('team?member=' + id);
          notice('Создан профиль. Проверь его настройки.');
        } else notice(err.message);
      } finally {
        s.busy.delete('person');
      }
    },
  );
}
function schedule(x = {}) {
  const path = 'tasks' + (x.id ? '/' + x.id : '');
  return (
    form(
      field('Название', 'name', x.name, 'required') +
        select(
          'Исполнитель',
          'project_id',
          active().map((p) => [p.id, person(p)]),
          x.project_id,
        ) +
        field('Расписание cron', 'cron', x.cron || '0 9 * * *', 'required') +
        area('Поручение', 'prompt', x.prompt) +
        select('Состояние', 'enabled', yn, x.enabled ? 1 : 0) +
        submit('Сохранить'),
      async (v, f) => {
        await request('/api/tasks/validate', 'POST', { cron: v.cron });
        return write(
          path,
          { ...v, enabled: Number(v.enabled), project_id: Number(v.project_id) },
          x.id ? 'PATCH' : 'POST',
          () => {
            if (!x.id) f.reset();
          },
        );
      },
    ) +
    (x.id
      ? btn(
          'Запустить сейчас',
          guard('Запустить задачу один раз?', () => write(path + '/run')),
          'soft',
        ) + remove(path, 'Удалить задачу из расписания?')
      : '')
  );
}
function meetings(q) {
  const place = q.get('place') || '',
    m = place ? d.meet?.places?.[place] : d.meet;
  if (!m) return empty('Собрание недоступно');
  const header = tabs(
    [['', 'Руководители'], ...Object.entries(d.meet.places || {}).map(([key, x]) => [key, x.title])],
    place,
    (k) => 'team/meet?place=' + enc(k),
  );
  const live = m.current;
  const thread = (x) => (x.msgs || []).map((msg) => row(msg.author, fmt(msg.at)) + text(msg.text)).join('');
  const agenda =
    (m.agenda || []).map((a) => row(a)).join('') + text((m.people || []).map((p) => p.name).join(' · '));
  const body = live
    ? thread(live) +
      form(area('Реплика', 'text') + submit('Отправить'), (v, f) =>
        write('meetings/' + live.id + '/say', v, 'POST', () => f.reset()),
      ) +
      btn(
        'Подвести итог',
        guard('Завершить собрание?', () => write('meetings/' + live.id + '/close')),
        'soft',
      )
    : agenda +
      form(field('Дополнить повестку', 'extra') + submit('Начать собрание'), (v) =>
        write('meetings', { ...v, place }),
      );
  return (
    header +
    group(live ? 'Идёт собрание' : 'Повестка', body) +
    group(
      'История',
      (m.recent || [])
        .map((x) =>
          fold(
            fmt(x.started_at || x.finished_at),
            text(x.summary) + (x.tasks || []).map((t) => row(t.title, t.owner)).join('') + thread(x),
          ),
        )
        .join(''),
    )
  );
}
function team(q, path) {
  const section = tabs(
    [
      ['team', 'Команда'],
      ['team/schedule', 'Расписание'],
      ['team/meet', 'Собрания'],
    ],
    path,
    (k) => k,
  );
  if (path === 'team/meet') return wrap(section + meetings(q));
  if (path === 'team/schedule')
    return wrap(
      section +
        group(
          'По расписанию',
          fold('Добавить задачу', schedule()) +
            (d.tasks || [])
              .map((x) =>
                fold(
                  x.name + ' · ' + (x.enabled ? fmt(x.next_run) : 'Пауза'),
                  row('Последний запуск', fmt(x.last_run_at)) + schedule(x),
                ),
              )
              .join(''),
        ),
    );
  const members = active().filter((p) => match('member', person(p) + ' ' + (d.team?.[p.id]?.role || '')));
  const groups = new Map();
  for (const p of members) {
    const info = d.team?.[p.id],
      key =
        info?.kind === 'project'
          ? 'Проекты'
          : { crm: 'Продажи', finance: 'Финансы', marketing: 'Маркетинг' }[info?.place] || 'Сотрудники';
    if (!groups.has(key)) groups.set(key, []);
    groups
      .get(key)
      .push(
        row(
          person(p),
          p.running ? 'В работе' : info?.role || p.description,
          'team?member=' + p.id,
          avatar(person(p)),
        ),
      );
  }
  const archive = (d.projects || [])
    .filter((p) => d.team?.[p.id]?.archived)
    .map(
      (p) =>
        row(person(p)) +
        btn('Вернуть', () => write('team/' + p.id, { archived: false }), 'soft') +
        remove('projects/' + p.id, 'Навсегда удалить сотрудника и историю?'),
    )
    .join('');
  const list =
    section +
    search('Найти сотрудника', 'member') +
    btn('Добавить', 'team?edit=new', 'soft') +
    [...groups].map(([name, lines]) => group(name, lines.join(''))).join('') +
    (archive ? fold('Архив', archive) : '') +
    fold(
      'Недавняя работа',
      (d.worklog || []).map((x) => row(x.title, x.project + ' · ' + fmt(x.at))).join('') || empty(),
    );
  const p = find(d.projects, q.get('member')),
    meta = d.team?.[p?.id];
  const profile = p
    ? group(
        person(p),
        text(meta?.job || p.description) +
          btn('Написать', 'chat?proj=' + p.id, 'primary') +
          fold(
            'Настройки профиля',
            profileForm(p) +
              (!p.is_default
                ? btn(
                    'В архив',
                    guard('Сохранить историю и убрать из команды?', () =>
                      write('team/' + p.id, { archived: true }, 'POST', () => go('team')),
                    ),
                  )
                : ''),
          ),
      )
    : q.has('member')
      ? empty('Сотрудник недоступен')
      : '';
  return split(list, q.has('edit') ? group('Новый сотрудник', profileForm()) : profile);
}
function memory(q) {
  const m = d.memory;
  if (!m) return empty('Память недоступна');
  const type = q.get('type') || 'all';
  const box = form(field('Поиск по истории', 'q', q.get('q'), 'required maxlength="150"') + submit('Найти'), (v) =>
    go('memory?q=' + enc(v.q.trim())),
  );
  const results = q.has('q')
    ? group(
        'Найдено',
        (d.results || [])
          .filter((x) => x.kind !== 'school' && !/^school:/.test(x.ref))
          .map((x) => {
            const direct = /^(inbox|crm):(\d+)$/.exec(x.ref);
            const link = direct
              ? (direct[1] === 'crm' ? 'crm?deal=' : 'inbox?msg=') + direct[2]
              : 'memory?q=' + enc(q.get('q')) + '&ref=' + enc(x.ref);
            return row(x.title || x.who, x.snip, link);
          })
          .join('') || empty('Совпадений нет'),
      )
    : '';
  const review = (m.pending || [])
    .map((n) => {
      const path = 'memory/pending/' + enc(offline ? n.name : n.file || n.name);
      return fold(
        n.title || n.name,
        text(n.body) +
          text(n.replaces?.length ? 'Заменит ' + n.replaces.join(', ') : '') +
          btn(
            'Принять',
            guard('Добавить предложение в память?', () => write(path + '/approve')),
            'soft',
          ) +
          btn(
            'Отклонить',
            guard('Отклонить предложение?', () => write(path, {}, 'DELETE')),
          ),
      );
    })
    .join('');
  const list =
    box +
    results +
    (review ? group('На проверке', review) : '') +
    tabs(
      [['all', 'Все'], ...new Set(m.notes.map((x) => x.type))].map((x) =>
        Array.isArray(x) ? x : [x, m.types?.[x]?.name || m.types?.[x] || x],
      ),
      type,
      (k) => 'memory?type=' + enc(k),
    ) +
    m.notes
      .filter((n) => type === 'all' || n.type === type)
      .map((n) => row(n.title, n.description, 'memory?note=' + enc(n.name), I('doc')))
      .join('');
  const n = m.notes.find((x) => x.name === q.get('note')),
    doc = q.has('ref') ? d.doc : n;
  return split(
    list,
    doc
      ? group(
          doc.title || doc.name,
          text(doc.text || doc.body) +
            (n ? remove('memory/' + enc(n.name), 'Удалить заметку из памяти?', () => go('memory')) : ''),
        )
      : q.has('note') || q.has('ref')
        ? empty('Материал недоступен')
        : '',
  );
}
function channels() {
  return [
    ['wa', 'whatsapp', 'WhatsApp'],
    ['zalo', 'zalo', 'Zalo'],
  ]
    .filter(([id]) => d[id])
    .map(([key, path, name]) => {
      const x = d[key],
        linked = x.linked || x.state === 'open';
      const qr = /^data:image\/png;base64,/.test(x.qr) ? `<img class="cover" alt="QR" src="${e(x.qr)}">` : '';
      return (
        row(name, x.error || x.me || x.state) +
        qr +
        (offline
          ? empty('Подключения отключены в демо')
          : btn(
              linked ? 'Отвязать' : 'Подключить',
              guard('Изменить подключение ' + name + '?', () => write(path + (linked ? '/unlink' : '/link'))),
              'soft',
            ))
      );
    })
    .join('');
}
function system() {
  const st = d.state;
  if (!st) return empty('Состояние неизвестно');
  const issues = [
    st.authError,
    st.gpt?.error,
    st.telegram?.error,
    st.mail?.error,
    d.wa?.error,
    d.zalo?.error,
    st.paused ? 'Задания на паузе' : '',
  ].filter(Boolean);
  const uncertain = (d.outbox || [])
    .map(
      (x) =>
        row(x.target || x.channel, fmt(x.created_at)) +
        [true, false]
          .map((delivered) =>
            btn(
              delivered ? 'Ушло' : 'Не ушло',
              guard('Подтвердить статус после проверки исходящих?', () =>
                write('outbox/' + x.id + '/reconcile', { delivered }),
              ),
            ),
          )
          .join(''),
    )
    .join('');
  const problems = group(
    'Нужна проверка',
    issues.map((x) => row(String(x))).join('') +
      (uncertain ? text('Доставка не подтверждена. Сверь с исходящими.') + uncertain : '') ||
      empty(s.errors.outbox ? 'Статусы отправок недоступны' : 'В загруженных данных сбоев нет'),
  );
  const b = d.birthdays,
    g = st.gpt;
  const birthdays = b
    ? fold(
        'Поздравления',
        offline
          ? empty('Настройка доступна в рабочем приложении')
          : form(
              select('Состояние', 'on', yn, b.on ? 1 : 0) +
                field('Время', 'time', b.time, 'type="time" required') +
                select(
                  'Режим',
                  'mode',
                  [
                    ['approve', 'С подтверждением'],
                    ['auto', 'Автоматически'],
                  ],
                  b.mode,
                ) +
                submit('Сохранить'),
              (v) => write('birthdays', { ...v, on: v.on === '1' }),
            ) +
              (b.upcoming || []).map((x) => row(x.name, x.date)).join('') +
              form(field('Не поздравлять', 'q', '', 'required') + submit('Добавить исключение'), (v) =>
                write('birthdays/exclude', v),
              ) +
              (b.exclude || [])
                .map((x) =>
                  row(
                    x.name,
                    '',
                    null,
                    '',
                    btn('Вернуть', () => write('birthdays/exclude/' + x.id, {}, 'DELETE')),
                  ),
                )
                .join(''),
      )
    : '';
  const gpt = g
    ? fold(
        'GPT',
        row(g.connected ? 'Подключён' : 'Не подключён', g.model || g.via) +
          (offline
            ? empty('Подключение имитируется')
            : g.login
              ? text(g.login.url) + text(g.login.code)
              : btn(
                  g.connected ? 'Отключить' : 'Подключить',
                  guard('Изменить подключение GPT?', () => write('gpt/' + (g.connected ? 'logout' : 'login'))),
                )),
      )
    : '';
  return wrap(
    problems +
      group(
        'Управление',
        fold(
          'Подключения',
          row('Telegram', st.telegram?.client || '—') +
            row('Почта', st.mail?.state || st.mail?.error || '—') +
            channels(),
        ) +
          gpt +
          birthdays +
          fold(
            'Режим СДВГ',
            btn(st.adhd?.on ? 'Отключить' : 'Включить', () => write('adhd', { on: !st.adhd?.on }), 'soft'),
          ) +
          fold(
            'Задания',
            st.paused
              ? btn('Возобновить', () => write('resume'))
              : btn(
                  'Остановить все задания',
                  guard('Остановить все активные задания?', () => write('stop-all')),
                  'danger',
                ),
          ) +
          fold('Журнал', (d.log || []).map((x) => row(x.message, fmt(x.created_at))).join('') || empty()) +
          row('Устройства и уведомления', 'Профиль', 'profile'),
      ),
  );
}
export const extra = { team, memory, system, profile: preferences };
export function init(paths, needs) {
  Object.assign(paths, {
    worklog: 'worklog',
    tasks: 'tasks',
    memory: 'memory',
    outbox: 'outbox/uncertain',
    sessions: 'sessions',
    birthdays: 'birthdays',
    wa: 'whatsapp/status',
    zalo: 'zalo/status',
    web: 'webchats/status',
    log: 'log',
    chats: 'chats',
    push: 'push/status',
  });
  Object.assign(needs, {
    team: ['worklog', 'tasks', 'meet'],
    memory: ['memory'],
    system: ['outbox', 'log', 'birthdays', 'wa', 'zalo', 'web'],
    profile: ['sessions'],
  });
  needs.inbox.push('chats');
  s.prepare = async ({ key, q }, get, next) => {
    if (key === 'profile' && !offline && navigator.serviceWorker) {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
      next.push = await get('push', 'push/status?endpoint=' + enc(sub?.endpoint || ''));
    }
    if (key === 'memory') {
      if (q.get('q')) next.results = await get('results', 'recall?q=' + enc(q.get('q')));
      if (q.get('ref') && !q.get('ref').startsWith('school:'))
        next.doc = await get('doc', 'recall/open?ref=' + enc(q.get('ref')));
      else next.doc = null;
    }
  };
  s.login = login;
  s.summary = () =>
    fold(
      'Сводка бизнеса',
      (d.crm
        ? row(
            'Открытые сделки',
            d.crm.clients.filter((c) => find(d.crm.stageList, c.stage)?.kind === 'open').length,
            'crm',
          )
        : '') +
        (d.mkt
          ? row('Публикации на согласовании', d.mkt.content?.waiting?.length ?? '—', 'marketing/content')
          : '') +
        row('Активные задания', d.home?.running?.length ?? '—', 'team'),
    );
  s.inboxTools = () =>
    fold(
      'Управление входящими',
      btn(s.filters.promo ? 'Скрыть рассылки' : 'Показать рассылки', () => {
        s.filters.promo = !s.filters.promo;
        redraw();
      }) +
        btn('Прочитать все', () => write('inbox/read', { all: true })) +
        row('Подключения', 'WhatsApp и Zalo', 'system') +
        fold(
          'Игнорируемые чаты',
          [...(d.chats?.ignored || []), ...(d.chats?.recent || [])]
            .map((x) =>
              row(
                x.name,
                x.source,
                null,
                '',
                btn(
                  x.ignored ? 'Вернуть' : 'Игнорировать',
                  guard('Изменить обработку чата?', () =>
                    write('chats/ignore', { chat_id: x.chat_id, on: !x.ignored }),
                  ),
                ),
              ),
            )
            .join('') || empty(),
        ),
    );
}
