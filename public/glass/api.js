// Pult: API calls and data loading.
import { showLogin } from './auth.js';
import { inTG, tg } from './base.js';
import { featureEnabled } from './data.js';
import { renderDrawer } from './drawers/drawers.js';
import { clean } from './format.js';
import { render } from './render.js';
import { EP, OPTIONAL_FEATURES, S } from './state.js';
import { toast } from './ui.js';

/* ================= API ================= */
export class AuthError extends Error {}
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
export function headers(json) {
  const h = { 'x-mf-client':'1' };
  if (inTG) h['x-tg-init-data'] = tg.initData;
  if (json) h['content-type'] = 'application/json';
  return h;
}
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try { res = await fetch(path, { method, headers: headers(Boolean(body)), body: body ? JSON.stringify(body) : undefined, credentials:'same-origin' }); }
  catch { throw new Error('Нет связи с мейнфреймом'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || /Нет доступа/.test(data?.error || '')) { showLogin(); throw new AuthError('Нет доступа'); }
  if (!res.ok) throw new ApiError(ruError(data?.error, res.status), res.status);
  // Some writes answer 200 with {ok:false} (e.g. stopping a run that already ended): not a success.
  if (method !== 'GET' && data && data.ok === false) throw new Error(ruError(data.error, 0));
  return data;
}
// Server errors can be raw JS messages in English: show Russian text instead of them.
export function ruError(msg, status) {
  const m = clean(msg || '');
  if (m && /[а-яё]/i.test(m)) return m;
  if (status === 404) return 'Мейнфрейм не знает этот запрос, похоже, его надо обновить';
  if (status >= 500) return 'Мейнфрейм не ответил, попробуй ещё раз';
  return status ? `Не получилось, ошибка ${status}` : 'Не получилось';
}
// Each key remembers its latest request: an older answer that arrives late never overwrites a newer one.
export const seq = {};
// Two loads of the same key can overlap (the start of the pult and the section both ask for the inbox): only
// the newest answer is kept, and the older call waits for it. Without the wait the section drew itself before
// the data came and stayed on its skeleton (audit 28.11.2026, the pult opened straight on «Входящие»).
export const pend = {};
export async function load(keys) {
  keys = [...new Set(keys)].filter((k) => EP[k] && (!OPTIONAL_FEATURES[k] || featureEnabled(OPTIONAL_FEATURES[k])));
  keys.forEach((k) => { S.busy[k] = true; });
  await Promise.all(keys.map((k) => {
    const n = (seq[k] = (seq[k] || 0) + 1);
    const p = (async () => {
      try {
        const d = await api(EP[k]);
        if (n === seq[k]) { S.data[k] = d; (S.loadedAt ||= {})[k] = Date.now(); delete S.err[k]; S.optionalMissing.delete(k); }
      } catch (e) {
        if (n !== seq[k] || e instanceof AuthError) return;
        // An older install may not expose an optional API. A server/network failure is still retryable.
        if (OPTIONAL_FEATURES[k] && e.status === 404) { S.optionalMissing.add(k); delete S.data[k]; delete S.err[k]; }
        else S.err[k] = e.message;
      }
      finally { if (n === seq[k]) S.busy[k] = false; }
    })().then(() => (n === seq[k] ? null : pend[k]));
    pend[k] = p;
    return p;
  }));
}
// Write, then refetch the given keys. The toast confirms only after the server said ok.
// onOk runs before the refetch, so a form is cleared before the re-render could put its old text back.
export async function act(fn, okText, keys = [], onOk) {
  let out;
  try { out = await fn(); }
  catch (e) {
    if (!(e instanceof AuthError)) toast(e.message || 'Не получилось', true);
    return null;
  }
  if (okText) toast(okText);
  try {
    onOk?.(out);
    if (keys.length) { await load(keys); render({ calm:true }); renderDrawer(); }
  } catch { /* the write went through; a failed refresh shows in the section itself */ }
  return out ?? true;
}
// Buttons and forms with a request in flight stay disabled, even when a live update re-renders them:
// no double answers, double notes or double deals.
export const inflight = new Set();
export function markBusy(root = document) { for (const sel of inflight) root.querySelectorAll(sel).forEach((b) => { b.disabled = true; }); }
export async function once(sel, fn) {
  if (inflight.has(sel)) return null;
  inflight.add(sel); markBusy();
  try { return await fn(); }
  finally { inflight.delete(sel); document.querySelectorAll(sel).forEach((b) => { b.disabled = false; }); }
}
