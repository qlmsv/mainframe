// HTTP API: Входящие. Split out of web.js (6.12.2026).
import { config } from '../config.js';
import { cancelSend, getSend } from '../outbox.js';
import { all } from '../db.js';
import { forwardItem, queueInboxReply, replyItem, ignoreItem, classify, restoreItem, chatHistory, suggestReply, getItem, resolveUncertainReply, recentChats, setChatIgnored, markRead } from '../dispatcher.js';
import { route } from '../router.js';

route('GET', '/api/outbox/replies', () => all(`SELECT o.id, o.due_at, i.name, i.id AS item_id
  FROM outbox o JOIN inbox i ON i.id = CASE WHEN json_valid(o.payload) THEN json_extract(o.payload, '$.id') END
  WHERE o.kind = 'inbox_reply' AND o.status = 'pending' ORDER BY o.due_at`));
route('POST', '/api/outbox/replies/:id/cancel', ({ p }) => {
  const row = getSend(Number(p.id));
  if (row?.kind !== 'inbox_reply' || !cancelSend(row.id)) throw new Error('Отмена недоступна. Проверь статус ответа во входящих');
  return { ok: true };
});

route('GET', '/api/inbox', ({ url }) => {
  const filter = url.searchParams.get('filter') || 'open';
  // The pult feed asks for everything (quiet items too, they are most of the inbox), up to 300.
  const limit = Math.min(300, Math.max(1, Number(url.searchParams.get('limit')) || 100));
  const where = filter === 'open' ? "WHERE status IN ('new','routed','error','done','forwarded','send_uncertain')" : '';
  const rows = all(`SELECT * FROM inbox ${where} ORDER BY created_at DESC, id DESC LIMIT ?`, limit).map((i) => ({ ...i, decision: i.decision ? JSON.parse(i.decision) : null }));
  // lite=1 (the pult feed): 300 rows were 625 KB on every page load (audit 28.11.2026). The list gets the
  // first 400 characters and the meta without the chat context; GET /api/inbox/:id gives the whole message.
  if (url.searchParams.get('lite') !== '1') return rows;
  return rows.map((i) => {
    let meta = i.meta;
    try { const m = JSON.parse(i.meta || '{}'); delete m.before; delete m.samples; meta = JSON.stringify(m); } catch { /* keep as is */ }
    const text = String(i.text || '');
    const draftCut = String(i.draft || '').length > 400;
    // A preview must never masquerade as sendable text, even on an older cached client.
    return { ...i, meta, text: text.slice(0, 400), cut: text.length > 400 || draftCut, draftCut, draft: draftCut ? null : i.draft, decision: i.decision ? { action: i.decision.action, summary: i.decision.summary, auto: i.decision.auto, rule: i.decision.rule } : null };
  });
});
route('GET', '/api/inbox/:id', ({ p }) => { const i = getItem(Number(p.id)); if (!i) throw new Error('Сообщение не найдено'); return { ...i, decision: i.decision ? JSON.parse(i.decision) : null }; });
route('GET', '/api/inbox-rules', async () => (await import('../inbox-rules.js')).listRules());
route('DELETE', '/api/inbox-rules/:id', async ({ p }) => (await import('../inbox-rules.js')).deleteRule(Number(p.id)));
route('POST', '/api/inbox/:id/forward', async ({ p, body }) => ({ runId: await forwardItem(Number(p.id), { projectId: body.project_id, task: typeof body.task === 'string' ? body.task.trim() : undefined }) }));
// Opened in the pult: these messages (ids) or all of them («Прочитать все»).
route('POST', '/api/inbox/read', ({ body }) => ({ read: markRead({ ids: Array.isArray(body.ids) ? body.ids : [], all: body.all === true }) }));
route('POST', '/api/inbox/:id/restore', ({ p }) => restoreItem(Number(p.id)));
route('GET', '/api/inbox/:id/history', async ({ p }) => chatHistory(Number(p.id)));
route('POST', '/api/inbox/:id/suggest', async ({ p, body }) => suggestReply(Number(p.id), String(body.hint || '').slice(0, 1000)));
route('POST', '/api/inbox/:id/reply', async ({ p, body }) => {
  if (typeof body?.text !== 'string' || !body.text.trim()) throw new Error('Подтверди текст ответа перед отправкой');
  if (config.sendUndoSec > 0) return { queued: queueInboxReply(Number(p.id), { text: body.text }) };
  return replyItem(Number(p.id), { text: body.text });
});
route('POST', '/api/inbox/:id/reconcile', ({ p, body }) => resolveUncertainReply(Number(p.id), body.delivered));
route('POST', '/api/inbox/:id/ignore', ({ p }) => ignoreItem(Number(p.id)));
route('POST', '/api/inbox/:id/reclassify', async ({ p }) => { await classify(Number(p.id)); return { ok: true }; });
// Chats to ignore: recent chats with a switch each, and those already ignored.
route('GET', '/api/chats', ({ url }) => recentChats({ limit: Number(url.searchParams.get('limit')) || 60 }));
route('POST', '/api/chats/ignore', ({ body }) => {
  if (typeof body.on !== 'boolean') throw new Error('Укажи, игнорировать ли чат');
  return setChatIgnored(String(body.chat_id || ''), body.on);
});
