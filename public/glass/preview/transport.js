export const synthetic = false;
export async function request(path, { method = 'GET', body, signal, binary = false } = {}) {
  if (!path.startsWith('/api/')) throw Error('Некорректный адрес');
  const headers = { 'x-mf-client': '1' };
  const init = window.Telegram?.WebApp?.initData;
  if (init) headers['x-tg-init-data'] = init;
  if (body) headers['content-type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, {
      headers,
      method,
      signal,
      credentials: 'same-origin',
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw Error('Нет соединения');
  }
  if (binary && response.ok) return response.blob();
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw Object.assign(Error('Войди в Пульт'), { auth: true });
  if (!response.ok || (method !== 'GET' && data?.ok === false)) throw Error(data?.error || 'Запрос не выполнен');
  return data;
}
export function listen(callback) {
  const timer = setInterval(() => {
    if (!document.hidden) callback();
  }, 15000);
  return () => clearInterval(timer);
}
