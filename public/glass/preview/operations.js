import {
  $,
  state,
  data,
  request,
  synthetic,
  esc,
  encode,
  byId,
  member,
  stamp,
  button,
  form,
  submit,
  field,
  textarea,
  select,
  avatar,
  row,
  section,
  fold,
  split,
  tabs,
  page,
  prose,
  empty,
  mutation,
  confirmAction,
  filterSearch,
  matches,
  navigate,
  notice,
  render,
  resetActions,
} from './core.js';
const enabled = [
  ['1', 'Включено'],
  ['0', 'Отключено'],
];
const activeMembers = () => (data.projects || []).filter((p) => !data.team?.[p.id]?.archived);
function memberForm(p = {}) {
  const meta = data.team?.[p.id] || {};
  return form(
    'member-' + (p.id || 'new'),
    field('Имя', 'nick', meta.nick || p.name, 'required maxlength="40"') +
      field('Роль', 'role', meta.role, 'maxlength="40"') +
      field('Обязанности', 'job', meta.job, 'maxlength="120"') +
      (!p.is_default
        ? select(
            'Тип',
            'kind',
            [
              ['agent', 'Сотрудник'],
              ['project', 'Проект'],
            ],
            meta.kind || 'agent',
          ) +
          select(
            'Отдел',
            'place',
            [
              ['other', 'Другой'],
              ['marketing', 'Маркетинг'],
              ['crm', 'Продажи'],
              ['finance', 'Деньги'],
            ],
            meta.place || 'other',
          ) +
          field('Рабочая папка', 'cwd', p.cwd)
        : '') +
      textarea('Инструкции', 'description', p.description) +
      submit('Сохранить'),
    async (v) => {
      if (state.pending.has('member')) return;
      state.pending.add('member');
      let id = p.id;
      try {
        const { description, cwd, ...body } = v;
        if (!id)
          id = (
            await request('/api/projects', {
              method: 'POST',
              body: { name: body.nick, description, ...(cwd ? { cwd } : {}) },
            })
          ).id;
        else
          await request('/api/projects/' + id, {
            method: 'PATCH',
            body: { description, ...(cwd ? { cwd } : {}) },
          });
        await request('/api/team/' + id, { method: 'POST', body });
        state.forms.delete('member-' + (p.id || 'new'));
        if (p.id) await state.refresh();
        else navigate('team?member=' + id);
      } catch (error) {
        notice(error.message + (id && !p.id ? ' · Профиль создан, проверь его настройки.' : ''));
      } finally {
        state.pending.delete('member');
      }
    },
  );
}
function scheduleForm(t = {}) {
  const key = 'schedule-' + (t.id || 'new');
  return (
    form(
      key,
      field('Название', 'name', t.name, 'required') +
        select(
          'Исполнитель',
          'project_id',
          activeMembers().map((p) => [p.id, member(p)]),
          t.project_id,
        ) +
        field('Расписание cron', 'cron', t.cron || '0 9 * * *', 'required') +
        textarea('Поручение', 'prompt', t.prompt) +
        select('Состояние', 'enabled', enabled, t.enabled ? 1 : 0) +
        submit('Сохранить'),
      async (v) => {
        await request('/api/tasks/validate', { method: 'POST', body: { cron: v.cron } });
        await mutation(
          'tasks' + (t.id ? '/' + t.id : ''),
          { ...v, project_id: Number(v.project_id), enabled: Number(v.enabled) },
          t.id ? 'PATCH' : 'POST',
          () => state.forms.delete(key),
        );
      },
    ) +
    (t.id
      ? button(
          'Запустить сейчас',
          confirmAction('Запустить задачу один раз?', () => mutation('tasks/' + t.id + '/run')),
          'pv-soft',
        ) +
        button(
          'Удалить',
          confirmAction('Удалить задачу из расписания?', () => mutation('tasks/' + t.id, {}, 'DELETE')),
          'pv-danger',
        )
      : '')
  );
}
function meetings(q) {
  const place = q.get('place') || '',
    meeting = place ? data.meet?.places?.[place] : data.meet;
  if (!meeting) return empty('Собрание недоступно');
  const locations = tabs(
    [['', 'Руководители'], ...Object.entries(data.meet?.places || {}).map(([k, m]) => [k, m.title])],
    place,
    (k) => 'team/meet?place=' + encode(k),
  );
  const transcript = (m) => (m.msgs || []).map((x) => row(x.author, stamp(x.at)) + prose(x.text)).join('');
  const current = meeting.current;
  const history = (meeting.recent || [])
    .map((m) =>
      fold(
        stamp(m.started_at || m.finished_at),
        prose(m.summary) + (m.tasks || []).map((t) => row(t.title, t.owner)).join('') + transcript(m),
      ),
    )
    .join('');
  const body = current
    ? transcript(current) +
      form(
        'meeting-say-' + current.id,
        textarea('Реплика', 'text') + submit('Отправить'),
        (v) =>
          v.text.trim() &&
          mutation('meetings/' + current.id + '/say', v, 'POST', () =>
            state.forms.delete('meeting-say-' + current.id),
          ),
      ) +
      button(
        'Подвести итог',
        confirmAction('Завершить собрание?', () => mutation('meetings/' + current.id + '/close')),
        'pv-soft',
      )
    : (meeting.agenda || []).map((a) => row(a)).join('') +
      prose((meeting.people || []).map((p) => p.name).join(' · ')) +
      form('meeting-new', field('Дополнить повестку', 'extra') + submit('Начать собрание'), (v) =>
        mutation('meetings', { ...v, place }),
      );
  return locations + section(current ? 'Идёт собрание' : 'Повестка', body) + section('История собраний', history);
}
function team(q, path) {
  const header = tabs(
    [
      ['team', 'Сотрудники'],
      ['team/schedule', 'Расписание'],
      ['team/meet', 'Собрания'],
    ],
    path,
    (k) => k,
  );
  if (path === 'team/meet') return page(header + meetings(q));
  if (path === 'team/schedule')
    return page(
      header +
        section(
          'Расписание',
          fold('Добавить задачу', scheduleForm()) +
            (data.tasks || [])
              .map((t) =>
                fold(
                  t.name + ' · ' + (t.enabled ? stamp(t.next_run) : 'На паузе'),
                  row('Последний запуск', stamp(t.last_run_at)) + scheduleForm(t),
                ),
              )
              .join(''),
        ),
    );
  const grouped = new Map();
  for (const p of activeMembers().filter((p) =>
    matches('team', member(p) + ' ' + (data.team?.[p.id]?.role || '')),
  )) {
    const meta = data.team?.[p.id] || {},
      group =
        meta.kind === 'project'
          ? 'Проекты'
          : { marketing: 'Маркетинг', crm: 'Продажи', finance: 'Деньги' }[meta.place] || 'Сотрудники';
    if (!grouped.has(group)) grouped.set(group, []);
    grouped
      .get(group)
      .push(
        row(
          member(p),
          p.running ? 'В работе' : meta.role || p.description,
          'team?member=' + p.id,
          avatar(member(p), 'pv-lime'),
        ),
      );
  }
  const archive = (data.projects || [])
    .filter((p) => data.team?.[p.id]?.archived)
    .map(
      (p) =>
        row(
          member(p),
          p.description,
          null,
          '',
          button('Вернуть', () => mutation('team/' + p.id, { archived: false }), 'pv-soft'),
        ) +
        button(
          'Удалить навсегда',
          confirmAction('Удалить сотрудника со всей историей?', () => mutation('projects/' + p.id, {}, 'DELETE')),
          'pv-danger',
        ),
    )
    .join('');
  const list =
    header +
    filterSearch('team', 'Найти сотрудника') +
    button('Добавить сотрудника', 'team?edit=new', 'pv-primary') +
    [...grouped].map(([name, rows]) => section(name, rows.join(''))).join('') +
    (archive ? fold('Архив', archive) : '') +
    fold(
      'Недавняя работа',
      (data.worklog || []).map((x) => row(x.title, x.project + ' · ' + stamp(x.at))).join('') || empty(),
    );
  const p = byId(data.projects, q.get('member'));
  if (q.get('edit') === 'new') return split(list, section('Новый сотрудник', memberForm()));
  const detail = p
    ? section(
        member(p),
        prose(data.team?.[p.id]?.job || p.description) +
          button('Написать', 'chat?proj=' + p.id, 'pv-primary') +
          fold(
            'Профиль',
            memberForm(p) +
              (!p.is_default
                ? button(
                    'В архив',
                    confirmAction('Убрать сотрудника, сохранив историю?', () =>
                      mutation('team/' + p.id, { archived: true }, 'POST', () => navigate('team')),
                    ),
                  )
                : ''),
          ),
      )
    : q.has('member')
      ? empty('Сотрудник недоступен')
      : '';
  return split(list, detail);
}
function memory(q) {
  const m = data.memory;
  if (!m) return page(empty('Память недоступна'));
  const key = q.get('type') || 'all';
  const search = form(
    'recall',
    field('Поиск по памяти и истории', 'q', q.get('q'), 'required maxlength="150"') + submit('Найти'),
    (v) => navigate('memory?q=' + encode(v.q.trim())),
  );
  const hits = q.has('q')
    ? section(
        'Найдено',
        (data.recall || [])
          .filter((x) => x.kind !== 'school' && !/^school:/.test(x.ref))
          .map((x) => {
            const exact = /^(crm|inbox):(\d+)$/.exec(x.ref);
            const to = exact
              ? (exact[1] === 'crm' ? 'crm?deal=' : 'inbox?msg=') + exact[2]
              : 'memory?q=' + encode(q.get('q')) + '&ref=' + encode(x.ref);
            return row(x.title || x.who, x.snip, to);
          })
          .join('') || empty('Ничего не найдено'),
      )
    : '';
  const pending = (m.pending || [])
    .map((n) => {
      const path = 'memory/pending/' + encode(synthetic ? n.name : n.file || n.name);
      return fold(
        n.title || n.name,
        prose(n.body) +
          prose(n.replaces?.length ? 'Заменит ' + n.replaces.join(', ') : '') +
          button(
            'Принять',
            confirmAction('Добавить предложение в память?', () => mutation(path + '/approve')),
            'pv-primary',
          ) +
          button(
            'Отклонить',
            confirmAction('Отклонить предложение?', () => mutation(path, {}, 'DELETE')),
          ),
      );
    })
    .join('');
  const filters = tabs(
    [['all', 'Все'], ...[...new Set((m.notes || []).map((n) => n.type))].map((k) => [k, m.types?.[k] || k])],
    key,
    (k) => 'memory?type=' + encode(k),
  );
  const list =
    search +
    hits +
    (pending ? section('На проверке', pending) : '') +
    filters +
    (m.notes || [])
      .filter((n) => key === 'all' || n.type === key)
      .map((n) => row(n.title, n.description, 'memory?note=' + encode(n.name)))
      .join('');
  const n = (m.notes || []).find((n) => n.name === q.get('note')),
    doc = q.has('ref') ? data.document : n;
  return split(
    list,
    doc
      ? section(
          doc.title || doc.name,
          prose(doc.text || doc.body) +
            (n
              ? button(
                  'Удалить заметку',
                  confirmAction('Удалить заметку из памяти?', () =>
                    mutation('memory/' + encode(n.name), {}, 'DELETE', () => navigate('memory')),
                  ),
                  'pv-danger',
                )
              : ''),
        )
      : q.has('note') || q.has('ref')
        ? empty('Материал недоступен')
        : '',
  );
}
function system() {
  const s = data.state || {},
    g = s.gpt,
    b = data.birthdays;
  const problems = [
    s.authError,
    s.gpt?.error,
    s.mail?.error,
    s.telegram?.error,
    data.wa?.error,
    data.zalo?.error,
    s.paused ? 'Задания на паузе' : '',
  ].filter(Boolean);
  const unknown = (data.outbox || [])
    .map(
      (o) =>
        row(o.target || o.channel, stamp(o.created_at)) +
        [true, false]
          .map((delivered) =>
            button(
              delivered ? 'Ушло' : 'Не ушло',
              confirmAction('Подтвердить после проверки исходящих?', () =>
                mutation('outbox/' + o.id + '/reconcile', { delivered }),
              ),
              'pv-soft',
            ),
          )
          .join(''),
    )
    .join('');
  const issues = section(
    'Нужна проверка',
    problems.map((p) => row(String(p))).join('') +
      (unknown ? prose('Доставка не подтверждена. Сверь с исходящими.') + unknown : '') ||
      empty(state.errors.outbox ? 'Статусы отправок недоступны' : 'В загруженных данных сбоев нет'),
  );
  const channels = [
    ['wa', 'whatsapp', 'WhatsApp'],
    ['zalo', 'zalo', 'Zalo'],
  ]
    .filter(([k]) => data[k])
    .map(([key, path, name]) => {
      const c = data[key],
        linked = c.state === 'open' || c.linked;
      const qr = /^data:image\/png;base64,/.test(c.qr || '')
        ? '<img class="pv-photo" alt="QR" src="' + esc(c.qr) + '">'
        : '';
      return (
        row(name, c.error || c.me || c.state) +
        qr +
        (synthetic
          ? empty('Реальное подключение недоступно в демо')
          : button(
              linked ? 'Отвязать' : 'Подключить',
              confirmAction('Изменить подключение ' + name + '?', () =>
                mutation(path + (linked ? '/unlink' : '/link')),
              ),
              'pv-soft',
            ))
      );
    })
    .join('');
  const ignored = (data.ignored?.ignored || [])
    .map((x) =>
      row(
        x.name,
        x.source,
        null,
        '',
        button('Вернуть', () => mutation('chats/ignore', { chat_id: x.chat_id, on: false }), 'pv-soft'),
      ),
    )
    .join('');
  const connections = fold(
    'Подключения',
    row('Telegram', s.telegram?.client || s.telegram?.process || '—') +
      row('Почта', s.mail?.state || '—') +
      channels +
      fold('Игнорируемые чаты', ignored || empty('Нет игнорируемых чатов')),
  );
  const gpt = g
    ? fold(
        'GPT',
        row(g.connected ? 'Подключён' : 'Не подключён', g.model || g.via) +
          (g.login
            ? prose(g.login.url) + prose(g.login.code)
            : synthetic
              ? empty('Вход отключён в демо')
              : button(
                  g.connected ? 'Отключить' : 'Подключить',
                  confirmAction('Изменить подключение GPT?', () =>
                    mutation('gpt/' + (g.connected ? 'logout' : 'login')),
                  ),
                )),
      )
    : '';
  const birthdays = b
    ? fold(
        'Поздравления',
        (synthetic
          ? empty('Настройка реальных поздравлений недоступна в демо')
          : form(
              'birthdays',
              select('Состояние', 'on', enabled, b.on ? 1 : 0) +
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
              (v) => mutation('birthdays', { ...v, on: v.on === '1' }),
            )) +
          (b.upcoming || []).map((x) => row(x.name, x.date)).join('') +
          form(
            'birthday-exclude',
            field('Не поздравлять', 'q', '', 'required') + submit('Добавить исключение', 'pv-soft'),
            (v) => mutation('birthdays/exclude', v),
          ) +
          (b.exclude || [])
            .map((x) =>
              row(
                x.name,
                '',
                null,
                '',
                button('Вернуть', () => mutation('birthdays/exclude/' + x.id, {}, 'DELETE')),
              ),
            )
            .join(''),
      )
    : '';
  return page(
    issues +
      section(
        'Настройки',
        connections +
          gpt +
          birthdays +
          fold(
            'Режим СДВГ',
            button(s.adhd?.on ? 'Отключить' : 'Включить', () => mutation('adhd', { on: !s.adhd?.on }), 'pv-soft'),
          ) +
          fold(
            'Задания',
            button(
              s.paused ? 'Возобновить' : 'Остановить все',
              confirmAction('Изменить состояние заданий?', () => mutation(s.paused ? 'resume' : 'stop-all')),
              'pv-danger',
            ),
          ) +
          fold('Журнал', (data.log || []).map((x) => row(x.message, stamp(x.created_at))).join('') || empty()) +
          row('Устройства и уведомления', '', 'profile'),
      ),
  );
}
const themeChoices = [
  ['base', 'Как было'],
  ['planner', 'Планер'],
  ['glass', 'Стекло'],
  ['finance', 'Финансы'],
];
function profile() {
  const theme = document.documentElement.dataset.theme || 'base';
  const user = typeof data.state?.owner === 'string' ? data.state.owner : 'Владелец';
  const appearance = section(
    user,
    tabs(themeChoices, theme, (t) => () => {
      document.documentElement.dataset.theme = t === 'base' ? '' : t;
      try {
        if (!synthetic) localStorage.setItem('mf_preview_theme', t);
      } catch {
        /* Optional storage. */
      }
      render();
    }) +
      row('Суммы', state.showMoney ? 'Показаны' : 'Скрыты', () => {
        state.showMoney = !state.showMoney;
        render();
      }),
  );
  const sessions = section(
    'Входы в Пульт',
    (data.sessions?.sessions || [])
      .map((s) =>
        row(
          s.device + (s.current ? ' · здесь' : ''),
          stamp(s.created_at),
          null,
          '',
          button(
            'Завершить',
            confirmAction('Завершить выбранный вход?', () =>
              mutation('sessions/' + encode(s.id), {}, 'DELETE', () => {
                if (s.current) login();
              }),
            ),
          ),
        ),
      )
      .join(''),
  );
  const push = data.push;
  const notificationSettings = synthetic
    ? empty('Уведомления и установка отключены в демо')
    : !push || !('Notification' in window) || !navigator.serviceWorker
      ? empty('Уведомления недоступны в этом браузере')
      : button(
          push.list?.some((x) => x.me) ? 'Отключить уведомления' : 'Включить уведомления',
          () => setPush(!push.list?.some((x) => x.me), push.prefs),
          'pv-soft',
        ) +
        Object.entries(push.kinds || {})
          .map(([k, t]) =>
            row(t, push.prefs?.[k] ? 'Включено' : 'Отключено', () =>
              setPush(true, { ...push.prefs, [k]: !push.prefs?.[k] }),
            ),
          )
          .join('') +
        (push.list || [])
          .map((x) =>
            row(
              x.device,
              stamp(x.at),
              null,
              '',
              x.me
                ? ''
                : button(
                    'Убрать',
                    confirmAction('Убрать устройство?', () => mutation('push/remove', { id: x.id })),
                  ),
            ),
          )
          .join('') +
        button('Проверить уведомления', () => mutation('push/test'));
  return page(
    appearance +
      sessions +
      section('Уведомления', notificationSettings) +
      section('Установка', empty('На iPhone открой Safari → Поделиться → На экран Домой.')) +
      (!synthetic ? '<a class="pv-old" href="/app" target="_blank" rel="noopener" title="Открыть текущий Пульт в новой вкладке">Открыть текущий Пульт</a>' : ''),
  );
}
async function setPush(on, prefs) {
  if (on && (await Notification.requestPermission()) !== 'granted')
    return notice('Уведомления запрещены в браузере');
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return notice('Сначала установи Пульт');
  const current = await registration.pushManager.getSubscription();
  if (!on) {
    if (current)
      await mutation('push/unsubscribe', { endpoint: current.endpoint }, 'POST', () => current.unsubscribe());
    return;
  }
  const raw = data.push.key.replace(/-/g, '+').replace(/_/g, '/');
  const key = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  const sub =
    current || (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  await mutation('push/subscribe', { sub: sub.toJSON(), device: navigator.platform, prefs });
}
export async function prepare({ key, q, path }, get, next) {
  if (key === 'memory') {
    next.document = null;
    if (q.has('q')) next.recall = await get('recall', 'recall?q=' + encode(q.get('q')));
    if (q.get('ref') && !q.get('ref').startsWith('school:'))
      next.document = await get('document', 'recall/open?ref=' + encode(q.get('ref')));
  }
  if (key === 'profile' && !synthetic && navigator.serviceWorker) {
    const reg = await navigator.serviceWorker.getRegistration(),
      sub = await reg?.pushManager?.getSubscription();
    next.push = await get('push', 'push/status?endpoint=' + encode(sub?.endpoint || ''));
  }
  if (key === 'marketing') {
    next.socialDetail = null;
    const network = {
      instagram: 'instagram',
      threads: 'threads',
      telegram: 'telegram',
      shorts: 'youtube',
      analytics: 'ads',
    }[path.split('/')[1]];
    if (typeof network === 'string') next.socialDetail = await get('socialDetail', 'social/' + network);
  }
}
export function login() {
  if (state.auth) return;
  state.auth = true;
  state.ticket++;
  resetActions();
  $('#preview').innerHTML =
    `<div class="pv-login"><h1>Вход в Пульт</h1><p role="status">Подтверди этот браузер в Telegram.</p>${button(
      'Войти через Telegram',
      async (el) => {
        el.disabled = true;
        try {
          const { id } = await request('/api/login-request', { method: 'POST', body: {} });
          if (!id) throw Error('Нет подтверждения запроса');
          $('.pv-login p').textContent = 'Ожидаю подтверждения в Telegram…';
          for (let i = 0; i < 300; i++) {
            await new Promise((ok) => setTimeout(ok, 2000));
            const status = await request('/api/login-poll?id=' + encode(id));
            if (status.ok) {
              state.auth = false;
              return state.start();
            }
            if (status.expired) break;
          }
          throw Error('Время запроса истекло');
        } catch (error) {
          $('.pv-login p').textContent = error.message;
          el.disabled = false;
        }
      },
      'pv-primary',
    )}</div>`;
}
export const operations = { team, memory, system, profile };
