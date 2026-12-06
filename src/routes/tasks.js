// HTTP API: scheduled tasks and contacts. Split out of web.js (6.12.2026).
import { all, run, now } from '../db.js';
import { bus } from '../bus.js';
import { createTask, updateTask, deleteTask, fireTask, nextRuns, validateCron } from '../scheduler.js';
import { route } from '../router.js';

route('GET', '/api/tasks', () => {
  const next = nextRuns();
  return all('SELECT * FROM tasks ORDER BY id').map((t) => ({ ...t, next_run: next[t.id] ?? null }));
});
route('POST', '/api/tasks', ({ body }) => ({ id: createTask(body) }));
route('POST', '/api/tasks/validate', ({ body }) => ({ next: validateCron(body.cron) }));
route('PATCH', '/api/tasks/:id', ({ p, body }) => { updateTask(p.id, body); return { ok: true }; });
route('DELETE', '/api/tasks/:id', ({ p }) => { deleteTask(p.id); return { ok: true }; });
route('POST', '/api/tasks/:id/run', ({ p }) => ({ runId: fireTask(p.id, true) }));

route('GET', '/api/contacts', () => all('SELECT * FROM contacts ORDER BY updated_at DESC'));
route('PATCH', '/api/contacts/:id', ({ p, body }) => {
  if (body.mode && !['ask', 'auto', 'ignore'].includes(body.mode)) throw new Error('Неверный режим');
  if (body.mode) run('UPDATE contacts SET mode = ?, updated_at = ? WHERE chat_id = ?', body.mode, now(), p.id);
  if ('project_id' in body) run('UPDATE contacts SET project_id = ?, updated_at = ? WHERE chat_id = ?', body.project_id || null, now(), p.id);
  bus.change('contact');
  return { ok: true };
});
