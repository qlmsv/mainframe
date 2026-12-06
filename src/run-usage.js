// Spend and tokens of a run: the SDK reports running totals of the whole conversation, a run's
// own share is the difference from the session's previous run. Split out of agent.js (6.12.2026).
import { get } from './db.js';

export const modelName = (m) => (/sonnet/i.test(m || '') ? 'Sonnet' : /haiku/i.test(m || '') ? 'Haiku' : /opus/i.test(m || '') || !m ? 'Opus' : m);

// Spend: the SDK reports running totals of the whole conversation (a resumed or copied conversation
// starts from what its transcript saved). A run's own share is the difference with the totals the
// previous run of the same conversation ended with.
export function usageTotals(m) {
  const t = { in: 0, out: 0, cr: 0, cw: 0 };
  for (const u of Object.values(m.modelUsage || {})) {
    t.in += u.inputTokens || 0; t.out += u.outputTokens || 0; t.cr += u.cacheReadInputTokens || 0; t.cw += u.cacheCreationInputTokens || 0;
  }
  return t;
}
export function usageBase(projectId, sessionId, runId) {
  if (!sessionId) return { cost: 0, usage: { in: 0, out: 0, cr: 0, cw: 0 }, known: true };
  const prev = get('SELECT cost_total, usage_total FROM runs WHERE session_id = ? AND id < ? AND cost_total IS NOT NULL ORDER BY id DESC LIMIT 1', sessionId, runId);
  let usage = { in: 0, out: 0, cr: 0, cw: 0 };
  try { if (prev?.usage_total) usage = { ...usage, ...JSON.parse(prev.usage_total) }; } catch { /* old row */ }
  // A conversation from before token accounting: its totals are unknown, this run's tokens too.
  return { cost: prev?.cost_total || 0, usage, known: !prev || Boolean(prev.usage_total) };
}
export const minus = (a, b) => (a >= b ? a - b : a);
