// HTTP API: the marketing department board. Split out of web.js (6.12.2026).
import { config } from '../config.js';
import * as mkt from '../mkt.js';
import { kvSet } from '../db.js';
import { bus } from '../bus.js';
import { route } from '../router.js';
import * as mktGpt from '../mkt-gpt.js';
import { askPost, askScript } from '../mkt-ideas.js';
import { meetingsState, say, startMeeting, wrapUp } from '../meeting.js';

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
// GPT к посту: обложка (с арт-заданием или без), убрать обложку, проверка текста.
route('POST', '/api/mkt/posts/:id/cover', ({ p, body }) => mktGpt.requestCover(p.id, typeof body.prompt === 'string' ? body.prompt : ''));
route('DELETE', '/api/mkt/posts/:id/cover', ({ p }) => mktGpt.dropCover(p.id));
route('POST', '/api/mkt/posts/:id/review', ({ p }) => mktGpt.requestReview(p.id));
route('PATCH', '/api/mkt/video/:id', ({ p, body }) => mkt.updateVideo(p.id, { status: body.status }));
// Банк идей (7.12.2026): из топа конкурентов, своя идея, пост или сценарий по идее (пишет агент контента).
route('POST', '/api/mkt/top/:id/idea', ({ p }) => mkt.ideaFromTop(p.id, config.owner.name));
route('POST', '/api/mkt/video', ({ body }) => mkt.addVideo({ title: body.title, hook: body.hook || '', author: config.owner.name }));
route('POST', '/api/mkt/video/:id/post', ({ p, body }) => askPost(p.id, String(body.network || '')));
route('POST', '/api/mkt/video/:id/script', ({ p }) => askScript(p.id));

// План маркетинга на месяц из пульта (раньше только правкой personal/dashboard.json на сервере).
// Пустое поле цели: «не задан»; ноль: явная цель. Источники: точные значения source в CRM или «все».
const target = (v) => { if (v == null || v === '') return undefined; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error('Цель должна быть числом от нуля'); return n; };
route('PUT', '/api/mkt/plan', ({ body }) => {
  const period = String(body.period || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('Период: год и месяц, например 2026-12');
  const currency = String(body.currency || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Валюта: три буквы, например USD');
  const list = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 50) : []);
  const plan = { period, currency, targets: Object.fromEntries(['spend', 'qualified', 'revenue'].map((k) => [k, target(body.targets?.[k])]).filter(([, v]) => v !== undefined)),
    sources: body.allSources ? 'all' : list(body.sources), qualifiedStages: list(body.qualifiedStages), expensesComplete: body.expensesComplete === true };
  kvSet('mkt_plan', plan);
  bus.change('kv');
  return plan;
});

// Собрание руководителей отделов: повестка, кто придёт, идущее и прошлые (src/meeting.js).
route('GET', '/api/meetings', () => meetingsState());
route('POST', '/api/meetings', ({ body }) => startMeeting({ extra: typeof body.extra === 'string' ? body.extra.trim() : '', place: typeof body.place === 'string' ? body.place : '' }));
// Кай пишет в чат идущего собрания или просит ведущего подвести итог.
route('POST', '/api/meetings/:id/say', ({ p, body }) => say(Number(p.id), typeof body.text === 'string' ? body.text : ''));
route('POST', '/api/meetings/:id/close', ({ p }) => wrapUp(Number(p.id)));
