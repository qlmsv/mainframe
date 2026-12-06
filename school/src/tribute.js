// Tribute (tribute.tg) payments. Tribute sends a webhook for each new, renewed and cancelled
// subscription, signed in the `trbt-signature` header with HMAC-SHA256 of the raw body keyed by
// the API key. Docs: https://wiki.tribute.tg/for-content-creators/api-documentation/webhooks
import crypto from 'node:crypto';

export const SIGNATURE_HEADER = 'trbt-signature';

/**
 * The docs don't pin the encoding, so both hex and base64 are accepted; the comparison is
 * constant-time either way.
 * @param {Buffer|string} rawBody
 * @param {string|undefined} signature
 * @param {string} apiKey
 */
export function verifySignature(rawBody, signature, apiKey) {
  if (!apiKey || !signature) return false;
  const mac = crypto.createHmac('sha256', apiKey).update(rawBody).digest();
  const given = String(signature).trim().replace(/^sha256=/i, '');
  for (const candidate of [Buffer.from(mac.toString('hex')), Buffer.from(mac.toString('base64'))]) {
    const value = Buffer.from(given);
    if (value.length === candidate.length && crypto.timingSafeEqual(value, candidate)) return true;
  }
  return false;
}

const GRANTING = new Set(['new_subscription', 'renewed_subscription']);

/**
 * Apply one verified webhook to the store.
 * @param {import('./store.js').Store} store
 * @param {string} rawBody
 * @param {{ subscriptionIds?: number[] }} [options]
 * @returns {{ ok: boolean, status: number, action: string, tgId?: number, event?: string }}
 */
export function handleWebhook(store, rawBody, options = {}) {
  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, action: 'bad-json' };
  }
  const name = String(event?.name || '');
  const p = event?.payload;
  if (!name || !p || typeof p !== 'object') return { ok: false, status: 400, action: 'bad-shape' };

  const tgId = Number(p.telegram_user_id);
  const digest = crypto.createHash('sha256').update(rawBody).digest('hex');
  if (!store.recordEvent({ digest, name, tgId: Number.isSafeInteger(tgId) ? tgId : null, body: rawBody })) {
    return { ok: true, status: 200, action: 'duplicate', event: name };
  }
  if (!name.endsWith('_subscription')) return { ok: true, status: 200, action: 'ignored', event: name };
  if (!Number.isSafeInteger(tgId) || tgId <= 0) return { ok: false, status: 400, action: 'no-user', event: name };

  const ids = options.subscriptionIds ?? [];
  if (ids.length && !ids.includes(Number(p.subscription_id))) {
    return { ok: true, status: 200, action: 'other-subscription', tgId, event: name };
  }

  const expiresAt = Date.parse(p.expires_at);
  if (!Number.isFinite(expiresAt)) return { ok: false, status: 400, action: 'no-expiry', tgId, event: name };

  if (name === 'cancelled_subscription') {
    // Renewal is off, but the paid period still runs until expires_at.
    // Access the owner granted by hand is not Tribute's to take away.
    const current = store.subscription(tgId);
    if (current?.source === 'owner' && Number(current.expires_at) > expiresAt) {
      return { ok: true, status: 200, action: 'kept-owner-grant', tgId, event: name };
    }
    store.saveSubscription({ tgId, status: 'cancelled', expiresAt, subscriptionId: Number(p.subscription_id) || null, source: 'tribute' });
    return { ok: true, status: 200, action: 'cancelled', tgId, event: name };
  }
  if (!GRANTING.has(name)) return { ok: true, status: 200, action: 'ignored', tgId, event: name };

  const current = store.subscription(tgId);
  store.saveSubscription({
    tgId,
    status: 'active',
    // Webhooks can arrive out of order after retries: never shorten paid time.
    expiresAt: Math.max(expiresAt, Number(current?.expires_at ?? 0)),
    period: p.period ?? null,
    price: Number.isFinite(Number(p.price)) ? Number(p.price) : null,
    currency: p.currency ?? null,
    subscriptionId: Number.isFinite(Number(p.subscription_id)) ? Number(p.subscription_id) : null,
    source: 'tribute',
  });
  return { ok: true, status: 200, action: name === 'new_subscription' ? 'new' : 'renewed', tgId, event: name };
}

/**
 * Ask Tribute directly who is subscribed, for people who paid before the bot existed or whose
 * webhook got lost. GET /subscribers lists active memberships plus cancelled ones with time left.
 * @param {{ apiKey: string, apiBase: string, subscriptionIds?: number[] }} tribute
 * @param {number} tgId
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ expiresAt: number, status: string, subscriptionId: number|null } | null>}
 */
export async function lookupSubscriber(tribute, tgId, fetchImpl = fetch) {
  if (!tribute.apiKey) return null;
  const res = await fetchImpl(`${tribute.apiBase}/subscribers`, {
    headers: { 'Api-Key': tribute.apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Tribute /subscribers: HTTP ${res.status}`);
  const data = await res.json();
  const rows = Array.isArray(data) ? data : data?.subscribers ?? data?.items ?? data?.data ?? [];
  const ids = tribute.subscriptionIds ?? [];
  let best = null;
  for (const r of rows) {
    if (Number(r.telegramUserId ?? r.telegram_user_id) !== tgId) continue;
    const subscriptionId = Number(r.subscriptionId ?? r.subscription_id);
    if (ids.length && !ids.includes(subscriptionId)) continue;
    const expiresAt = Date.parse(r.expireAt ?? r.expiresAt ?? r.expires_at);
    if (!Number.isFinite(expiresAt)) continue;
    if (!best || expiresAt > best.expiresAt) {
      best = { expiresAt, status: String(r.status || 'active'), subscriptionId: Number.isFinite(subscriptionId) ? subscriptionId : null };
    }
  }
  return best;
}
