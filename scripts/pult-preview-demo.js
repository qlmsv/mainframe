import { handle, onLive } from '../demo/mock/server.js';
export const synthetic = true;
const initialState = handle('GET', '/api/state').json;
initialState.gpt.webChat = true;
initialState.gpt.model = 'GPT-6.3';
const fixtureMessage = handle('GET', '/api/inbox/1201').json;
fixtureMessage.username = 'irina_preview';
handle('GET', '/api/crm').json.clients[0].contact = '@irina_preview';

export function listen(callback) {
  return onLive(callback);
}
export async function request(path, { method = 'GET', body } = {}) {
  await new Promise((ok) => setTimeout(ok, method === 'GET' ? 15 : 200));
  if (path === '/api/upload') return { path: '/demo/' + body.name };
  const { status, json } = handle(method, path, body);
  if (status >= 400 || json?.ok === false) throw Error(json?.error || 'Действие не выполнено');
  const match = /^\/api\/projects\/(\d+)\/message$/.exec(path);
  if (match) {
    const db = handle('GET', '/api/home').json;
    const index = db.asked.findIndex(
      (a) => a.project_id === Number(match[1]) && (a.choices || []).includes(body.prompt),
    );
    if (index >= 0) db.asked.splice(index, 1);
  }
  return structuredClone(json);
}
