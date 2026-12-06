// HTTP API: the marketing department board. Split out of web.js (6.12.2026).
import { config } from '../config.js';
import * as mkt from '../mkt.js';
import { route } from '../router.js';

// Отдел маркетинга: доска (задачи + живой отчёт). Кай тоже ставит и двигает задачи из пульта.
route('GET', '/api/mkt', ({ url }) => mkt.board({ dept: url.searchParams.get('dept') || 'head' }));
route('POST', '/api/mkt/tasks', ({ body }) => mkt.addTask({ dept: body.dept, title: body.title, owner: body.owner || '', note: body.note || '', status: body.status, by: config.owner.name }));
route('PATCH', '/api/mkt/tasks/:id', ({ p, body }) => mkt.updateTask(p.id, { status: body.status, title: body.title, owner: body.owner, note: body.note }));
// Кай одобряет или отклоняет пост прямо в пульте (дальше его ставят в Metricool и отмечают «вышел»).
route('PATCH', '/api/mkt/posts/:id', ({ p, body }) => {
  if (!['одобрен', 'отказ', 'ждёт Кая'].includes(body.status)) throw new Error('Из пульта пост можно одобрить, отклонить или вернуть на одобрение');
  return mkt.updatePost(p.id, { status: body.status, ...(typeof body.text === 'string' && body.text.trim() ? { text: body.text } : {}) });
});
route('PATCH', '/api/mkt/video/:id', ({ p, body }) => mkt.updateVideo(p.id, { status: body.status }));
