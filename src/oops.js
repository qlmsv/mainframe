// @ts-check
// Errors that must not stop the caller but must not vanish either (audit 6.12.2026: ~50 `.catch(() => {})`
// hid failed Telegram sends, bridge repairs and listeners). Kind 'warn' shows in the journal without
// feeding the error alerts (src/alerts.js); each place writes at most once per 10 minutes.
import { addLog } from './db.js';

const QUIET_MS = 10 * 60000;
const last = new Map(); // where -> time of the last entry

/** Writes one journal line for `where`, at most once per 10 minutes. Never throws. */
export function report(where, e, kind = 'warn') {
  const t = Date.now();
  if (t - (last.get(where) || 0) < QUIET_MS) return;
  last.set(where, t);
  const msg = e?.description || e?.message || String(e);
  try { addLog(kind, `${where}: ${String(msg).slice(0, 300)}`); } catch { /* the journal itself is down */ }
}

/** `.catch(logged('где'))`: keep going, but leave a trace. */
export const logged = (where, kind = 'warn') => (e) => report(where, e, kind);

// Telegram answers that mean "nothing to do": an edit that changed nothing, a message already gone,
// a button pressed too late. Everything else is worth a line.
const BENIGN = /not modified|not found|too old|can't be (deleted|edited)|MESSAGE_ID_INVALID|not enough rights|query ID is invalid/i;
/** `.catch(cosmetic('где'))` for edits, deletes and button answers whose failure only looks bad. */
export const cosmetic = (where) => (e) => { if (!BENIGN.test(String(e?.description || e?.message || e))) report(where, e); };
