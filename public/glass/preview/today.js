import {
  state,
  data,
  esc,
  member,
  byId,
  stamp,
  I,
  icon,
  submit,
  form,
  avatar,
  pill,
  section,
  row,
  empty,
  fold,
  columns,
  page,
  mutation,
} from './core.js';
import { postTarget } from '../context.js';
export const decisionLink = (a) => 'chat?proj=' + a.project_id + '&run=' + a.id + '&from=home';
export function today() {
  const decisions = (data.home?.asked || []).map((a) =>
    row(
      a.title || a.question,
      member(byId(data.projects, a.project_id)),
      decisionLink(a),
      avatar(member(byId(data.projects, a.project_id)), 'pv-lime'),
      pill('Ответить'),
    ),
  );
  for (const p of data.mkt?.content?.waiting || [])
    decisions.push(
      row(p.topic || p.text, p.network, postTarget(p), avatar(p.network, 'pv-blue'), pill('Проверить')),
    );
  for (const t of data.mkt?.tasks || [])
    if (String(t.status).startsWith('ждёт '))
      decisions.push(row(t.title, t.owner, 'marketing?task=' + t.id, avatar(t.owner || 'М', 'pv-sand')));
  const pending = section(
    'Ждут твоего решения',
    decisions.slice(0, 5).join('') +
      (decisions.length > 5 ? fold('Все решения · ' + decisions.length, decisions.slice(5).join('')) : '') ||
      empty('Сейчас решений нет'),
    pill(decisions.length),
  );
  const todayEnd = new Date().setHours(24, 0, 0, 0);
  const calls = (data.crm?.clients || [])
    .filter((c) => c.next_at && c.next_at > Date.now() - 3600000 && c.stage === 'talk')
    .sort((a, b) => a.next_at - b.next_at);
  const schedule = section(
    'Ближайшее',
    (data.meet?.current ? row('Идёт собрание', 'Открыть обсуждение', 'team/meet', avatar('С', 'pv-blue')) : '') +
      calls
        .slice(0, 3)
        .map((c) => row(c.name, c.next_step, 'crm?deal=' + c.id, pill(stamp(c.next_at, c.next_at < todayEnd))))
        .join('') || empty('Встречи не запланированы'),
  );
  const task = (x) =>
    `<div class="pv-task">${icon('check', 'Выполнить задачу', () => mutation('todos/' + x.id, { done: true }, 'PATCH'))}<span class="pv-grow">${esc(x.title)}</span>${icon(
      'x',
      'Удалить задачу',
      () => {
        if (confirm('Удалить задачу?')) return mutation('todos/' + x.id, {}, 'DELETE');
      },
    )}</div>`;
  const tasks = section(
    'Мои задачи',
    form(
      'new-todo',
      '<input name="title" aria-label="Новая задача" placeholder="Добавить задачу" required maxlength="300">' +
        submit(I('plus', 18) + '<span class="pv-sr">Добавить</span>'),
      (v, f) =>
        mutation('todos', v, 'POST', () => {
          f.reset();
          state.forms.delete('new-todo');
        }),
      'pv-add',
    ) +
      (data.todos?.open || []).map(task).join('') +
      fold(
        'Завершённые',
        (data.todos?.done || [])
          .map((x) => row(x.title, '', () => mutation('todos/' + x.id, { done: false }, 'PATCH')))
          .join('') || empty(),
      ),
  );
  const summary = fold(
    'Сводка бизнеса',
    row('Продажи', 'Сделки и следующие шаги', 'crm') +
      row('Маркетинг', 'План, публикации, аналитика', 'marketing') +
      row('Деньги', 'Остатки и движения', 'finance'),
  );
  return page(
    `<div class="pv-day">${esc(new Date().toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>` +
      columns(pending, schedule + tasks) +
      summary,
  );
}
export function notifications() {
  const asked = data.home?.asked || [];
  const questions = asked
    .map((a) =>
      row(
        a.title || a.question,
        member(byId(data.projects, a.project_id)),
        decisionLink(a),
        avatar('!', 'pv-lime'),
      ),
    )
    .join('');
  const feed = (data.notifications?.items || []).filter(
    (n) =>
      !/(?:#|\/)school\b/.test(n.url || '') &&
      !(n.kind === 'ask' && asked.some((a) => (n.url || '').includes('ask=' + a.id))),
  );
  return page(
    section('Ждут решения', questions || empty('Все вопросы закрыты')) +
      section(
        'Недавние события',
        feed
          .map((n) =>
            row(
              n.title,
              stamp(n.at) + ' · ' + (n.body || ''),
              (n.url || '').split('#')[1] || 'home',
              avatar(n.title || 'С', 'pv-blue'),
            ),
          )
          .join(''),
      ),
  );
}
