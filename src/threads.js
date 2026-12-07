// @ts-check
// Threads (Meta): comments under the owner's posts come into Входящие, and a reply from the pult or the
// bot goes out as a public reply under that comment. Threads has no API for direct messages (checked
// 7.12.2026), so only comments come in.
//
// THREADS_ACCESS_TOKEN: a long-lived user token of a Meta app with the Threads API (scopes threads_basic,
// threads_read_replies, threads_manage_replies). It lives 60 days; the mainframe refreshes it every week
// and keeps the fresh one in kv, so the token in .env is only the starting point. A new token in .env
// replaces the kept one.
import { createHash } from 'node:crypto';
import { config } from './config.js';
import { addLog, kvGet, kvSet, now } from './db.js';
import { handleChatMessage, registerChatSender } from './dispatcher.js';
import { registerSecretLiterals } from './secrets.js';

const API = 'https://graph.threads.net/v1.0';
const EVERY_MS = 5 * 60000;
const POSTS_DAYS = 14;
const REFRESH_MS = 7 * 86400000;
const REPLY_FIELDS = 'id,text,username,timestamp,permalink,replied_to,is_reply_owned_by_me,hide_status';

const fingerprint = (t) => createHash('sha256').update(String(t)).digest('hex').slice(0, 16);

/** The token in use: the refreshed one from kv, unless .env got a different token since. */
export function currentToken(envToken = config.threads.token) {
  if (!envToken) return '';
  const kept = kvGet('threads_token');
  return kept?.from === fingerprint(envToken) && kept.token ? kept.token : envToken;
}

/** One Graph API call. GET with query params, or POST with form params. */
export async function threadsApi(path, { params = {}, method = 'GET', token = currentToken(), fetchFn = fetch } = {}) {
  const url = new URL(path.startsWith('http') ? path : `${API}${path}`);
  const form = new URLSearchParams({ ...params, access_token: token });
  if (method === 'GET') url.search = form.toString();
  const res = await fetchFn(url, method === 'GET' ? { signal: AbortSignal.timeout(20000) } : { method, body: form, signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Threads: ${data.error?.message || `HTTP ${res.status}`}`);
  return data;
}

// A long-lived token can be refreshed once it is a day old; a week keeps it far from its 60 days.
async function refreshToken(envToken, fetchFn) {
  const kept = kvGet('threads_token');
  const fresh = kept?.from === fingerprint(envToken);
  if (fresh && now() - (kept.at || 0) < REFRESH_MS) return;
  const data = await threadsApi('https://graph.threads.net/refresh_access_token', { params: { grant_type: 'th_refresh_token' }, token: currentToken(envToken), fetchFn });
  if (!data.access_token) return;
  registerSecretLiterals(data.access_token);
  kvSet('threads_token', { from: fingerprint(envToken), token: data.access_token, at: now(), expires_at: now() + Number(data.expires_in || 0) * 1000 });
}

// What the comment answers: the post, and the reply in between when it is a reply to a reply.
function before(reply, post, byId) {
  const out = [{ me: true, text: String(post.text || '').slice(0, 1000) }];
  const parent = reply.replied_to?.id && reply.replied_to.id !== post.id ? byId.get(reply.replied_to.id) : null;
  if (parent?.text) out.push({ me: Boolean(parent.is_reply_owned_by_me), text: String(parent.text).slice(0, 1000) });
  return out.filter((m) => m.text);
}

/** One pass: new comments under the posts of the last two weeks go to the inbox. Returns how many came in. */
export async function pollThreads({ fetchFn = fetch, token = currentToken() } = {}) {
  const since = kvGet('threads_since') ?? (() => { const t = now() - 86400000; kvSet('threads_since', t); return t; })();
  const me = await threadsApi('/me', { params: { fields: 'id,username' }, token, fetchFn });
  const posts = await threadsApi('/me/threads', { params: { fields: 'id,text,timestamp,permalink', limit: '25' }, token, fetchFn });
  let added = 0;
  for (const post of posts.data || []) {
    if (Date.parse(post.timestamp) < now() - POSTS_DAYS * 86400000) continue;
    const conv = await threadsApi(`/${post.id}/conversation`, { params: { fields: REPLY_FIELDS, reverse: 'false', limit: '100' }, token, fetchFn });
    const replies = conv.data || [];
    const byId = new Map(replies.map((r) => [r.id, r]));
    for (const r of replies) {
      const at = Date.parse(r.timestamp);
      if (r.is_reply_owned_by_me || r.username === me.username || !r.text || !(at > since) || r.hide_status === 'HIDDEN') continue;
      const id = handleChatMessage({
        source: 'threads', chatId: r.username || r.id, name: r.username ? `@${r.username}` : 'Threads', username: r.username || null,
        text: r.text, externalId: r.id, at,
        meta: { comment: true, post_id: post.id, post_url: post.permalink || null, post_text: String(post.text || '').slice(0, 300), url: r.permalink || null, before: before(r, post, byId) },
      });
      if (id) added++;
    }
  }
  return added;
}

// A reply goes out as a public reply under the comment: a container, then its publication.
export async function sendThreadsReply(item, body, { fetchFn = fetch, token = currentToken() } = {}) {
  if (!item.external_id) throw new Error('Не знаю, на какой комментарий отвечать');
  const box = await threadsApi('/me/threads', { method: 'POST', params: { media_type: 'TEXT', text: body, reply_to_id: item.external_id }, token, fetchFn });
  await threadsApi('/me/threads_publish', { method: 'POST', params: { creation_id: box.id }, token, fetchFn });
}

/** Starts reading comments every 5 minutes; returns a stop function. No token: nothing happens. */
export function startThreads({ envToken = config.threads.token, fetchFn = fetch } = {}) {
  if (!envToken) return () => {};
  registerChatSender('threads', (item, body) => sendThreadsReply(item, body, { fetchFn, token: currentToken(envToken) }));
  let busy = false, failedAt = 0;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await refreshToken(envToken, fetchFn).catch((e) => addLog('error', `Threads, обновление токена: ${e.message.slice(0, 200)}`));
      await pollThreads({ fetchFn, token: currentToken(envToken) });
      failedAt = 0;
    } catch (e) {
      // One line an hour while it keeps failing, not one every 5 minutes.
      if (now() - failedAt > 3600000) { addLog('error', `Threads: ${String(e.message).slice(0, 200)}`); failedAt = now(); }
    } finally { busy = false; }
  };
  tick();
  const timer = setInterval(tick, EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
