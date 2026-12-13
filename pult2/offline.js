import { handle, demoDB, onLive } from '../demo/mock/server.js';
export const offline = true;
export const subscribe = onLive;
export async function request(path, method = 'GET', body) {
  const db = demoDB();
  if (method !== 'GET') {
    await new Promise((ok) => setTimeout(ok, 300));
    if (path === '/api/upload') return { path: 'demo/' + body.name };
  }
  const { status, json } = handle(method, path, body);
  if (status >= 400 || json.ok === false) throw Error(json.error || 'Не удалось выполнить');
  const match = path.match(/^\/api\/projects\/(\d+)\/message$/);
  if (match && method === 'POST') {
    const i = db.home.asked.findIndex((a) => a.project_id === Number(match[1]) && a.choices.includes(body.prompt));
    if (i >= 0) db.home.asked.splice(i, 1);
  }
  if (path.includes('/timeline?') && Array.isArray(json)) {
    const end = Number(new URLSearchParams(path.split('?')[1]).get('before') || json.length);
    return structuredClone({
      items: json.slice(Math.max(0, end - 15), end),
      nextCursor: end > 15 ? String(end - 15) : null,
    });
  }
  return structuredClone(json);
}
