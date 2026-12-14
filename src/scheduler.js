import { Cron } from 'croner';
import { all, get, run, now, addLog, defaultProject } from './db.js';
import { bus } from './bus.js';
import { startRun, isPaused, onRunFinished } from './agent.js';
import { config } from './config.js';
import { kvGet, kvSet } from './db.js';
import { breakerOpen } from './limits.js';
import { MEMORY_DIR } from './memory.js';

const jobs = new Map();
let stopping = false;

export function validateCron(expr) {
  // Five fields only: a sixth (seconds) field would let a task fire every second.
  if (String(expr || '').trim().split(/\s+/).length !== 5) throw new Error('Неверное расписание: нужно 5 полей «мин час день месяц день_недели»');
  try {
    const c = new Cron(expr, { paused: true });
    const next = c.nextRun();
    c.stop();
    return next ? next.getTime() : null;
  } catch (e) {
    throw new Error(`Неверное расписание: ${e.message}`);
  }
}

export function fireTask(id, manual = false) {
  if (stopping) return null;
  const t = get('SELECT * FROM tasks WHERE id = ?', Number(id));
  if (!t) throw new Error('Нет такой задачи');
  // A task switched off straight in the database still has its cron job until the next reload: it must not fire.
  if (!manual && !t.enabled) return null;
  if (!manual && isPaused()) {
    addLog('cron', `Пропуск «${t.name}»: автоматика на паузе`);
    return null;
  }
  // The subscription is down (payment, login): scheduled work waits for the next time instead of failing.
  if (!manual && breakerOpen()) {
    addLog('cron', `Пропуск «${t.name}»: подписка Claude не работает, фоновые задачи на паузе`);
    return null;
  }
  // The previous run of this task is still going: don't pile up a queue of copies.
  const busy = all("SELECT key FROM kv WHERE key LIKE 'task_run_%' AND value = ?", String(t.id))
    .some((k) => get("SELECT id FROM runs WHERE id = ? AND status IN ('queued', 'running')", Number(k.key.slice(9))));
  if (busy) {
    addLog('cron', `Пропуск «${t.name}»: прошлый запуск ещё работает`);
    if (manual) throw new Error('Прошлый запуск этой задачи ещё работает');
    return null;
  }
  const projectId = t.project_id && get('SELECT id FROM projects WHERE id = ?', t.project_id) ? t.project_id : defaultProject().id;
  const runId = startRun({ projectId, prompt: `[Задача по расписанию «${t.name}»]\n${t.prompt}`, origin: 'cron' });
  run("UPDATE tasks SET last_run_at = ?, last_status = 'running', scheduled_at = CASE WHEN ? THEN scheduled_at ELSE ? END WHERE id = ?", now(), Number(manual), now(), t.id);
  run('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', `task_run_${runId}`, String(t.id));
  bus.change('task', t.id);
  return runId;
}

// Runs cut off by a restart never report back: their tasks would show "running" forever.
export function resetInterruptedTasks() {
  const live = `SELECT kv.value FROM kv JOIN runs ON kv.key = 'task_run_' || runs.id WHERE runs.status = 'queued'`;
  run(`UPDATE tasks SET last_status = 'stopped' WHERE last_status = 'running' AND CAST(id AS TEXT) NOT IN (${live})`);
  run(`DELETE FROM kv WHERE key LIKE 'task_run_%' AND NOT EXISTS
    (SELECT 1 FROM runs WHERE kv.key = 'task_run_' || runs.id AND runs.status = 'queued')`);
}

// A task on a fixed date («0 10 27 11 *») has done its job once it ran: without this it fires again in a year
// (audit 28.11.2026). An hour after its run it is removed.
const ONE_OFF = /^\S+ \S+ \d+ \d+ \*$/;
export function dropFiredOneOffs() {
  const gone = all("SELECT id, name, cron, scheduled_at, last_status FROM tasks WHERE scheduled_at IS NOT NULL")
    .filter((t) => ONE_OFF.test(String(t.cron).trim()) && t.last_status !== 'running' && Date.now() - t.scheduled_at > 3600000);
  for (const t of gone) { run('DELETE FROM tasks WHERE id = ?', t.id); addLog('system', `Разовая задача «${t.name}» вышла и удалена`); }
  if (gone.length) reloadTasks();
}
const firstCleanup = setTimeout(() => { try { dropFiredOneOffs(); } catch { /* next hour */ } }, 90000).unref();
const cleanup = setInterval(() => { try { dropFiredOneOffs(); } catch { /* next hour */ } }, 3600000).unref();

export function stopTasks() {
  stopping = true;
  clearTimeout(firstCleanup);
  clearInterval(cleanup);
  for (const job of jobs.values()) job.stop();
  jobs.clear();
}

export function reloadTasks() {
  if (stopping) return;
  for (const j of jobs.values()) j.stop();
  jobs.clear();
  for (const t of all('SELECT * FROM tasks WHERE enabled = 1')) {
    try {
      jobs.set(t.id, new Cron(t.cron, { protect: true }, () => {
        try { fireTask(t.id); } catch (e) { addLog('error', `Задача «${t.name}»: ${e.message}`); }
      }));
    } catch (e) {
      addLog('error', `Задача «${t.name}»: ${e.message}`);
    }
  }
  bus.change('task');
}

export function nextRuns() {
  return Object.fromEntries([...jobs].map(([id, j]) => [id, j.nextRun()?.getTime() ?? null]));
}

export function createTask({ name, cron, prompt, project_id = null, enabled = 1 }) {
  if (!name || !cron || !prompt) throw new Error('Нужны название, расписание и текст задачи');
  validateCron(cron);
  const res = run('INSERT INTO tasks (name, cron, prompt, project_id, enabled) VALUES (?, ?, ?, ?, ?)', name, cron, prompt, project_id || null, enabled ? 1 : 0);
  addLog('cron', `Новая задача «${name}» (${cron})`);
  reloadTasks();
  return Number(res.lastInsertRowid);
}

export function updateTask(id, patch) {
  const allowed = ['name', 'cron', 'prompt', 'project_id', 'enabled'];
  const keys = Object.keys(patch).filter((k) => allowed.includes(k));
  if (keys.includes('cron')) validateCron(patch.cron);
  const reset = keys.includes('cron') ? ', scheduled_at = CASE WHEN cron = ? THEN scheduled_at ELSE NULL END' : '';
  if (keys.length) run(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')}${reset} WHERE id = ?`, ...keys.map((k) => (k === 'enabled' ? (patch[k] ? 1 : 0) : patch[k])), ...(reset ? [patch.cron] : []), Number(id));
  reloadTasks();
}

export function deleteTask(id) {
  run('DELETE FROM tasks WHERE id = ?', Number(id));
  reloadTasks();
}

onRunFinished((r) => {
  const row = get('SELECT value FROM kv WHERE key = ?', `task_run_${r.id}`);
  if (!row) return;
  run('UPDATE tasks SET last_status = ? WHERE id = ?', r.status, Number(JSON.parse(row.value)));
  run('DELETE FROM kv WHERE key = ?', `task_run_${r.id}`);
  bus.change('task');
});

// ---------- the nightly memory cleanup («сон») ----------
export const MEMORY_SLEEP_PROMPT = `Ночная уборка общей памяти владельца. Автоматических резервных копий нет; не удаляй заметки.
Папка памяти: ${MEMORY_DIR}
1. Посмотри оглавление (mainframe memory_list) и что было за последние сутки: mainframe recall с days: 1 (разговоры, решения, ответы владельца), при необходимости recall_open.
2. Сверь заметки с историей суток: новые решения владельца, отменённые договорённости, изменившиеся цены, сроки и статусы. Исправь заметку или сохрани новую через memory_save с replaces: [старая].
3. Дубли (две заметки про одно) объедини в одну через memory_save с replaces. Противоречия реши по самой свежей истории; если по истории не решить, не угадывай, а спроси владельца.
4. Относительные даты («вчера», «завтра», «в пятницу», «на следующей неделе») замени абсолютными (по дате updated заметки или по истории).
5. Устаревшее не удаляй: помечай через memory_save с replaces. memory_delete не используй.
6. Новое правило работы, которое за сутки родилось из ошибки или прямой просьбы владельца и нужно в каждом разговоре, сохрани коротко с always: true. Всегда-блок ограничен 6 000 символов: если правил много, добавь строку в общую заметку правил из ошибок вместо новой.
7. Никому не пиши, ничего не публикуй, не меняй файлы вне папки памяти.
Итог: 3–6 коротких строк, что изменил. Если нужно решение владельца, задай вопрос и дай кнопки [[кнопки: ...]]. Иначе последней строкой [[тихо]].`;

// Created once (MEMORY_SLEEP=1, default) in the default project; the owner can change or turn it off like any task.
export function ensureMemorySleepTask() {
  if (!config.memorySleep.on) return null;
  const id = Number(kvGet('memory_sleep_task', 0));
  if (id && get('SELECT id FROM tasks WHERE id = ?', id)) {
    run('UPDATE tasks SET prompt = ? WHERE id = ? AND instr(prompt, ?) > 0', MEMORY_SLEEP_PROMPT, id, 'Мейнфрейм уже сделал резервную копию');
    return id;
  }
  if (id) return null; // the owner deleted it: don't bring it back
  const newId = createTask({ name: 'Ночная уборка памяти', cron: config.memorySleep.cron, prompt: MEMORY_SLEEP_PROMPT, project_id: defaultProject().id });
  kvSet('memory_sleep_task', newId);
  return newId;
}
