// Обзор маркетинга за месяц: расходы против плана, правила квалификации, ближайшие запуски, что не так с
// данными. Без импорта остального пульта: модуль проверяется тестами в Node.
import { marketingMetrics } from '../marketing-metrics.js';
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const monthOf = (p) => { const m = /^(\d{4})-(\d\d)$/.exec(String(p || '')); return m ? MONTHS[Number(m[2]) - 1] : ''; };
const value = (n, currency = '') => n == null ? 'нет данных' : `${n.toLocaleString('ru-RU', { maximumFractionDigits:2 })}${currency ? ` ${esc(currency)}` : ''}`;

// Части обзора для страницы руководителя: плитка расходов, тревоги, запуски недели и справка по настройке.
export function overviewParts(overview, plan, crm, tasks, staff, { showMoney = false, text = esc } = {}) {
  const display = (n, cur) => n == null ? 'нет данных' : cur && !showMoney ? '•••' : value(n, cur);
  const m = marketingMetrics(overview, plan, crm);
  const owner = (dept) => staff.find(([, d]) => d === dept)?.[0] || 'не назначен';
  const target = m.targets.spend, over = m.spend != null && target != null && m.spend > target;
  const p = m.spend != null && target ? Math.min(100, Math.round((m.spend / target) * 100)) : null;
  const spendTile = `<div class="tile"><div class="t-h"><span>Расходы на маркетинг</span><span class="t-icr"><svg class="i" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/></svg></span></div>
    <div class="t-v num">${display(m.spend, m.currency)}</div>
    ${p != null ? `<div class="meter${over ? ' warn' : ''}" role="progressbar" aria-label="Расходы против плана" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i style="width:${p}%"></i></div>` : ''}
    <div class="t-c">${target == null ? 'план не задан' : m.currency ? `план ${display(target, m.currency)}` : 'план есть, валюта не задана'} · ${esc(monthOf(overview?.period) || 'период недоступен')}</div></div>`;
  const alerts = [];
  if (!m.active) alerts.push('План на этот месяц не задан. Прошлые цели не перенесены автоматически.');
  if (m.missingRules) alerts.push('Квалификация не согласована: задайте точные источники CRM и этапы.');
  if (!crm) alerts.push('CRM не подключена или недоступна.');
  if (!m.currency) alerts.push('Валюта сравнения не задана.');
  if (m.otherCurrencies.length) alerts.push(`Другие валюты считаются отдельно: ${m.otherCurrencies.map((g) => `${showMoney ? g.amount : '•••'} ${g.currency || '(валюта не указана)'}`).join('; ')}. В план не включены.`);
  if (over) alerts.push(`Расходы выше плана на ${showMoney ? value(m.spend - target) : '•••'} ${m.currency}. Ответственный: ${owner('growth')}.`);
  const unowned = tasks.filter((t) => t.status !== 'готово' && !t.owner);
  if (unowned.length) alerts.push(`Без ответственного: ${unowned.length} открытых задач.`);
  const cohort = m.cohort && m.qualified != null ? `<details class="fold-s"><summary>Лиды выбранных источников: ${m.cohort.length}</summary><ul class="list">${m.cohort.map((c) => `<li class="it"><div class="it-m"><div class="it-t"><button class="lnk" type="button" data-deal-edit="${esc(c.id)}">${text(c.name || `Сделка #${c.id}`)}</button></div><div class="it-s">${esc(c.source)} · ${esc(c.stage)}</div></div></li>`).join('')}</ul></details>` : '';
  const setup = `<details class="panel fold-s mk-setup"><summary>Источники данных и как задать план</summary>
    <p>Расходы: только операции с категорией «маркетинг», пустая выборка не значит, что трат не было. Квалифицированные лиды: текущий этап лидов этого месяца из согласованных источников и этапов. Выручку за месяц не считаем: в CRM нет даты и реестра оплат.</p>
    <p>План месяца задаётся в personal/dashboard.json, поле marketingPlan: period (ГГГГ-ММ), currency (ISO), targets (spend, qualified, revenue), sources (точные значения source в CRM), qualifiedStages (ID этапов). Ноль: явная цель, нет поля: «не задан». expensesComplete: true ставь, только если все расходы месяца внесены. Подробно: docs/marketing-dashboard.md.</p>
    <p>Обновлено ${overview?.at ? esc(new Date(overview.at).toLocaleString('ru-RU', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' })) : 'нет данных'}. Ответственные: расходы ${esc(owner('growth'))}, лиды ${esc(owner('crm'))}, выручка ${esc(owner('analytics'))}.</p>${cohort}</details>`;
  return { m, spendTile, alerts, launches: overview?.launches || [], setup };
}

// Весь обзор одной строкой (так его проверяют тесты): плитка, тревоги, неделя, справка.
export function renderMarketingOverview(overview, plan, crm, tasks, staff, { showMoney = false, text = esc, alerts: extra = [] } = {}) {
  const o = overviewParts(overview, plan, crm, tasks, staff, { showMoney, text });
  const alerts = [...o.alerts, ...extra];
  const week = o.launches.length ? `<ul class="list">${o.launches.map((p) => `<li class="it"><div class="it-m"><div class="it-t">${esc(p.network)} · ${esc(p.status)}</div><div class="it-s">${esc(p.day)}</div><div class="it-b">${text(String(p.text || '').slice(0, 100) || `Публикация #${p.id}`)}</div></div></li>`).join('')}</ul>` : '<p class="note">Нет данных о запусках на ближайшие 7 дней.</p>';
  return `<div class="mk-overview"><section class="tiles">${o.spendTile}</section>
    <section class="panel"><h2>Требует внимания</h2>${alerts.length ? `<ul class="list">${alerts.map((a) => `<li class="it warn"><div class="it-m"><div class="it-t">${esc(a)}</div></div></li>`).join('')}</ul>` : '<p class="note">Отклонений нет.</p>'}</section>
    <section class="panel"><h2>Ближайшая неделя</h2>${week}</section>${o.setup}</div>`;
}
