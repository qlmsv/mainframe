// Конвейер (Kai 7.12.2026): «Идея → генерация контента → реклама → клиенты, агенты крутят его по кругу,
// на Главной схема, чтобы наглядно следить». Четыре этапа, у каждого свой агент отдела маркетинга.
// Раз в 10 минут (с 8 до 22 по времени Кая) конвейер смотрит, где есть работа, и будит агента этого этапа
// одним прогоном с короткой задачей и цифрами. Работа тянется с конца: этап запускается, только когда ему
// есть что делать, и не чаще своего интервала и дневного лимита, чтобы не жечь подписку впустую.
// Круг замыкается: этап «Идеи» получает, какие посты и источники принесли заявки, и ищет похожее.
// Деньги и публикации по-прежнему только после «да» Кая: реклама встаёт в «ждёт Кая», посты тоже.
// Никаких обращений к Маку: агенты с проектом на Маке пропускаются, прогоны идут без инструментов Мака.
import { ROOT, config } from './config.js';
import { all, get, run, now, kvGet, kvSet, addLog } from './db.js';
import { bus } from './bus.js';
import { dashboardMetadata } from './dashboard-config.js';
import { startRun, onRunFinished, isPaused } from './agent.js';
import { breakerOpen } from './limits.js';
import { isMacProject } from './mac-runner.js';
import { findRoute } from './router.js';
import * as mkt from './mkt.js';

const H = 3600000, DAY = 24 * H;
const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const low = (s) => String(s || '').trim().toLowerCase();
const cnt = (sql, ...a) => get(sql, ...a)?.n || 0;
export const PREFIX = '[Конвейер';

// Этапы по порядку. dept: отдел из marketingStaff (personal/dashboard.json), prefer: кого из отдела брать
// первым. every: не чаще; perDay: не больше прогонов этапа за день.
export const STAGES = [
  { key: 'idea', name: 'Идеи', dept: 'product', prefer: ['Разведка конкурентов'], every: 5 * H, perDay: 2, nav: 'marketing/ideas' },
  { key: 'content', name: 'Контент', dept: 'content', prefer: ['Автор текстов', 'Контент'], every: 3 * H, perDay: 4, nav: 'marketing/analytics' },
  { key: 'ads', name: 'Реклама', dept: 'growth', prefer: ['Привлечение'], every: 4 * H, perDay: 3, nav: 'marketing/analytics' },
  { key: 'clients', name: 'Клиенты', dept: 'crm', prefer: ['CRM-маркетинг'], every: 2 * H, perDay: 6, nav: 'crm' },
];
export const stageOf = (key) => STAGES.find((s) => s.key === key) || null;
export const HOURS = [8, 22]; // с 8:00 до 22:00 по времени Кая (процесс живёт в OWNER_TZ)
export const POSTS_PER_DAY = 3; // Threads, LinkedIn, Telegram-канал
const IDEA_DAYS = 3; // идея из топа свежая три дня

/* ---------- Реклама: единицы конвейера (креатив из поста → «да» Кая → идёт → стоп) ---------- */
// Дневные показы и переходы живут в src/social.js (kv mkt_ads); здесь сами кампании и их итог.
export const CAMP_ST = ['ждёт Кая', 'одобрена', 'идёт', 'стоп', 'отказ'];
const int = (v) => (v == null || v === '' ? null : Math.max(0, Math.round(Number(v)) || 0));
const money = (v) => (v == null || v === '' ? null : Math.max(0, Math.round(Number(v) * 100) / 100 || 0));
export function addCampaign({ title, network = '', post_id = null, text = '', audience = '', budget = null, currency = '', author = '' }) {
  if (!String(title || '').trim()) throw new Error('Нужно название кампании');
  if (post_id != null && !mkt.postById(post_id)) throw new Error('Нет такого поста');
  const open = all("SELECT title FROM mkt_campaigns WHERE status IN ('ждёт Кая', 'одобрена', 'идёт')");
  if (open.some((r) => low(r.title) === low(title))) throw new Error('Такая кампания уже есть');
  const t = now();
  const r = run(`INSERT INTO mkt_campaigns (title, network, post_id, text, audience, budget, currency, status, author, at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'ждёт Кая', ?, ?, ?)`, clip(title, 160), clip(low(network), 40), post_id == null ? null : Number(post_id),
  clip(text, 4000), clip(audience, 600), money(budget), clip(String(currency || config.currency || '').toUpperCase(), 3), clip(author, 60), t, t);
  bus.change('pipeline');
  return campaignById(Number(r.lastInsertRowid));
}
export const campaignById = (id) => get('SELECT * FROM mkt_campaigns WHERE id = ?', Number(id));
// «одобрена» и «отказ» ставит Кай (пульт); агент ставит «идёт» только после «одобрена».
export function updateCampaign(id, { status, spend, clicks, leads, url, note } = {}, { byOwner = false } = {}) {
  const c = campaignById(id);
  if (!c) throw new Error('Нет такой кампании');
  if (status != null && !CAMP_ST.includes(status)) throw new Error(`Статусы: ${CAMP_ST.join(', ')}`);
  if (!byOwner && ['одобрена', 'отказ'].includes(status) && status !== c.status) throw new Error('Одобряет или отклоняет рекламу только Кай (в пульте)');
  if (!byOwner && status === 'идёт' && !['одобрена', 'идёт', 'стоп'].includes(c.status)) throw new Error('Запустить можно только одобренную Каем кампанию');
  const st = status ?? c.status, t = now();
  run(`UPDATE mkt_campaigns SET status = ?, spend = ?, clicks = ?, leads = ?, url = ?, note = ?, started_at = ?, stopped_at = ?, approved_at = ?, updated_at = ? WHERE id = ?`,
    st, spend != null ? money(spend) : c.spend, clicks != null ? int(clicks) : c.clicks, leads != null ? int(leads) : c.leads,
    url != null ? clip(url, 300) : c.url, note != null ? clip(note, 600) : c.note,
    st === 'идёт' ? c.started_at || t : c.started_at, st === 'стоп' ? c.stopped_at || t : c.stopped_at,
    (st === 'одобрена' || (st === 'идёт' && byOwner)) && !c.approved_at ? t : c.approved_at, t, c.id);
  bus.change('pipeline');
  return campaignById(c.id);
}
// Открытые и закрытые за 30 дней.
export const campaigns = (at = Date.now()) => all(`SELECT c.*, p.network post_network FROM mkt_campaigns c LEFT JOIN mkt_posts p ON p.id = c.post_id
  WHERE c.status IN ('ждёт Кая', 'одобрена', 'идёт') OR c.updated_at > ? ORDER BY c.status = 'ждёт Кая' DESC, c.updated_at DESC LIMIT 100`, at - 30 * DAY);

/* ---------- Клиенты: CRM модуля personal/crm через его же маршрут, без сети ---------- */
export async function crmSnapshot(at = Date.now()) {
  const r = findRoute('GET', '/api/crm');
  if (!r) return null;
  try {
    const d = await r.handler({ url: new URL('http://local/api/crm'), p: {}, body: {}, query: {}, who: 'pipeline' });
    const list = Array.isArray(d?.clients) ? d.clients.filter((c) => c.stage !== 'dup') : [];
    const kinds = new Map((Array.isArray(d?.stageList) ? d.stageList : []).map((s) => [s.id, s.kind]));
    const kind = (s) => kinds.get(s) || (['won', 'paid'].includes(s) ? 'won' : ['lost', 'expensive', 'unfit', 'wrongnum'].includes(s) ? 'lost' : 'open');
    const t = (c) => Number(c.created_at || c.createdAt || c.at || 0) || Date.parse(c.created_at || c.date || '') || 0;
    const won = (c) => ['won', 'paid'].includes(c.stage) || kind(c.stage) === 'won';
    const open = list.filter((c) => !won(c) && kind(c.stage) === 'open');
    return { open: open.length, new7: list.filter((c) => t(c) > at - 7 * DAY).length, won: list.filter(won).length, total: list.length };
  } catch (e) {
    addLog('error', `Конвейер: CRM не прочиталась (${clip(e.message, 120)})`);
    return null;
  }
}

/* ---------- Кто на каком этапе ---------- */
// Переопределение из пульта: kv pipeline_agents { idea: 'Имя проекта' }.
export function agentFor(stage, dash = dashboardMetadata(ROOT, config)) {
  const s = stageOf(stage);
  const byName = (n) => get('SELECT id, name, cwd FROM projects WHERE name = ?', n) || all('SELECT id, name, cwd FROM projects').find((p) => low(p.name) === low(n));
  const set = kvGet('pipeline_agents', {})?.[stage];
  if (set) { const p = byName(set); if (p) return p; }
  const names = (dash.marketingStaff || []).filter((x) => x?.department === s.dept).map((x) => x.name)
    .sort((a, b) => ((s.prefer.indexOf(a) + 1) || 99) - ((s.prefer.indexOf(b) + 1) || 99));
  for (const n of names) { const p = byName(n); if (p) return p; }
  return null;
}
const nickOf = (p, dash) => {
  if (!p) return '';
  const m = kvGet('team_meta', {})[p.id] || {};
  const def = Object.values(dash.team || {}).flat().find((e) => low(e?.name) === low(p.name));
  return m.nick || def?.nick || p.name;
};

/* ---------- Состояние конвейера: сколько на этапе, что застряло, кто что делает ---------- */
const PROMPT_RE = /^\[(?:Конвейер · ([^\]]+)|Задача по расписанию «(.+?)»)\]\s*/;
export const shortPrompt = (p) => { const m = PROMPT_RE.exec(p || ''); return m ? (m[1] ? `Конвейер: ${m[1]}` : `⏰ ${m[2]}`) : clip(String(p || '').replace(/^\[[^\]]*\]\s*/, '').replace(/\s+/g, ' '), 120); };

export function counts(at = Date.now()) {
  const d = mkt.today(at), week = at - 7 * DAY;
  const fresh = at - IDEA_DAYS * DAY;
  // Запас идей: банк идей (mkt_video «новая», по которой ещё нет поста) и свежий топ конкурентов, ещё не взятый ни в банк, ни в пост.
  const unused = cnt(`SELECT COUNT(*) n FROM mkt_top t WHERE t.at > ? AND NOT EXISTS (SELECT 1 FROM mkt_posts p WHERE p.top_id = t.id)
    AND NOT EXISTS (SELECT 1 FROM mkt_video v WHERE v.top_id = t.id)`, fresh)
    + cnt("SELECT COUNT(*) n FROM mkt_video v WHERE v.status = 'новая' AND NOT EXISTS (SELECT 1 FROM mkt_posts p WHERE p.idea_id = v.id)");
  const st = (s) => cnt('SELECT COUNT(*) n FROM mkt_posts WHERE status = ?', s);
  const camp = (s) => cnt('SELECT COUNT(*) n FROM mkt_campaigns WHERE status = ?', s);
  const topToday = cnt('SELECT COUNT(*) n FROM mkt_top WHERE day = ?', d);
  const videos = cnt("SELECT COUNT(*) n FROM mkt_video WHERE status = 'снять'");
  const postsToday = cnt("SELECT COUNT(*) n FROM mkt_posts WHERE day = ? AND status != 'отказ'", d);
  const published7 = cnt("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'вышел' AND COALESCE(published_at, updated_at) > ?", week);
  // Вышедший пост с цифрами за 14 дней без своей кампании: кандидат в рекламу.
  const adable = cnt(`SELECT COUNT(*) n FROM mkt_posts p WHERE p.status = 'вышел' AND COALESCE(p.published_at, p.updated_at) > ?
    AND NOT EXISTS (SELECT 1 FROM mkt_campaigns c WHERE c.post_id = p.id)`, at - 14 * DAY);
  const leads7 = (get("SELECT SUM(leads) n FROM mkt_posts WHERE status = 'вышел' AND COALESCE(published_at, updated_at) > ?", week)?.n || 0)
    + (get('SELECT SUM(leads) n FROM mkt_campaigns WHERE updated_at > ?', week)?.n || 0);
  return {
    idea: { unused, topToday, videos, made7: cnt('SELECT COUNT(*) n FROM mkt_top WHERE at > ?', week) },
    content: { draft: st('черновик'), waiting: st('ждёт Кая'), approved: st('одобрен'), today: postsToday, published7 },
    ads: { waiting: camp('ждёт Кая'), approved: camp('одобрена'), live: camp('идёт'), adable,
      spend30: get("SELECT SUM(spend) n FROM mkt_campaigns WHERE updated_at > ?", at - 30 * DAY)?.n || 0 },
    leads7,
  };
}

// Застряло: короткая строка на этапе (как у mkt.alerts, но разложено по этапам конвейера).
export function stuck(c, at = Date.now()) {
  const old = (sql, ms) => cnt(sql, at - ms);
  const out = { idea: [], content: [], ads: [], clients: [] };
  const h = new Date(at).getHours();
  if (h >= 10 && !c.idea.unused && !c.idea.topToday) out.idea.push('Нет свежих идей: контенту не из чего писать');
  const wait = old("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'ждёт Кая' AND updated_at < ?", DAY);
  if (wait) out.content.push(`${wait} ждут твоего «да» больше суток`);
  const appr = old("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'одобрен' AND COALESCE(approved_at, updated_at) < ?", DAY);
  if (appr) out.content.push(`${appr} одобрены, но не вышли больше суток`);
  const drafts = old("SELECT COUNT(*) n FROM mkt_posts WHERE status = 'черновик' AND at < ?", 2 * DAY);
  if (drafts) out.content.push(`${drafts} черновиков старше двух дней`);
  const cw = old("SELECT COUNT(*) n FROM mkt_campaigns WHERE status = 'ждёт Кая' AND updated_at < ?", DAY);
  if (cw) out.ads.push(`${cw} ждут твоего «да» на бюджет больше суток`);
  const ca = old("SELECT COUNT(*) n FROM mkt_campaigns WHERE status = 'одобрена' AND COALESCE(approved_at, updated_at) < ?", DAY);
  if (ca) out.ads.push(`${ca} одобрены, но не запущены`);
  const blind = old("SELECT COUNT(*) n FROM mkt_campaigns WHERE status = 'идёт' AND updated_at < ?", 2 * DAY);
  if (blind) out.ads.push(`${blind} идут без свежих цифр больше двух суток`);
  if (c.content.published7 && !c.ads.live && !c.ads.waiting && !c.ads.approved) out.ads.push('Посты выходят, а рекламы нет');
  return out;
}

const running = () => all(`SELECT r.id, r.project_id, r.prompt, r.status, r.started_at FROM runs r WHERE r.status IN ('running', 'queued') ORDER BY r.id`);
const lastMove = (stage) => get('SELECT * FROM pipeline_moves WHERE stage = ? ORDER BY id DESC LIMIT 1', stage);
const movesToday = (stage, at) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return cnt('SELECT COUNT(*) n FROM pipeline_moves WHERE stage = ? AND at >= ?', stage, d.getTime()); };
export const isOn = () => kvGet('pipeline_on', true) !== false;

export async function pipelineState(at = Date.now()) {
  const dash = dashboardMetadata(ROOT, config), c = counts(at), s = stuck(c, at), crm = await crmSnapshot(at);
  if (crm && crm.open && !crm.new7 && c.leads7 === 0) s.clients.push('За неделю ни одной новой заявки');
  const live = running();
  const stages = STAGES.map((st) => {
    const ag = agentFor(st.key, dash), last = lastMove(st.key);
    const busy = ag ? live.filter((r) => r.project_id === ag.id).map((r) => ({ id: r.id, status: r.status, what: shortPrompt(r.prompt), since: r.started_at })) : [];
    const why = needs(st.key, c, crm, at);
    return { key: st.key, name: st.name, nav: st.nav, agent: ag ? { id: ag.id, name: nickOf(ag, dash), project: ag.name, mac: isMacProject(ag.cwd) } : null,
      busy, stuck: s[st.key], need: why, today: movesToday(st.key, at), perDay: st.perDay, last: last && { at: last.at, status: last.status, reason: last.reason, result: last.result, run_id: last.run_id } };
  });
  return { on: isOn(), hours: HOURS, at, counts: c, crm, stages,
    moves: all('SELECT id, stage, agent, reason, status, result, run_id, at FROM pipeline_moves ORDER BY id DESC LIMIT 12'),
    campaigns: campaigns(at) };
}

/* ---------- Когда этапу есть работа ---------- */
// Строка «почему сейчас» или пусто. Чистые правила на цифрах counts(): проверяются в test/pipeline.test.js.
export function needs(stage, c, crm = null) {
  if (stage === 'idea') {
    if (c.idea.unused < POSTS_PER_DAY && c.idea.topToday < 5) return `свежих идей в запасе ${c.idea.unused}, контенту нужно ${POSTS_PER_DAY} в день`;
    return '';
  }
  if (stage === 'content') {
    if (c.content.approved) return `одобрено и ждёт выхода: ${c.content.approved}`;
    if (c.content.today < POSTS_PER_DAY && c.idea.unused && c.content.draft + c.content.waiting < 6) return `сегодня постов ${c.content.today} из ${POSTS_PER_DAY}, идей в запасе ${c.idea.unused}`;
    if (c.content.draft) return `черновиков не на одобрении: ${c.content.draft}`;
    return '';
  }
  if (stage === 'ads') {
    if (c.ads.approved) return `одобрено Каем и не запущено: ${c.ads.approved}`;
    if (c.ads.live) return `идёт кампаний: ${c.ads.live}, обновить цифры и решить, что крутить дальше`;
    if (c.ads.adable && c.ads.waiting < 2) return `вышедших постов без рекламы: ${c.ads.adable}`;
    return '';
  }
  if (stage === 'clients') {
    if (crm?.open) return `открытых заявок: ${crm.open}`;
    if (c.leads7) return `заявок с постов и рекламы за неделю: ${c.leads7}`;
    return '';
  }
  return '';
}

/* ---------- Задача агенту на этапе ---------- */
const RULES = `Правила конвейера: публикация и трата денег только после «да» Кая (пост в «ждёт Кая», реклама через mkt_campaign_add встаёт в «ждёт Кая»). Людям сам не пиши: черновики сообщений клиентам только карточкой Каю. Мак и браузер не трогай. Сделай свою часть за один прогон и коротко отчитайся через mkt_report (2–4 строки, с цифрами). Если Каю ничего не нужно решать, закончи ответ строкой [[тихо]].`;
const TASK = {
  idea: 'Пополни банк идей. Возьми каналы конкурентов (kv content_competitors или свой список), mkt_rivals_rank, лучшие положи через mkt_top_add (3–5 штук), а 2–3 самые сильные темы сразу в банк идей (mkt_video_add с top_id: тема, зацепка, 3 мысли). Смотри, что принесло заявки (ниже): ищи похожие темы.',
  content: 'Двигай контент. Сначала одобренные Каем посты: опубликуй в Telegram-канал, где можешь, и отметь «вышел» (mkt_post_update); остальные сети публикует Кай, напомни одной строкой. Потом черновики отправь на одобрение («ждёт Кая»). Если сегодня постов меньше нормы, напиши недостающие из банка идей (mkt_videos, статус «новая»; mkt_styles: стиль по кругу; mkt_post_add с idea_id) и сразу поставь «ждёт Кая».',
  ads: 'Двигай рекламу. Одобренные Каем кампании запусти, если есть доступ к рекламному кабинету, и поставь «идёт» (mkt_campaign_update); нет доступа: одна строка Каю, что запустить. Идущим обнови расход, переходы и заявки; дорогую заявку останови («стоп») с причиной. Если вышедшие посты без рекламы и на одобрении меньше двух кампаний, предложи кампанию из лучшего по реакциям поста (mkt_campaign_add: пост, аудитория, текст, бюджет на 3 дня).',
  clients: 'Двигай клиентов. Пройди открытые заявки в CRM: кому нужен следующий шаг, у кого просрочено, кого записать на созвон. Сообщения людям только черновиком карточкой Каю. Отметь, откуда пришли новые заявки: если с поста или кампании, допиши заявки к ним (mkt_post_update leads, mkt_campaign_update leads), чтобы конвейер знал, что работает.',
};
export function factsText(c, crm, at = Date.now()) {
  const best = mkt.bestPosts({ at, limit: 3 }).map((p) => `#${p.id} ${p.network}${p.style ? ` (${p.style})` : ''}: заявки ${p.leads || 0}, реакции ${p.reactions || 0}, просмотры ${p.views}`).join('; ');
  return [
    `Идеи: в запасе ${c.idea.unused} (банк идей и свежий топ), топ сегодня ${c.idea.topToday}, отобрано Каем к съёмке ${c.idea.videos}.`,
    `Контент: черновики ${c.content.draft}, ждут Кая ${c.content.waiting}, одобрены ${c.content.approved}, сегодня написано ${c.content.today}, вышло за 7 дней ${c.content.published7}.`,
    `Реклама: ждут Кая ${c.ads.waiting}, одобрены ${c.ads.approved}, идут ${c.ads.live}, постов без рекламы ${c.ads.adable}, расход за 30 дней ${Math.round(c.ads.spend30)}.`,
    `Клиенты: ${crm ? `открытых заявок ${crm.open}, новых за 7 дней ${crm.new7}, оплатили ${crm.won}` : 'CRM не подключена'}; заявок с постов и рекламы за 7 дней ${c.leads7}.`,
    best ? `Что приносит заявки (лучшие посты 30 дней): ${best}.` : 'Лучших постов с цифрами пока нет.',
  ].join('\n');
}
export function promptFor(stage, why, c, crm, at = Date.now()) {
  const s = stageOf(stage);
  return `${PREFIX} · ${s.name}] Конвейер Идеи → Контент → Реклама → Клиенты крутится по кругу, сейчас твой этап «${s.name}». Почему: ${why}.

Цифры конвейера:
${factsText(c, crm, at)}

Задача: ${TASK[stage]}

${RULES}`;
}

/* ---------- Ход конвейера ---------- */
// Один ход: каждому этапу с работой, свободным агентом и вышедшим интервалом по прогону. force: этап из пульта.
export async function tick({ at = Date.now(), force = '' } = {}) {
  const started = [];
  if (!force && (!isOn() || isPaused() || breakerOpen())) return started;
  const h = new Date(at).getHours();
  if (!force && (h < HOURS[0] || h >= HOURS[1])) return started;
  const c = counts(at), crm = await crmSnapshot(at);
  const busy = new Set(running().map((r) => r.project_id));
  for (const s of STAGES) {
    if (force && force !== s.key) continue;
    const why = needs(s.key, c, crm) || (force ? 'Кай запустил этап из пульта' : '');
    if (!why) continue;
    const ag = agentFor(s.key);
    if (!ag) { if (force) throw new Error(`На этапе «${s.name}» нет агента`); continue; }
    if (isMacProject(ag.cwd)) { if (force) throw new Error(`${ag.name} работает на Маке, конвейер его не будит`); continue; }
    if (busy.has(ag.id)) { if (force) throw new Error(`${ag.name} сейчас занят`); continue; }
    const last = lastMove(s.key);
    if (!force && last && at - last.at < s.every) continue;
    if (!force && movesToday(s.key, at) >= s.perDay) continue;
    const runId = startRun({ projectId: ag.id, prompt: promptFor(s.key, why, c, crm, at), origin: 'cron' });
    run("INSERT INTO pipeline_moves (stage, project_id, agent, run_id, reason, status, at) VALUES (?, ?, ?, ?, ?, 'идёт', ?)", s.key, ag.id, ag.name, runId, clip(why, 200), at);
    busy.add(ag.id);
    started.push({ stage: s.key, runId });
  }
  if (started.length) { addLog('cron', `Конвейер: ${started.map((x) => x.stage).join(', ')}`); bus.change('pipeline'); }
  return started;
}

// Итог прогона ложится в ход: первая содержательная строка ответа.
export function onFinished(r) {
  const m = get('SELECT id FROM pipeline_moves WHERE run_id = ?', r.id);
  if (!m) return;
  const line = String(r.result || '').split('\n').map((l) => l.replace(/\[\[[^\]]*\]\]/g, '').replace(/[*_#`>]/g, '').trim()).find(Boolean) || '';
  run('UPDATE pipeline_moves SET status = ?, result = ?, done_at = ? WHERE id = ?', r.status === 'done' ? 'готово' : 'ошибка', clip(line, 240), now(), m.id);
  bus.change('pipeline');
}

export function setOn(on) { kvSet('pipeline_on', Boolean(on)); bus.change('pipeline'); return { on: isOn() }; }

let timer = null;
export function startPipeline({ everyMs = 10 * 60000 } = {}) {
  onRunFinished((r) => { try { onFinished(r); } catch (e) { addLog('error', `Конвейер: ${e.message}`); } });
  const go = () => tick().catch((e) => addLog('error', `Конвейер: ${clip(e.message, 200)}`));
  const first = setTimeout(go, 60000); first.unref?.();
  timer = setInterval(go, everyMs); timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); timer = null; };
}
