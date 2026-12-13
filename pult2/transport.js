// Same-origin adapter for the candidate. Never imported in the offline build.
export const offline = false;
export async function request(path, method = 'GET', body) {
  if (!path.startsWith('/api/')) throw Error('Неверный запрос');
  const headers = { 'x-mf-client': '1' };
  const init = window.Telegram?.WebApp?.initData;
  if (init) headers['x-tg-init-data'] = init;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (response.status === 401) throw Object.assign(Error('Требуется вход'), { auth: true });
  if (!response.ok || (method !== 'GET' && data?.ok === false)) throw Error(data?.error || 'Запрос не выполнен');
  return data;
}
export function subscribe(callback) {
  const ctrl = new AbortController();
  let retry;
  async function stream() {
    try {
      const headers = { 'x-mf-client': '1' };
      if (window.Telegram?.WebApp?.initData) headers['x-tg-init-data'] = window.Telegram.WebApp.initData;
      const response = await fetch('/api/events', { credentials: 'same-origin', headers, signal: ctrl.signal });
      if (!response.ok) return;
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      while (!ctrl.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (decoder.decode(value, { stream: true }).includes('data:')) callback();
      }
    } catch {
      /* reconnect after network interruption */
    } finally {
      if (!ctrl.signal.aborted) retry = setTimeout(stream, 5000);
    }
  }
  const timer = setInterval(() => {
    if (!document.hidden) callback();
  }, 60000);
  stream();
  return () => {
    ctrl.abort();
    clearTimeout(retry);
    clearInterval(timer);
  };
}
