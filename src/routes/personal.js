// HTTP API: agenda, push, reminders, memory, search, notes. Split out of web.js (6.12.2026).
import * as memory from '../memory.js';
import { recallHybrid, recallOpen, recallStats } from '../recall.js';
import { agenda, upcomingReminders, completeReminder, createReminder, createEvent, notesList, noteBody, createNote } from '../apple.js';
import * as push from '../push.js';
import { route } from '../router.js';

// Day view and notes (Apple apps through macos-apps-mcp).
route('GET', '/api/agenda', () => agenda());
// Web push for the installed pult: the device subscribes, picks what rings, and can send itself a test.
route('GET', '/api/push/feed', () => ({ items: push.feed() }));
route('GET', '/api/push/status', ({ url }) => push.status(url.searchParams.get('endpoint') || ''));
route('POST', '/api/push/subscribe', ({ body }) => push.subscribe({ sub: body.sub, prefs: body.prefs, device: body.device }));
route('POST', '/api/push/unsubscribe', ({ body }) => push.unsubscribe(String(body.endpoint || '')));
route('POST', '/api/push/remove', ({ body }) => push.remove(String(body.id || '')));
route('POST', '/api/push/test', async () => ({ ok: true, sent: await push.test() }));
route('GET', '/api/reminders', () => upcomingReminders());
route('POST', '/api/reminders', ({ body }) => {
  if (!String(body.title || '').trim()) throw new Error('Пустое напоминание');
  return createReminder({ title: String(body.title).trim().slice(0, 300), due: body.due || undefined });
});
route('POST', '/api/reminders/complete', ({ body }) => completeReminder(String(body.id)));
route('POST', '/api/events', ({ body }) => {
  if (!body.title || !body.start || !body.end) throw new Error('Нужны название, начало и конец');
  return createEvent({ title: String(body.title).slice(0, 200), start: body.start, end: body.end, location: body.location });
});
// Memory tab: shared notes, the approval queue, history, and search over all history.
route('GET', '/api/memory', () => ({ notes: memory.listMemory(), pending: memory.listPending(), types: memory.MEMORY_TYPES, stats: recallStats(), dir: memory.MEMORY_DIR }));
route('PUT', '/api/memory/:name', ({ p, body }) => memory.saveMemory({ name: decodeURIComponent(p.name), title: body.title, description: body.description, type: body.type, body: body.body }));
route('DELETE', '/api/memory/:name', ({ p }) => memory.deleteMemory(p.name, { ownerAction:true }));
route('GET', '/api/memory/:name/history', ({ p }) => memory.memoryHistory(decodeURIComponent(p.name)));
route('POST', '/api/memory/pending/:name/approve', ({ p }) => memory.approvePending(p.name));
route('DELETE', '/api/memory/pending/:name', ({ p }) => memory.rejectPending(p.name));
route('GET', '/api/recall', ({ url }) => recallHybrid({ query: url.searchParams.get('q'), kind: url.searchParams.get('kind') || null, limit: 20 }));
route('GET', '/api/recall/open', ({ url }) => recallOpen(String(url.searchParams.get('ref') || '')));
route('GET', '/api/notes', ({ url }) => notesList(String(url.searchParams.get('q') || '').slice(0, 100)));
route('GET', '/api/notes/body', ({ url }) => noteBody(String(url.searchParams.get('id') || '')));
route('POST', '/api/notes', ({ body }) => {
  if (!String(body.title || '').trim()) throw new Error('Нужен заголовок');
  return createNote({ title: String(body.title).slice(0, 200), body: String(body.body || '').slice(0, 20000) });
});
