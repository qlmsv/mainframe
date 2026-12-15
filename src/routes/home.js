// HTTP API: the home screen and finance. Split out of web.js (6.12.2026).
import { config } from '../config.js';
import { all, get } from '../db.js';
import { financeSummary, addExpense, deleteExpense, rates } from '../finance.js';
import * as memory from '../memory.js';
import { askedRuns } from '../focus.js';
import { route } from '../router.js';
import { schoolSummary } from '../school.js';
import { adsTotals, socialStats } from '../social.js';
import { NET_IDS, socialNet } from '../social-net.js';

// Finance: expenses from bank mails, receipts and manual entries.
route('GET', '/api/finance', async () => ({ ...financeSummary(), rates: await rates() }));

// Главная: подписчики и просмотры соцсетей (Metricool, по запросу, 6 часов в kv) и показы рекламы.
route('GET', '/api/social', async ({ url }) => ({ ...(await socialStats({ fresh: url.searchParams.get('fresh') === '1' })), ads: adsTotals() }));
// Страница одной сети во вкладке «Маркетинг»: больше цифр за 30 дней (6 часов в kv social_net_<сеть>).
route('GET', '/api/social/:net', async ({ p, url }) => {
  if (!NET_IDS.includes(p.net)) throw new Error('Такой соцсети нет');
  return socialNet(p.net, { fresh: url.searchParams.get('fresh') === '1' });
});

// The paid Telegram school: its own service, read from its database file.
route('GET', '/api/school', () => schoolSummary());

// The home screen in one request: money, what runs now (with progress), what waits for the owner.
const PROGRESS_RE = /(\d+)\s*\/\s*(\d+)\s*(готов|сделан|done)?/i;
function runProgress(runId) {
  // The session reports «N/M готово» through notify_owner: the latest such message is the progress.
  const ev = all("SELECT content FROM run_events WHERE run_id = ? AND kind = 'tool' AND content LIKE '%notify_owner%' ORDER BY id DESC LIMIT 20", runId);
  for (const e of ev) {
    let text = '';
    try { text = JSON.parse(e.content).input || ''; } catch { text = e.content; }
    const m = PROGRESS_RE.exec(text);
    if (m && Number(m[2]) > 1 && Number(m[1]) <= Number(m[2])) return { n: Number(m[1]), m: Number(m[2]), text: text.replace(/[*_#`]/g, '').replace(/\s+/g, ' ').slice(0, 140) };
  }
  const steps = get("SELECT COUNT(*) c FROM run_events WHERE run_id = ? AND kind = 'tool'", runId).c;
  // A background run's last held message (notify_owner kept for the end) shows as its stage.
  const held = get("SELECT content FROM run_events WHERE run_id = ? AND kind = 'notify' ORDER BY id DESC LIMIT 1", runId)?.content;
  return held ? { steps, text: held.replace(/\[\[[^\]]*\]\]/g, '').replace(/[*_#`>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) } : { steps };
}
route('GET', '/api/home', async () => {
  const running = all(`SELECT r.id, r.status, r.prompt, r.origin, r.started_at, p.name project, p.id project_id FROM runs r JOIN projects p ON p.id = r.project_id
    WHERE r.status IN ('running', 'queued') ORDER BY r.status = 'running' DESC, r.id`).map((r) => ({
    ...r, prompt: /^\[Задача по расписанию «(.+?)»\]/.test(r.prompt || '') ? `⏰ ${/^\[Задача по расписанию «(.+?)»\]/.exec(r.prompt)[1]}` : String(r.prompt || '').replace(/^\[[^\]]*\]\s*/, '').replace(/^Фоновая задача[^:]*:\s*/i, '').replace(/\s+/g, ' ').slice(0, 160), progress: runProgress(r.id),
  }));
  // Answers that ended with buttons and got no reply in that project afterwards (src/focus.js, also /wait).
  const asked = askedRuns();
  // Just finished (20 minutes): the home screen shows them as done or failed for a while.
  const recent = all(`SELECT r.id, r.status, r.prompt, r.started_at, r.finished_at, p.name project, p.id project_id FROM runs r JOIN projects p ON p.id = r.project_id
    WHERE r.status IN ('done', 'error') AND r.finished_at > ? AND r.origin != 'inbox' ORDER BY r.finished_at DESC LIMIT 3`, Date.now() - 20 * 60000)
    .map((r) => ({ ...r, prompt: /^\[Задача по расписанию «(.+?)»\]/.test(r.prompt || '') ? `⏰ ${/^\[Задача по расписанию «(.+?)»\]/.exec(r.prompt)[1]}` : String(r.prompt || '').replace(/^\[[^\]]*\]\s*/, '').replace(/\s+/g, ' ').slice(0, 160), progress: {} }));
  return {
    running, asked, recent,
    pendingMemory: memory.listPending().map((n) => ({ name: n.name, title: n.title })),
    inboxOpen: get("SELECT COUNT(*) c FROM inbox WHERE status IN ('new','routed','error','done','send_uncertain')").c,
  };
});
route('POST', '/api/finance', ({ body }) => {
  if (!(Number(body.amount) > 0)) throw new Error('Нужна сумма');
  return addExpense({ amount: Number(body.amount), currency: body.currency || config.currency, merchant: String(body.merchant || '').slice(0, 120), category: body.category || undefined, note: String(body.note || '').slice(0, 300), at: body.at ? Date.parse(body.at) : undefined, source: 'вручную' });
});
route('DELETE', '/api/finance/:id', ({ p }) => deleteExpense(Number(p.id)));
