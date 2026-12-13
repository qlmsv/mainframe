import {
  $,
  s,
  d,
  enc,
  fmt,
  btn,
  group,
  row,
  tabs,
  redraw,
  write,
  request,
  guard,
  notice,
  empty,
  offline,
  clearHandlers,
} from './core.js';
const stored = (key, value) => {
  if (offline) return;
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    /* Storage is optional. */
  }
};
const themes = [
  ['base', 'Светлая'],
  ['planner', 'Бумага'],
  ['glass', 'Тёмная'],
  ['finance', 'Контраст'],
];
function appearance(t) {
  document.documentElement.dataset.theme = themes.some(([k]) => k === t) ? t : 'base';
}
appearance(stored('pult-theme'));
if (!offline) s.money = stored('mf_money') === '1';
let install;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  install = event;
});
async function notification(on, prefs) {
  if (on && (await Notification.requestPermission()) !== 'granted')
    return notice('Браузер не разрешил уведомления');
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return notice('Сначала установи Пульт');
  const sub = await reg.pushManager.getSubscription();
  if (!on) {
    if (sub) await write('push/unsubscribe', { endpoint: sub.endpoint }, 'POST', () => sub.unsubscribe());
    return;
  }
  const raw = d.push.key.replace(/-/g, '+').replace(/_/g, '/');
  const key = Uint8Array.from(atob(raw), (x) => x.charCodeAt(0));
  const next = sub || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  await write('push/subscribe', { sub: next.toJSON(), device: navigator.platform, prefs });
}
function devices() {
  const p = d.push;
  if (offline) return empty('В демо нет установки и реальных уведомлений');
  if (!p || !('Notification' in window) || !navigator.serviceWorker)
    return empty('Уведомления недоступны в этом браузере');
  const on = p.list?.some((x) => x.me);
  return (
    btn(on ? 'Отключить' : 'Включить', () => notification(!on, p.prefs), 'soft') +
    (on
      ? Object.entries(p.kinds || {})
          .map(([key, title]) =>
            row(title, p.prefs[key] ? 'Включено' : 'Отключено', () =>
              notification(true, { ...p.prefs, [key]: !p.prefs[key] }),
            ),
          )
          .join('') + btn('Проверить уведомления', () => write('push/test'))
      : '') +
    (p.list || [])
      .map((x) =>
        row(
          x.device,
          fmt(x.at),
          null,
          '',
          x.me
            ? ''
            : btn(
                'Убрать',
                guard('Удалить устройство?', () => write('push/remove', { id: x.id })),
              ),
        ),
      )
      .join('')
  );
}
export function preferences() {
  const user =
    d.state?.owner?.name ||
    (typeof d.state?.owner === 'string' && d.state.owner) ||
    d.state?.dashboard?.ownerName ||
    'Пользователь';
  const settings = group(
    user,
    row('Суммы', s.money ? 'Видны' : 'Скрыты', () => {
      s.money = !s.money;
      stored('mf_money', s.money ? '1' : '0');
      redraw();
    }) +
      tabs(themes, document.documentElement.dataset.theme, (t) => () => {
        appearance(t);
        stored('pult-theme', t);
        redraw();
      }),
  );
  const sessions = group(
    'Входы в Пульт',
    (d.sessions?.sessions || [])
      .map((x) =>
        row(
          x.device + (x.current ? ' · здесь' : ''),
          fmt(x.created_at),
          null,
          '',
          btn(
            'Выйти',
            guard('Завершить выбранную сессию?', () =>
              write('sessions/' + enc(x.id), {}, 'DELETE', () => {
                if (x.current) login();
              }),
            ),
          ),
        ),
      )
      .join(''),
  );
  const installApp = offline
    ? ''
    : group(
        'Установка',
        install
          ? btn('Установить', () => install.prompt())
          : empty('В Safari нажми «Поделиться», затем «На экран Домой».'),
      );
  return (
    '<div class="content scroll">' + settings + sessions + group('Уведомления', devices()) + installApp + '</div>'
  );
}
export function login() {
  if (s.auth) return;
  s.auth = true;
  s.ticket++;
  clearHandlers();
  $('#app').innerHTML =
    `<div class="login"><h1>Вход в Пульт</h1><p role="status">Подтверди этот браузер в Telegram.</p>${btn(
      'Войти через Telegram',
      async (el) => {
        el.disabled = true;
        try {
          const result = await request('/api/login-request', 'POST', {});
          if (!result.id) throw Error('Нет подтверждения запроса');
          $('.login p').textContent = 'Ожидаю подтверждения в Telegram…';
          for (let i = 0; i < 300; i++) {
            await new Promise((ok) => setTimeout(ok, 2000));
            const poll = await request('/api/login-poll?id=' + enc(result.id));
            if (poll.ok) {
              s.auth = false;
              return s.start();
            }
            if (poll.expired) break;
          }
          throw Error('Срок запроса истёк');
        } catch (err) {
          $('.login p').textContent = err.message;
          el.disabled = false;
        }
      },
      'primary',
    )}</div>`;
}
