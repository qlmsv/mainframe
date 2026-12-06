import { marketingMetrics } from '../marketing-metrics.js';
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

const value = (n, currency = '') => n == null ? 'нет данных' : `${n.toLocaleString('ru-RU', { maximumFractionDigits:2 })}${currency ? ` ${esc(currency)}` : ''}`;
const section = (title, body) => `<section class="mk-sec"><h2 class="mk-h">${title}</h2>${body}</section>`;
export function renderMarketingOverview(overview, plan, crm, tasks, staff, { showMoney = false, text = esc, alerts: extra = [] } = {}) {
  const display = (n, cur) => n == null ? 'нет данных' : cur && !showMoney ? '•••' : value(n, cur);
  const m = marketingMetrics(overview, plan, crm);
  const owner = (dept) => staff.find(([, d]) => d === dept)?.[0] || 'не назначен';
  const metrics = [
    ['Расходы', 'spend', m.spend, m.currency, 'growth', 'Только операции с категорией «маркетинг». Пустая выборка не подтверждает отсутствие трат.'],
    ['Квалифицированные лиды', 'qualified', m.qualified, '', 'crm', 'Текущий этап лидов, созданных в этом месяце. Только источники и этапы из согласованных правил. Это срез когорты, не история переходов.'],
    ['Выручка', 'revenue', null, m.currency, 'analytics', 'В CRM есть сумма сделки, но нет даты и реестра оплат. Подтверждённую выручку за месяц посчитать нельзя.'],
  ];
  const cards = metrics.map(([label, key, fact, cur, dept, hint]) => {
    const target = m.targets[key], delta = fact != null && target != null ? fact - target : null;
    return `<article class="mk-kpi"><span>${label}</span><strong class="num">${display(fact, cur)}</strong><div>План <b>${target == null ? 'не задан' : key !== 'qualified' && !cur ? 'валюта не задана' : display(target, cur)}</b></div><small>${delta == null ? 'Отклонение: нет данных' : `Отклонение: ${delta > 0 ? '+' : ''}${display(delta, cur)}`}</small><p>${hint}</p><footer>Ответственный: ${esc(owner(dept))}</footer></article>`;
  }).join('');
  const alerts = [];
  if (!m.active) alerts.push('План на этот месяц не задан. Прошлые цели не перенесены автоматически.');
  if (m.missingRules) alerts.push('Квалификация не согласована: задайте точные источники CRM и этапы.');
  if (!crm) alerts.push('CRM не подключена или недоступна.');
  if (!m.currency) alerts.push('Валюта сравнения не задана.');
  if (m.otherCurrencies.length) alerts.push(`Другие валюты считаются отдельно: ${m.otherCurrencies.map((g) => `${showMoney ? g.amount : '•••'} ${g.currency || '(валюта не указана)'}`).join('; ')}. В план не включены.`);
  if (m.spend != null && m.targets.spend != null && m.spend > m.targets.spend) alerts.push(`Расходы выше плана на ${showMoney ? m.spend - m.targets.spend : '•••'} ${m.currency}. Ответственный: ${owner('growth')}.`);
  const waiting = tasks.filter((t) => t.status === 'ждёт Кая');
  if (waiting.length) alerts.push(`Ждут решения: ${waiting.length}. См. доску ниже.`);
  const unowned = tasks.filter((t) => t.status !== 'готово' && !t.owner);
  if (unowned.length) alerts.push(`Без ответственного: ${unowned.length} открытых задач.`);
  alerts.push(...extra); // пульс отдела: что застряло в конвейере (src/mkt.js alerts)
  const launches = overview?.launches || [];
  const launchHtml = launches.length ? `<ul class="mk-launches">${launches.map((p) => `<li><time>${esc(p.day)}</time><a href="#marketing/content" data-nav="marketing/content">${esc(p.network)} · ${text(String(p.text || '').slice(0, 100) || `Публикация #${p.id}`)}</a><span>${esc(p.status)} · ответственный: ${esc(owner('content'))}</span></li>`).join('')}</ul>` : '<p class="muted">Нет данных о запусках на ближайшие 7 календарных дней. У задач нет дат запуска; рекламный календарь не подключён.</p>';
  const crmLink = crm ? '<a class="btn sm" href="#crm" data-nav="crm">Открыть CRM</a>' : '';
  const cohort = m.cohort && m.qualified != null ? `<details><summary>Лиды выбранных источников: ${m.cohort.length}</summary><ul class="mk-launches">${m.cohort.map((c) => `<li><button class="btn sm" type="button" data-deal-edit="${esc(c.id)}">${text(c.name || `Сделка #${c.id}`)}</button><span>${esc(c.source)} · ${esc(c.stage)}</span></li>`).join('')}</ul></details>` : '';
  return `<div class="mk-overview"><div class="mk-meta"><b>${esc(overview?.period || 'Период недоступен')}</b><span>Календарный месяц · часовой пояс сервера</span><span>Обновлено: ${overview?.at ? esc(new Date(overview.at).toLocaleString('ru-RU')) : 'нет данных'}</span></div><div class="mk-kpis">${cards}</div>
    ${section('Требует внимания', alerts.length ? `<ul>${alerts.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<p class="muted">Зафиксированных отклонений нет. Выручка пока недоступна.</p>')}
    ${section('Ближайшая неделя', launchHtml + '<small class="muted">Даты черновиков контент-плана, без подтверждения публикации. Кампании и рекламные кабинеты не подключены.</small>')}
    ${section('Источники и план', `<div class="mk-meta">${crmLink}<a class="btn sm" href="#finance" data-nav="finance">Операции расходов</a><a class="btn sm" href="#marketing/content" data-nav="marketing/content">Контент-план</a></div>${cohort}<details><summary>Как задать план и правила</summary><p>В существующем personal/dashboard.json добавьте marketingPlan: period (YYYY-MM), currency (ISO), targets (spend, qualified, revenue), sources (точные значения source CRM), qualifiedStages (ID этапов). Ноль — явная цель; отсутствие поля — «не задан». После изменения обновите страницу. Подробности: docs/marketing-dashboard.md.</p><p>expensesComplete: true допустимо только при полном учёте маркетинговых расходов за месяц. Иначе отсутствие операций — «нет данных». План не создаётся автоматически.</p></details>`)}
  </div>`;
}
