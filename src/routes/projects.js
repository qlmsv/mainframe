// HTTP API: projects (sessions), the team, runs, uploads, Claude Code sessions. Split out of web.js (6.12.2026).
import path from 'node:path';
import { z } from 'zod';
import { config } from '../config.js';
import { all, get, run, now, kvGet, addLog, kvSet } from '../db.js';
import { bus } from '../bus.js';
import { startRun, stopRun, requestNewSession } from '../agent.js';
import { claudeSessions, pastMessages } from '../claude-history.js';
import { saveUpload } from '../uploads.js';
import { route } from '../router.js';
import { pultChatBody } from '../pult-chat-engine.js';
import { askGpt, asksAsRuns } from '../gpt-chat.js';

const projectWithStatus = (p) => ({
  ...p,
  running: Boolean(get("SELECT id FROM runs WHERE project_id = ? AND status IN ('running','queued') LIMIT 1", p.id)),
  last: get('SELECT id, status, prompt, result, finished_at, started_at FROM runs WHERE project_id = ? ORDER BY id DESC LIMIT 1', p.id) || null,
});

route('GET', '/api/projects', () => all('SELECT * FROM projects ORDER BY is_default DESC, name').map(projectWithStatus));
route('POST', '/api/projects', ({ body }) => {
  if (!body.name?.trim()) throw new Error('Нужно название');
  if (body.cwd?.trim()) { checkCwd(body.cwd); body.cwd = body.cwd.trim().replace(/^~(?=\/)/, process.env.HOME); }
  const cwd = body.cwd?.trim() || path.join(config.workspaceDir, body.name.trim());
  const res = run('INSERT INTO projects (name, cwd, session_id, description, keywords, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    body.name.trim(), cwd, body.session_id || null, body.description || '', body.keywords || '', now());
  addLog('system', `Новый проект «${body.name.trim()}»`);
  bus.change('project');
  return { id: Number(res.lastInsertRowid) };
});
const checkCwd = (cwd) => {
  if (cwd !== undefined && !path.isAbsolute(String(cwd).trim().replace(/^~(?=\/)/, process.env.HOME))) throw new Error('Папка должна быть полным путём, например /Users/… или ~/…');
};
const projectId = z.string().regex(/^[1-9][0-9]*$/).refine((s) => Number.isSafeInteger(Number(s)));
const projectPatch = z.strictObject({ name:z.string().trim().min(1).max(240).optional(), cwd:z.string().optional(), description:z.string().optional(), keywords:z.string().optional(), session_id:z.string().nullable().optional() });
route('PATCH', '/api/projects/:id', ({ p, body }) => {
  checkCwd(body.cwd);
  if (body.cwd) body.cwd = String(body.cwd).trim().replace(/^~(?=\/)/, process.env.HOME);
  const keys = ['name', 'cwd', 'description', 'keywords', 'session_id'].filter((k) => k in body);
  if (keys.length) run(`UPDATE projects SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => body[k] || (k === 'session_id' ? null : '')), Number(p.id));
  bus.change('project', Number(p.id));
  return { ok: true };
}, { p:z.object({id:projectId}), body:projectPatch });
route('DELETE', '/api/projects/:id', ({ p }) => {
  const pr = get('SELECT * FROM projects WHERE id = ?', Number(p.id));
  if (pr?.is_default) throw new Error('Общий проект удалить нельзя');
  run('DELETE FROM projects WHERE id = ?', Number(p.id));
  // Its name and role in the pult go with it.
  const tm = kvGet('team_meta', {}); if (tm[Number(p.id)]) { delete tm[Number(p.id)]; kvSet('team_meta', tm); }
  bus.change('project');
  return { ok: true };
});
// What the owner calls each agent and what it answers for (the pult shows it; the project's own name stays the
// same for the sessions and tasks that address it). kind: agent | project; archived: hidden, history kept.
route('GET', '/api/team', () => kvGet('team_meta', {}));
route('POST', '/api/team/:id', ({ p, body }) => {
  const id = Number(p.id);
  if (!get('SELECT id FROM projects WHERE id = ?', id)) throw new Error('Нет такого агента');
  const all0 = kvGet('team_meta', {}), cur = all0[id] || {};
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  for (const [k, n] of [['nick', 40], ['role', 40], ['job', 120], ['place', 20], ['kind', 10]]) if (k in body) cur[k] = str(body[k], n);
  if ('archived' in body) cur.archived = Boolean(body.archived);
  if (cur.kind && !['agent', 'project'].includes(cur.kind)) throw new Error('Тип: агент или проект');
  if (cur.place && !['marketing', 'crm', 'finance', 'other'].includes(cur.place)) throw new Error('Нет такого отдела');
  all0[id] = cur;
  kvSet('team_meta', all0);
  bus.change('project', id);
  return cur;
});
route('POST', '/api/projects/:id/message', ({ p, body }) => ({ runId: startRun({ projectId: Number(p.id), prompt: body.prompt, origin: 'ui', pultChat: true }) }), { p: z.object({ id: projectId }), body: pultChatBody });
route('POST', '/api/projects/:id/new-session', ({ p }) => {
  requestNewSession(Number(p.id)); // the next message starts it, with a handoff from this one
  bus.change('project', Number(p.id));
  return { ok: true };
});
route('GET', '/api/projects/:id/timeline', ({ p }) => {
  const runs = all('SELECT * FROM runs WHERE project_id = ? ORDER BY id DESC LIMIT 15', Number(p.id)).reverse()
    .map((r) => ({ ...r, events: all('SELECT id, kind, content, created_at FROM run_events WHERE run_id = ? ORDER BY id', r.id) }));
  // Вопросы к GPT по этому чату, с самого раннего показанного прогона, по времени вперемешку с ними.
  const asks = asksAsRuns(Number(p.id), runs.length === 15 ? runs[0].started_at || 0 : 0);
  return [...runs, ...asks].sort((a, b) => (a.started_at || 0) - (b.started_at || 0));
});
// «Спросить GPT»: второе мнение по последней переписке, ответ появится в этой же ленте.
route('POST', '/api/projects/:id/gpt', ({ p, body }) => askGpt(Number(p.id), String(body.prompt || '')));
// Reading a session's history from disk takes 1-2 s: keep it until the next run in that project.
const pastCache = new Map(); // `${id}:${limit}` -> { session, out }
bus.on('change', (e) => { if (e.type === 'run' || e.type === 'project') pastCache.clear(); });
route('GET', '/api/projects/:id/past', async ({ p, url }) => {
  const project = get('SELECT * FROM projects WHERE id = ?', Number(p.id));
  const limit = Math.min(200, Number(url.searchParams.get('limit')) || 60);
  const key = `${p.id}:${limit}`;
  const hit = pastCache.get(key);
  if (hit && hit.session === project?.session_id) return hit.out;
  const out = await pastMessages(project, limit);
  pastCache.set(key, { session: project?.session_id, out });
  return out;
});
route('POST', '/api/runs/:id/stop', ({ p }) => ({ ok: stopRun(Number(p.id)) }));

// A screenshot or file for a session: base64 in, saved path out.
route('POST', '/api/upload', ({ body }) => {
  const data = String(body.data || '').replace(/^data:[^,]*,/, '');
  if (!data) throw new Error('Пустой файл');
  return { path: saveUpload(body.name || 'file', Buffer.from(data, 'base64')) };
});
route('GET', '/api/claude-sessions', ({ url }) => claudeSessions(Math.min(1000, Number(url.searchParams.get('limit')) || 60)));
route('POST', '/api/claude-sessions/attach', ({ body }) => {
  checkCwd(body.cwd);
  const existing = get('SELECT id FROM projects WHERE session_id = ?', body.sessionId);
  if (existing) return { id: existing.id };
  const res = run('INSERT INTO projects (name, cwd, session_id, created_at) VALUES (?, ?, ?, ?)', (body.name || 'Сессия').slice(0, 60), body.cwd?.trim().replace(/^~(?=\/)/, process.env.HOME) || config.workspaceDir, body.sessionId, now());
  bus.change('project');
  return { id: Number(res.lastInsertRowid) };
}, { body:z.strictObject({ sessionId:z.string().trim().min(1).max(240), name:z.string().trim().max(240).optional(), cwd:z.string().optional() }) });
