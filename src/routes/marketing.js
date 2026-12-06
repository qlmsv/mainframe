// HTTP API: the marketing department board. Split out of web.js (6.12.2026).
import { config } from '../config.js';
import * as mkt from '../mkt.js';
import { route } from '../router.js';

// Отдел маркетинга: доска (задачи + живой отчёт). Кай тоже ставит и двигает задачи из пульта.
route('GET', '/api/mkt', ({ url }) => mkt.board({ dept: url.searchParams.get('dept') || 'head' }));
route('POST', '/api/mkt/tasks', ({ body }) => mkt.addTask({ dept: body.dept, title: body.title, owner: body.owner || '', note: body.note || '', status: body.status, by: config.owner.name }));
route('PATCH', '/api/mkt/tasks/:id', ({ p, body }) => mkt.updateTask(p.id, { status: body.status, title: body.title, owner: body.owner, note: body.note }));
// Кай в пульте одобряет, правит или отклоняет пост, а вышедший отмечает со ссылкой и цифрами
// (сети, которые агенты не читают сами, Кай публикует и считает руками).
const num = (v) => (v == null || v === '' ? undefined : v);
route('PATCH', '/api/mkt/posts/:id', ({ p, body }) => {
  if (body.status != null && !['одобрен', 'отказ', 'ждёт Кая', 'вышел'].includes(body.status)) throw new Error('Из пульта пост можно одобрить, отклонить, вернуть на одобрение или отметить вышедшим');
  if (body.status === 'вышел' && !['одобрен', 'вышел'].includes(mkt.postById(p.id)?.status)) throw new Error('Вышедшим можно отметить только одобренный пост');
  const text = typeof body.text === 'string' && body.text.trim() ? body.text : undefined;
  const url = typeof body.url === 'string' && body.url.trim() ? body.url.trim() : undefined;
  if (url && !/^https?:\/\//i.test(url)) throw new Error('Ссылка должна начинаться с http:// или https://');
  return mkt.updatePost(p.id, { status: body.status ?? undefined, text, url, views: num(body.views), reactions: num(body.reactions), leads: num(body.leads) });
});
route('PATCH', '/api/mkt/video/:id', ({ p, body }) => mkt.updateVideo(p.id, { status: body.status }));
