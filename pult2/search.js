import { s, d, search, row, group, match, person, enc, empty } from './core.js';
export function lookup() {
  const term = s.filters.all?.trim();
  const places = [
    ['Сегодня', 'home'],
    ['Входящие', 'inbox'],
    ['Чаты', 'chat'],
    ['Продажи', 'crm'],
    ['Маркетинг', 'marketing'],
    ['Идеи', 'marketing/ideas'],
    ['Конкуренты', 'marketing/rivals'],
    ['Публикации', 'marketing/content'],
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
  const items = [
    ...places
      .filter(
        ([, url]) =>
          d.state?.dashboard?.features?.[url.split('/')[0]] !== false &&
          (url !== 'finance/trading' || d.state?.dashboard?.features?.trading !== false),
      )
      .map(([name, url]) => [name, 'Раздел', url]),
    ...(d.projects || [])
      .filter((p) => !d.team?.[p.id]?.archived)
      .map((p) => [person(p), 'Чат', 'chat?proj=' + p.id]),
    ...(d.crm?.clients || []).map((c) => [
      c.name,
      'Сделка · ' + (c.company || c.contact || ''),
      'crm?deal=' + c.id,
      c.contact,
    ]),
    ...(d.mkt?.content?.posts || []).map((p) => [
      p.topic || p.text?.slice(0, 70),
      'Пост · ' + p.network,
      'marketing/content?post=' + p.id,
    ]),
    ...(d.mkt?.tasks || []).map((t) => [t.title, 'Задача · ' + t.owner, 'marketing?task=' + t.id]),
  ];
  const results = items.filter(([t, desc, , more]) => match('all', [t, desc, more].join(' '))).slice(0, 20);
  return (
    '<div class="content scroll">' +
    search('Раздел, сотрудник, сделка, пост', 'all') +
    (term
      ? group('Результаты', results.map(([t, sub, url]) => row(t, sub, url)).join('') || empty('Совпадений нет')) +
        row('Искать в памяти и истории', term, 'memory?q=' + enc(term))
      : '') +
    '</div>'
  );
}
