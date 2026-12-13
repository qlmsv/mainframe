// Pure UI contracts shared by navigation, CRM and the inbox. No writes or guessed links.
export function postTarget(post) {
  const net = String(post?.network || '').toLowerCase();
  const route = ['threads', 'linkedin', 'telegram', 'instagram'].includes(net) ? `marketing/${net}` : 'marketing/content';
  return `${route}?post=${encodeURIComponent(post.id)}`;
}
export function contactMatches(item, client) {
  const ct = String(client.contact || '').trim().toLowerCase();
  if (!ct) return false;
  if (item.source === 'telegram') return Boolean(item.username) && ct === `@${String(item.username).replace(/^@/, '').toLowerCase()}`;
  if (item.source === 'whatsapp') { const digits = String(item.chat_id || '').replace(/\D/g, ''); return digits.length >= 10 && ct.replace(/\D/g, '') === digits; }
  if (item.source === 'instagram') return ct === `instagram: ${String(item.chat_id || '').toLowerCase()}`;
  return false;
}
export function queueState(items) {
  if (items.some((i) => ['new', 'routed', 'error', 'send_uncertain', 'sending'].includes(i.status))) return 'needs';
  if (items.some((i) => i.status === 'forwarded')) return 'working';
  return 'done';
}
export function filterClients(list, filter = {}) {
  const ts = (v) => typeof v === 'number' ? v : Date.parse(v);
  return list.filter((c) => (!filter.from || ts(c.created_at) >= Number(filter.from))
    && (!filter.to || ts(c.created_at) < Number(filter.to))
    && (!filter.sources?.length || filter.sources.includes(c.source))
    && (!filter.stage || c.stage === filter.stage));
}
export function movementKind(item) {
  if (['обмен', 'переводы'].includes(item.category)) return 'other';
  return item.direction === 'in' ? 'in' : 'out';
}

export function chatTarget(projectId, runId = null, from = null) {
  const q = new URLSearchParams({ proj:String(projectId) });
  if (runId != null && String(runId)) q.set('run', String(runId));
  if (from === 'home') q.set('from', 'home');
  return `chat?${q}`;
}
