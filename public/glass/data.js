// Pult: shortcuts over loaded data: deals, projects, team.
import { ASSISTANT_JOB, DEPT_NAMES } from './base.js';
import { clean, rates, toRub } from './format.js';
import { I } from './icons.js';
import { placeOf } from './parts.js';
import { OPTIONAL_FEATURES, S } from './state.js';

/* ================= Data shortcuts ================= */
export const D = new Proxy({}, { get: (_, k) => S.data[k] });
export const STAGE_C = { new:'#86aaff', booking:'#7fd6ff', noanswer:'#ffc98a', thinking:'#d6b8ff', expensive:'#e8a87c', talk:'#f6b955', call:'#f6b955', offer:'#ad92ff', invoice:'#58d6c9', won:'#86db8f', paid:'#86db8f', lost:'#ff8d8d', unfit:'#c9a7a0', wrongnum:'#e39a9a', dup:'#a9a29c' };
export const PAL = ['#86aaff', '#f6b955', '#ad92ff', '#58d6c9', '#86db8f', '#ff8d8d', '#ff9fd6', '#d8cfc8'];
export const G = ['amber', 'indigo', 'crimson', 'emerald', 'teal', 'magenta', 'blue', 'purple'];
export const HC = { amber:'#c98a1e', indigo:'#4b40d2', crimson:'#c0323f', emerald:'#3e8c1f', teal:'#138a85', magenta:'#b4287f', blue:'#2b5fd0', purple:'#6c31d2' };
export const hashG = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 997; return G[h % G.length]; };
export function stages() {
  // The server sends the editable list (id, name, kind, system); the old map stays as a fallback.
  if (Array.isArray(D.crm?.stageList) && D.crm.stageList.length) {
    const sl = D.crm.stageList.map((s, i) => ({ ...s, name: clean(s.name) || String(s.id), c: STAGE_C[s.id] || PAL[i % PAL.length] }));
    NEG.splice(0, NEG.length, ...sl.filter((s) => s.kind === 'lost').map((s) => s.id));
    CLOSED.splice(0, CLOSED.length, 'paid', ...sl.filter((s) => s.kind !== 'open').map((s) => s.id));
    return sl;
  }
  const st = D.crm?.stages || {};
  const list = Array.isArray(st) ? st.map((x) => (Array.isArray(x) ? { id:x[0], name:x[1] } : { id:x.id, name:x.name || x.title || x.id })) : Object.entries(st).map(([id, name]) => ({ id, name }));
  return list.map((s, i) => ({ ...s, name: clean(s.name) || String(s.id), c: STAGE_C[s.id] || PAL[i % PAL.length] }));
}
export const stageOf = (id) => stages().find((s) => s.id === id) || { id, name: clean(id) || 'без этапа', c:'#d8cfc8' };
// Filled from the stages' kinds (stages()); the defaults hold until the CRM loads.
export const NEG = ['lost', 'expensive', 'unfit', 'wrongnum', 'dup'];
export const CLOSED = ['won', 'paid', ...NEG];
export const clients = () => D.crm?.clients || [];
export const openDeals = () => clients().filter((c) => !CLOSED.includes(c.stage));
export const SRC_IC = (s = '') => (/telegram|tg|телеграм/i.test(s) ? 'send' : /insta/i.test(s) ? 'camera' : /сайт|site|web/i.test(s) ? 'globe' : /реклам|ads/i.test(s) ? 'megaphone' : /рекоменд|друг/i.test(s) ? 'users' : 'inbox');
// Sum of deals: in their own currency when they share one; mixed ones in rubles when rates are loaded
// (mixed: true, shown with «≈»), otherwise in the most common currency.
export function dealSum(list) {
  if (!list.length) return { v:0, cur:'RUB' };
  // One currency in the list: the sum stays in it, so a column of $ deals does not read in ₽ (audit 4.12.2026).
  const curs = new Set(list.map((c) => c.currency || 'RUB'));
  if (curs.size === 1) { const cur = [...curs][0]; return { v: list.reduce((a, c) => a + (Number(c.amount) || 0), 0), cur }; }
  if (rates()) return { v: list.reduce((a, c) => a + (toRub(Number(c.amount) || 0, c.currency || 'RUB') || 0), 0), cur:'RUB', mixed:true };
  const cur = list[0].currency || 'RUB';
  return { v: list.filter((c) => (c.currency || 'RUB') === cur).reduce((a, c) => a + (Number(c.amount) || 0), 0), cur };
}

export const nekit = () => { const ps = D.projects || []; return ps.find((p) => p.name === 'Главная сессия') || ps.find((p) => p.is_default); };
export const isNekit = (p) => p != null && nekit()?.id === p.id;
export const isHidden = (p) => listOf(dashboard().hidden).some((h) => sameName(h, p?.name));
export const teamMeta = (p) => (p && D.team?.[p.id]) || {};
export const projectPresets = () => listOf(dashboard().projects);
export const kindOf = (p) => teamMeta(p).kind || (projectPresets().some((x) => sameName(x?.name, p?.name)) ? 'project' : 'agent');
export const isProject = (p) => kindOf(p) === 'project';
export const isArchived = (p) => Boolean(teamMeta(p).archived);
export function projectOf(p) {
  if (!isProject(p)) return null;
  const d = projectPresets().find((x) => sameName(x?.name, p.name)) || {}, m = teamMeta(p);
  return { title: m.nick || d.title || p.name, about: m.job || d.about || clean(p.description).split(/[.:;(]/)[0] || 'Проект' };
}
export const dashboard = () => D.state?.dashboard || {};
export const featureEnabled = (key) => dashboard().features?.[key] !== false;
export const optionalAvailable = (key) => featureEnabled(OPTIONAL_FEATURES[key]) && !S.optionalMissing.has(key);
export const routeAvailable = (route) => placeOf(route) === 'marketing' ? optionalAvailable('mkt') :
  route === 'crm' ? optionalAvailable('crm') : route === 'finance/trading' ? optionalAvailable('trading') : true;
export const listOf = (v) => Array.isArray(v) ? v : [];
export const teamDefaults = (dept) => listOf(dashboard().team?.[dept]).filter((entry) => entry?.name);
export const ownerName = () => D.state?.owner || 'Владелец';
export const assistantName = () => dashboard().assistantName || D.state?.assistantName || 'Помощник';
export const empName = (p) => (isNekit(p) || isHidden(p) ? teamMeta(nekit()).nick || assistantName() : projectOf(p)?.title || teamEntry(p)?.nick || p.name);
export const shownProj = (p) => (p && isHidden(p) ? nekit() || p : p);
export const projById = (id) => shownProj((D.projects || []).find((x) => x.id === Number(id)));
export const projByName = (n) => shownProj((D.projects || []).find((x) => projMatch(x.name, n)));
export const idsOf = (p) => (isNekit(p) ? (D.projects || []).filter((x) => x.id === p.id || isHidden(x)).map((x) => x.id) : [p.id]);
export const running = () => D.state?.running || D.home?.running || [];
export const asked = () => (D.home?.asked || []).filter((a) => !S.gone.has(`a${a.id}`));
export const lastAt = (p) => p.last?.finished_at || p.last?.started_at || 0;
export const projMatch = (a, b) => { a = String(a || '').toLowerCase().trim(); b = String(b || '').toLowerCase().trim(); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)))); };
export const worklog = () => (Array.isArray(D.worklog) ? D.worklog : D.worklog?.items || []);
export function weekRuns(p) {
  const since = Date.now() - 7 * 864e5;
  const n = worklog().filter((w) => w.at > since && projMatch(w.project, p.name)).length;
  return Math.max(n, lastAt(p) > since ? 1 : 0);
}
export function empStatus(p) {
  const ids = idsOf(p);
  if (p.running || (D.projects || []).some((x) => x.running && ids.includes(x.id)) || running().some((r) => ids.includes(r.project_id))) return ['ok', 'работает'];
  if (asked().some((a) => ids.includes(a.project_id))) return ['wait', 'ждёт тебя'];
  return ['free', 'свободен'];
}
export const EMP_IC = [[/деньг|финанс/i, 'coins'], [/задач/i, 'tasks'], [/сайт/i, 'globe'], [/соцсет/i, 'camera'], [/реклам/i, 'megaphone'], [/трейд|крипт/i, 'chart'], [/сводк/i, 'doc'], [/входящ/i, 'inbox'], [/курс/i, 'cap'], [/проект/i, 'briefcase'], [/mainframe|мейнфрейм/i, 'settings']];
export const empIcon = (p) => (EMP_IC.find(([re]) => re.test(p.name)) || [0, 'ai'])[1];
export const empG = (p, i) => (isNekit(p) ? 'amber' : G[(i + 1) % G.length]);
export function empAva(p, g, s = 34) {
  if (isNekit(p)) return `<span class="ava spark" style="--s:${s}px" aria-hidden="true"><mf-spark size="${Math.max(24, s)}"></mf-spark></span>`;
  return `<span class="ava g-${g}" style="--s:${s}px" aria-hidden="true">${I(empIcon(p))}</span>`;
}
export const projectsSorted = () => {
  const ps = (D.projects || []).filter((p) => !isHidden(p) && !isProject(p) && !isArchived(p));
  return ps.sort((a, b) => (isNekit(b) - isNekit(a)) || ((b.running ? 1 : 0) - (a.running ? 1 : 0)) || (lastAt(b) - lastAt(a)));
};
export const projIndex = (p) => (D.projects || []).findIndex((x) => x.id === p.id);
// TEAM lookups: a project's place and role, and the employees of a place in TEAM order.
export const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
export function teamEntry(p) {
  let def = null;
  for (const place of Object.keys(DEPT_NAMES)) { const e = teamDefaults(place).find((x) => sameName(x.name, p.name)); if (e) { def = { place, ...e }; break; } }
  const m = teamMeta(p), own = Object.fromEntries(['nick', 'role', 'job', 'place'].filter((k) => m[k]).map((k) => [k, m[k]]));
  if (!def && !Object.keys(own).length) return null;
  return { place:'other', ...(def || {}), ...own };
}
// The department: the preset, then the agent's own card, then the marketing staff list.
export const placeOfAgent = (p) => { const e = teamEntry(p)?.place; return (e && e !== 'other' && e) || (DEPT_NAMES[teamMeta(p).dept] && teamMeta(p).dept)
  || (listOf(dashboard().marketingStaff).some((s) => sameName(s?.name, p?.name) || sameName(s?.name, teamMeta(p).nick)) ? 'marketing' : 'other'); };
export function roleOf(p) {
  if (isNekit(p)) { const m = teamMeta(p), r = m.role || 'Главный помощник', j = m.job || ASSISTANT_JOB.split(': ')[1]; return m.role || m.job ? (sameName(r, j) ? r : `${r}: ${j}`) : ASSISTANT_JOB; }
  if (isProject(p)) return projectOf(p).about;
  const e = teamEntry(p);
  if (e?.role || e?.job) return [e.role, e.job].filter(Boolean).join(': ');
  const d = clean(p.description).split(/[.:;(]/)[0].trim();
  return d ? (d.length > 44 ? `${d.slice(0, 42).trim()}…` : d) : 'Сотрудник';
}
export function teamOf(place) {
  if (!DEPT_NAMES[place] || place === 'other') return projectsSorted();
  const order = (p) => { const i = teamDefaults(place).findIndex((e) => sameName(e.name, p.name)); return i < 0 ? 99 : i; };
  return projectsSorted().filter((p) => !isNekit(p) && placeOfAgent(p) === place).sort((a, b) => order(a) - order(b));
}
