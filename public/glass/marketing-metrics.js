// Pure metrics: explicit source and qualification rules, no inferred paid revenue.
// CRM dates come as ms or ISO strings.
const ts = (v) => (typeof v === 'number' ? v : Date.parse(v));
export const targetValue = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
export function marketingMetrics(overview, plan = {}, crm = null) {
  const active = plan.period === overview?.period;
  const targets = active ? plan.targets || {} : {};
  const allSources = plan.sources === 'all';
  const sources = Array.isArray(plan.sources) ? plan.sources.filter((x) => typeof x === 'string' && x.trim()) : [];
  const qualifiedStages = Array.isArray(plan.qualifiedStages) ? plan.qualifiedStages : [];
  const currency = typeof plan.currency === 'string' && /^[A-Z]{3}$/.test(plan.currency) ? plan.currency : null;
  const groups = overview?.groups || [];
  const spend = groups.find((g) => g.currency === currency);
  const badMoney = groups.some((g) => !/^[A-Z]{3}$/.test(g.currency) || !Number.isFinite(g.amount) || g.amount < 0);
  const rows = Array.isArray(crm?.clients) ? crm.clients : null;
  const cohort = rows && overview ? rows.filter((c) => ts(c.created_at) >= overview.from && ts(c.created_at) < overview.to && (allSources || sources.includes(c.source)) && c.stage !== 'dup') : null;
  const validStages = qualifiedStages.length && (!Array.isArray(crm?.stageList) || qualifiedStages.every((id) => crm.stageList.some((s) => s.id === id)));
  const qualified = cohort && (allSources || sources.length) && validStages ? cohort.filter((c) => qualifiedStages.includes(c.stage)).length : null;
  return { active, currency, groups, cohort, qualified,
    spend: !overview || !currency || badMoney ? null : spend ? spend.amount : active && plan.expensesComplete === true ? 0 : null,
    revenue: null,
    targets: { spend: targetValue(targets.spend), qualified: targetValue(targets.qualified), revenue: targetValue(targets.revenue) },
    missingRules: (!allSources && !sources.length) || !validStages,
    otherCurrencies: groups.filter((g) => g.currency !== currency),
  };
}
