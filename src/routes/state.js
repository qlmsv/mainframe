// HTTP API: the pult's state, sessions, journal, pause. Split out of web.js (6.12.2026).
import { browserSession, isLocal } from '../web-auth.js';
import { dashboardMetadata } from '../dashboard-config.js';
import { resolveUncertainSend } from '../outbox.js';
import { listSessions, revokeSession } from '../web-sessions.js';
import { ROOT, config } from '../config.js';
import { all, get, kvGet } from '../db.js';
import { stopAll, resumeAll, isPaused, activeRuns } from '../agent.js';
import { mcpSummary } from '../mcp.js';
import { healthState } from '../limits.js';
import { bridgeStates } from '../bridges.js';
import { listWork } from '../worklog.js';
import { tgState } from '../telegram-mcp.js';
import { botState, ownerId } from '../bot.js';
import { tunnelState } from '../tunnel.js';
import { voiceState } from '../voice.js';
import { mailState } from '../mail.js';
import { clientModules, modules } from '../modules.js';
import { modelState } from '../models.js';
import { route } from '../router.js';
import { gptState } from '../gpt.js';
import { adhdState } from '../adhd.js';

// Today's spend: runs started since local midnight (their own share, not the conversation's total).
// Short service calls (dispatcher, drafts, digests of memory) are not in runs and not counted.
function usageToday() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const x = get("SELECT COUNT(*) n, SUM(COALESCE(tokens_in,0) + COALESCE(tokens_out,0) + COALESCE(tokens_cache_read,0) + COALESCE(tokens_cache_write,0)) tokens, SUM(COALESCE(tokens_out,0)) out, SUM(COALESCE(cost,0)) cost FROM runs WHERE started_at >= ? AND status NOT IN ('queued')", d.getTime());
  return { runs: x.n || 0, tokens: x.tokens || 0, out: x.out || 0, cost: Math.round((x.cost || 0) * 100) / 100 };
}

function state(req) {
  const local = isLocal(req);
  return {
    paused: isPaused(),
    authError: kvGet('auth_error', null),
    usage: usageToday(),
    claude: healthState(),
    bridges: bridgeStates(),
    running: activeRuns(),
    counts: {
      inbox: get("SELECT COUNT(*) c FROM inbox WHERE status IN ('new','routed','error','send_uncertain')").c,
      projects: get('SELECT COUNT(*) c FROM projects').c,
      tasks: get('SELECT COUNT(*) c FROM tasks WHERE enabled = 1').c,
    },
    telegram: { enabled: config.tg.enabled, ...tgState },
    bot: { configured: Boolean(config.botToken), owner: Boolean(ownerId()), ...botState },
    tunnel: tunnelState,
    voice: { ...voiceState, language: config.whisper.language || 'ru' },
    mail: { ...mailState, enabled: config.mail.enabled },
    threads: { enabled: Boolean(config.threads.token) },
    gpt: { ...gptState(), webChat: config.pultChatEngine === 'gpt', botChat: config.botChatEngine === 'gpt' },
    adhd: adhdState(),
    mcp: mcpSummary(),
    workspace: config.workspaceDir,
    // Secrets are shown only on the Mac itself.
    pairingCode: local && !ownerId() ? config.pairingCode : null,
    offerUrl: config.owner.siteUrl || null,
    postUrl: config.owner.postUrl || null,
    owner: config.owner.name,
    timezone: config.timezone,
    publicUrl: config.publicUrl || null,
    currency: config.currency,
    model: modelState(),
    modules: clientModules(),
    dashboard: withPlan(dashboardMetadata(ROOT, config, modules.map((m) => m.name))),
  };
}

// The month's marketing plan saved from the pult wins over the one in personal/dashboard.json.
const withPlan = (d) => { const p = kvGet('mkt_plan', null); return p && typeof p === 'object' ? { ...d, marketingPlan: p } : d; };
route('GET', '/api/state', ({ req }) => state(req));
route('GET', '/api/sessions', ({ req }) => ({ sessions: listSessions(browserSession(req)) }));
route('GET', '/api/outbox/uncertain', () => all("SELECT id, channel, target, created_at FROM outbox WHERE status='uncertain' AND kind!='inbox_reply' ORDER BY created_at DESC LIMIT 40"));
route('POST', '/api/outbox/:id/reconcile', ({ p, body }) => {
  if (!get("SELECT id FROM outbox WHERE id=? AND kind!='inbox_reply'", Number(p.id))) return { ok:false, error:'Открой отправку во «Входящих»' };
  return { ok:resolveUncertainSend(Number(p.id), body.delivered) };
});
route('DELETE', '/api/sessions/:id', ({ p }) => ({ ok: revokeSession(String(p.id)) }));
route('GET', '/api/worklog', () => listWork({ days: 30, limit: 200 }));

route('GET', '/api/log', () => all('SELECT * FROM log ORDER BY id DESC LIMIT 200'));
route('POST', '/api/stop-all', () => { stopAll(); return { ok: true }; });
route('POST', '/api/resume', () => { resumeAll(); return { ok: true }; });
