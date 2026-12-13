import {
  d,
  s,
  e,
  mask,
  fmt,
  row,
  avatar,
  tag,
  group,
  icon,
  form,
  submit,
  write,
  empty,
  find,
  person,
  guard,
  I,
  fold,
} from './core.js';
export const chatLink = (a) => 'chat?proj=' + a.project_id + '&run=' + a.id + '&from=home';
function decisions() {
  const rows = (d.home?.asked || []).map((a) => [
    a.title || a.question,
    person(find(d.projects, a.project_id)) + ' · ' + fmt(a.at),
    chatLink(a),
    'ai',
    'mint',
  ]);
  for (const p of d.mkt?.content?.waiting || [])
    rows.push([
      p.topic || p.text?.slice(0, 88),
      p.network + ' · Согласовать пост',
      'marketing/content?post=' + p.id,
      'doc',
      'lilac',
    ]);
  for (const t of d.mkt?.tasks || [])
    if (t.status?.startsWith('ждёт '))
      rows.push([t.title, t.owner || 'Маркетинг', 'marketing?task=' + t.id, 'tasks', 'sand']);
  const view = rows.map(([t, sub, url, ic, color]) =>
    row(t, sub, url, `<span class="avatar ${color}">${I(ic, 21)}</span>`),
  );
  return group(
    'Нужно решение',
    view.slice(0, 4).join('') +
      (rows.length > 4 ? fold('Ещё ' + (rows.length - 4), view.slice(4).join('')) : '') ||
      empty('Сейчас решений нет'),
    tag(rows.length),
  );
}
export function today() {
  const calls = (d.crm?.clients || [])
    .filter((c) => c.stage === 'talk' && c.next_at && c.next_at > Date.now() - 3600000)
    .sort((a, b) => a.next_at - b.next_at);
  const task = (x, done = false) =>
    `<div class="line ${done ? 'done' : ''}">${icon(done ? 'check' : 'tasks', done ? 'Вернуть' : 'Выполнить', () => write('todos/' + x.id, { done: !done }, 'PATCH'))}<span class="grow">${e(mask(x.title))}</span>${icon(
      'x',
      'Удалить задачу',
      guard('Удалить задачу?', () => write('todos/' + x.id, {}, 'DELETE')),
    )}</div>`;
  const todo = group(
    'Мои задачи',
    form(
      '<input name="title" maxlength="300" aria-label="Новая задача" placeholder="Новая задача" required>' +
        submit(I('plus', 21) + '<span class="sr">Добавить</span>', 'icon primary'),
      ({ title }, f) => title.trim() && write('todos', { title: title.trim() }, 'POST', () => f.reset()),
      'line',
    ) +
      (d.todos?.open || []).map((x) => task(x)).join('') +
      (d.todos?.done?.length
        ? fold('Завершены · ' + d.todos.done.length, d.todos.done.map((x) => task(x, true)).join(''))
        : ''),
  );
  const schedule = group(
    'Ближайшее',
    (d.meet?.current ? row('Идёт собрание', 'Открыть обсуждение', 'team/meet', I('users')) : '') +
      calls
        .slice(0, 3)
        .map((c) => row(c.name, c.next_step, 'crm?deal=' + c.id, tag(fmt(c.next_at, !sameDay(c.next_at)))))
        .join('') || empty('Нет ближайших созвонов'),
  );
  return `<div class="dashboard scroll"><div class="date">${e(new Date().toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long' }))}</div><div class="columns"><div>${decisions()}</div><div>${schedule}${todo}</div></div>${s.summary?.() || ''}</div>`;
}
const sameDay = (t) => new Date(t).toDateString() === new Date().toDateString();
export function notifications() {
  const items = (d.notif?.items || []).filter((n) => !/(#|\/)school\b/i.test(n.url));
  return `<div class="scroll content">${group('За последние 7 дней', items.map((n) => row(n.title, [n.body, fmt(n.at)].join(' · '), n.url?.split('#')[1] || 'home', avatar(n.title || 'С', 'lilac'))).join(''))}</div>`;
}
