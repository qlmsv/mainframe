import fs from 'node:fs';

import { recallContext, recall } from './recall.js';

import path from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { config } from './config.js';

import { all, get, run, now, addLog, kvGet, kvSet, redact, transaction } from './db.js';

import { bus } from './bus.js';

import { composioConfigured } from './mcp.js';

import { chooseModel, chooseTools, TG_RARE_TOOLS } from './routing.js';

import { resolveModel } from './models.js';

import { failureKind, noteLimit, limitUntil, breakerOpen, noteAccessFailure, noteSuccess, whenLabel, checkLimitNow } from './limits.js';

import { workLogTail, workLogBlock } from './worklog.js';

import { bridgesDown, checkBridges } from './bridges.js';
import { checkBridge } from './modes.js';

import { consentOf, sysConsent, asksNeedlessly } from './guards.js';

import { ask as askGpt } from './gpt.js';
import { stopGptAsks } from './gpt-chat.js';
import { explicitTodo, pultInput, pultPrompt, PULT_GPT } from './pult-chat-engine.js';

import { listTodos, addTodo, setTodoDone } from './todos.js';
import { UPLOAD_DIR } from './uploads.js';

import { pickFinal } from './finalpick.js';
import { isMacProject, macOnline } from './mac-runner.js';
import { minus, modelName, usageBase, usageTotals } from './run-usage.js';
import { AUTH_RE, addEvent, baseOptions, briefInput, inboxRoleOptions, kbOptions, setAuthError } from './session-options.js';


const active = new Map(); // runId -> { abort, projectId, fork, startedAt }
const forks = new Set(); // runIds started beside a busy session (owner's bot messages)
const FORK_AFTER_MS = 30000;
const queues = new Map(); // projectId -> [runId]
const pumping = new Set(); // project locks include pre-flight awaits, before a run becomes active
const waitingMac = new Map(); // projectId -> single polling timer
const preflight = new Set(); // run IDs taken out of the queue but still checking prerequisites
const listeners = new Set(); // fn(run) on finish
const runTasks = new Set(); // includes pre-flight checks, not just live model sessions
const structuredTasks = new Map();
const pendingContinuations = new Map();
let stopping = false;

function trackRun(task) {
  runTasks.add(task);
  void task.then(() => runTasks.delete(task), () => runTasks.delete(task));
}

export const onRunFinished = (fn) => listeners.add(fn);
// The answer to the owner went out while background work (agents) keeps the run going.
const answeredListeners = new Set();
export const onRunAnswered = (fn) => answeredListeners.add(fn);
// How long the first answer waits while background work goes on: work done by then comes as one
// message (the result), not «беру в работу» plus the result a moment later (EARLY_ANSWER_SEC).
const EARLY_AFTER_MS = config.earlyAnswerMs;
// Long work in progress: a status line to the owner every 20 minutes (bot.js), so nobody has to ask.
export const activeInfo = () => [...active.entries()].map(([id, a]) => ({ id, ...a }));
// The SDK's query(), swappable in tests (test/agent.test.js) so runs execute without a real model.
let sdkQuery = query;
let gptAnswer = askGpt;
export const setGptAnswerForTests = (fn) => { gptAnswer = fn || askGpt; };
/** @param {typeof query} fn */
export const setQueryForTests = (fn) => { sdkQuery = fn || query; };
export const isPaused = () => kvGet('paused', false);
export const isStopping = () => stopping;
export const activeRuns = () => [...active.keys()];
const waitingNoted = new Set();

// Queue a prompt for a project session. Returns the run id at once; work happens in the background.
export function startRun({ projectId, prompt, origin = 'ui', inboxId = null, parentRunId = null, pultChat = false }) {
  if (stopping) throw new Error('Мейнфрейм останавливается');
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  if (!project) throw new Error('Проект не найден');
  if (!prompt || !prompt.trim()) throw new Error('Пустое сообщение');
  const direct = (pultChat && origin === 'ui' && config.pultChatEngine === 'gpt')
    || (origin === 'bot' && !inboxId && !parentRunId && config.botChatEngine === 'gpt');
  const model = direct ? PULT_GPT : null;
  const runId = insertQueuedRun({ project, prompt, origin, inboxId, parentRunId, model });
  launchQueuedRun(runId, project, origin, prompt);
  return runId;
}

function insertQueuedRun({ project, prompt, origin, inboxId = null, parentRunId = null, model = null }) {
  const res = run(
    'INSERT INTO runs (project_id, session_id, prompt, origin, status, inbox_id, started_at, parent_run_id, model) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    project.id, origin === 'inbox' ? null : project.session_id, prompt.trim(), origin, 'queued', inboxId, now(), parentRunId, model,
  );
  return Number(res.lastInsertRowid);
}

function launchQueuedRun(runId, project, origin, prompt) {
  const projectId = project.id;
  addLog('run', `[${project.name}] ${origin}: ${prompt.trim().slice(0, 200)}`, runId);
  bus.change('run', runId);
  // The owner writes from the bot while this chat is busy with a long run: don't make the new
  // message wait. It runs at once in a fork of the session; cron and inbox keep the queue.
  if (origin === 'bot' && shouldFork(projectId)) {
    forks.add(runId);
    addEvent(runId, 'system', 'Сессия занята долгой задачей: отвечаю параллельно в копии сессии.');
    runFork(runId, projectId);
    return runId;
  }
  const q = queues.get(projectId) || [];
  q.push(runId);
  queues.set(projectId, q);
  pump(projectId);
  return runId;
}

function shouldFork(projectId) {
  const main = [...active.values()].find((a) => a.projectId === projectId && !a.fork);
  if (main) return main.answered || Date.now() - main.startedAt > FORK_AFTER_MS;
  // Nothing running yet, but the queue holds work: the new message would still wait behind it.
  return false;
}

function runFork(runId, projectId) {
  trackRun(execute(runId, { fork: true })
    .then((r) => {
      // The Mac is off: a fork can't start either, so it joins the normal queue.
      if (!stopping && r === 'wait') {
        forks.delete(runId);
        const q = queues.get(projectId) || [];
        q.push(runId);
        queues.set(projectId, q);
        pump(projectId);
      }
    })
    .catch((e) => addLog('error', `Запуск ${runId}: ${e.message}`))
    .finally(() => forks.delete(runId)));
}

// What the chat was busy with, for a fork that has no session to copy.
function recentSummary(projectId, exceptId) {
  const rows = all("SELECT prompt, result, status FROM runs WHERE project_id = ? AND id != ? AND status IN ('done','error','running') ORDER BY id DESC LIMIT 4", projectId, exceptId).reverse();
  if (!rows.length) return '';
  const lines = rows.map((x) => `- Запрос: ${String(x.prompt || '').replace(/\s+/g, ' ').slice(0, 300)}${x.result ? `\n  Ответ: ${String(x.result).replace(/\s+/g, ' ').slice(0, 400)}` : ' (ещё идёт)'}`);
  return `(Контекст: в этом чате параллельно идёт другая задача. Последние запросы и ответы:\n${lines.join('\n')})\n\n`;
}

// ---------- session rotation ----------
// A live chat (the owner's messages from the bot or the dashboard) does not carry the whole
// conversation forever: after a long pause, once the context is big, or on /new, the next message
// starts a fresh session that begins with a short handoff written from the old one.
const LIVE = new Set(['bot', 'ui']);
export function requestNewSession(projectId) {
  const p = get('SELECT session_id FROM projects WHERE id = ?', Number(projectId));
  if (!p?.session_id) return false;
  kvSet('session_rotate', { ...kvGet('session_rotate', {}), [projectId]: true });
  return true;
}
const ctxTokens = (sid) => kvGet('session_ctx', {})[sid] || 0;
function saveCtxTokens(sid, tokens) {
  const all0 = kvGet('session_ctx', {});
  all0[sid] = tokens;
  // Keep the newest 200 sessions.
  const keys = Object.keys(all0);
  if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete all0[k];
  kvSet('session_ctx', all0);
}
function rotateReason(project, runId) {
  const forced = kvGet('session_rotate', {})[project.id];
  if (forced) return 'по команде';
  if (!config.sessionRotate) return null;
  const last = get('SELECT MAX(COALESCE(finished_at, started_at)) t FROM runs WHERE project_id = ? AND session_id = ? AND id != ?', project.id, project.session_id, runId)?.t;
  if (last && Date.now() - last > config.sessionGapHours * 3600000) return `перерыв больше ${config.sessionGapHours} ч`;
  const tokens = ctxTokens(project.session_id);
  if (tokens > config.sessionMaxTokens) return `разговор вырос до ${Math.round(tokens / 1000)} тыс. токенов`;
  return null;
}
// What the new session needs to go on: decisions, open items, the last exchanges, awaited buttons.
export async function makeHandoff(project, runId) {
  const rows = all("SELECT id, prompt, result, status, finished_at FROM runs WHERE project_id = ? AND session_id = ? AND id != ? AND status IN ('done','error','stopped') ORDER BY id DESC LIMIT 14", project.id, project.session_id, runId).reverse();
  if (!rows.length) return '';
  const clean = (t) => String(t || '').replace(/<mainframe-(recall|worklog|status)>[\s\S]*?<\/mainframe-\1>/g, '').replace(/\s+/g, ' ').trim();
  const history = rows.map((x) => `Владелец: ${clean(x.prompt).slice(0, 1200)}\nОтвет: ${clean(x.result).slice(0, 1600)}`).join('\n\n');
  let summary = '';
  try {
    const out = await structured({
      prompt: `Разговор владельца с помощником (последние обмены, старые сверху):\n\n${history}`,
      system: 'Ты пишешь передачу дел для новой сессии того же помощника. По-русски, коротко, только факты из разговора, без длинных тире. Разделы: «Решили» (решения и договорённости), «Открыто» (что не доделано, что обещано сделать, что ждёт ответа владельца), «Ждём ответа» (если последний ответ помощника предлагал кнопки или вопрос: какие варианты). Пустой раздел пропусти. Не больше 1500 символов.',
      schema: { type: 'object', properties: { handoff: { type: 'string' } }, required: ['handoff'] },
      tools: [], maxTurns: 2,
    });
    summary = String(out?.handoff || '');
    // Too long: cut at a line end, never mid-sentence.
    if (summary.length > 2200) summary = `${summary.slice(0, 2200).replace(/\n[^\n]*$/, '')}\n…`;
  } catch (e) { addLog('error', `Передача дел: ${e.message.slice(0, 120)}`); }
  const last = rows.slice(-3);
  const lastLines = last.map((x) => `- Владелец: ${clean(x.prompt).slice(0, 300)}\n  Ты: ${clean(x.result).replace(/\[\[[^\]]*\]\]/g, '').slice(0, 400)} (ref: run:${x.id})`).join('\n');
  // Buttons the last answer offered: the owner may tap one of them next.
  const buttons = /\[\[(?:кнопки|buttons):\s*(.+?)\]\]/i.exec(String(last[last.length - 1]?.result || ''))?.[1];
  const refs = rows.slice(0, -3).map((x) => `run:${x.id}`).join(', ');
  const work = config.workLog.inject ? workLogTail({ max: 1000 }) : '';
  return `<handoff>\nЭто новая сессия этого чата: прошлая закрыта (${project.name}). Передача дел из неё, это контекст, а не новое задание. Если владелец отвечает кнопкой или коротким «да», ориентируйся на «Ждём ответа» и последние обмены. Дословно любой обмен открывается через mainframe recall_open по ref.\n${summary ? `${summary}\n` : ''}${buttons ? `Последний ответ предлагал кнопки: ${buttons}\n` : ''}Последние обмены:\n${lastLines}${refs ? `\nРаньше в этой сессии: ${refs}` : ''}${work ? `\nРеестр «что сделано»:\n${work}` : ''}\n</handoff>\n\n`;
}

// Rehydrate never-started work without cloning it or losing cron, deferred, parent and inbox links.
export function restoreQueuedRuns() {
  if (stopping) return 0;
  const rows = all("SELECT id, project_id FROM runs WHERE status = 'queued' ORDER BY id");
  for (const { id, project_id: pid } of rows) {
    const q = queues.get(pid) || [];
    if (!q.includes(id) && !preflight.has(id) && !active.has(id) && !forks.has(id)) q.push(id);
    queues.set(pid, q);
  }
  for (const pid of new Set(rows.map((r) => r.project_id))) pump(pid);
  return rows.length;
}

function pump(projectId) {
  if (stopping || pumping.has(projectId) || waitingMac.has(projectId) || [...active.values()].some((a) => a.projectId === projectId && !a.fork)) return;
  const q = queues.get(projectId) || [];
  const next = q.shift();
  if (!next) return;
  pumping.add(projectId);
  preflight.add(next);
  trackRun(execute(next)
    .then((r) => {
      if (stopping || r !== 'wait' || !get("SELECT id FROM runs WHERE id = ? AND status = 'queued'", next)) return;
      // The Mac is off: preserve queue ordering and retry before opening a model session.
      (queues.get(projectId) || queues.set(projectId, []).get(projectId)).unshift(next);
      const t = setTimeout(() => { waitingMac.delete(projectId); pump(projectId); }, 60000);
      t.unref();
      waitingMac.set(projectId, t);
    })
    .catch((e) => addLog('error', `Запуск ${next}: ${e.message}`))
    .finally(() => { preflight.delete(next); pumping.delete(projectId); pump(projectId); }));
} // a reset (/clear, a crash) starts the totals again

// ---------- the subscription's limit: runs wait for the reset (deferred_runs, survives a restart) ----------
// Work that goes on by itself (25.11.2026: the owner wants long tasks finished without «продолжай»).
const BG_RESUME = '(Фоновая работа по этой задаче оборвалась после твоего ответа. Проверь, что уже сделано, и доделай до конца. Владельцу напиши только итог.)';
const AUTO_GO = '(Автопродолжение. Владелец заранее разрешил делать до конца и не ждать его «да». Не спрашивай: сделай то, что предложил в прошлом ответе (рекомендуемый вариант), целиком: тесты, коммит, пуш, выкладка своих сайтов, проверка. В итоге коротко: что сделано и как откатить.)';
const LIMIT_CONTINUE = '(Лимит подписки Claude сбросился. Продолжи эту задачу с того места, где остановился, сделанное не повторяй.)';
function deferRun(r, { reason, until, started }) {
  if (started && r.origin !== 'inbox') return; // the user must review any already-started non-isolated work
  const prompt = started && !String(r.prompt).startsWith(LIMIT_CONTINUE) ? `${LIMIT_CONTINUE}\n\n${r.prompt}` : r.prompt;
  run('INSERT INTO deferred_runs (run_id, project_id, origin, inbox_id, prompt, reason, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    r.id, r.project_id, r.origin, r.inbox_id, prompt, reason, until || 0, now());
}
// Every 30 s: limit runs whose reset came, access runs once the breaker closed.
let deferredTimer = null;
let firstDeferredTick = null;
export function startDeferred() {
  if (stopping || deferredTimer) return;
  const tick = () => {
    if (stopping || isPaused()) return;
    for (const d of all("SELECT * FROM deferred_runs WHERE status = 'waiting' ORDER BY id")) {
      // Older releases also deferred work that might have changed an external system.
      if (d.origin !== 'inbox' && [LIMIT_CONTINUE, BG_RESUME].some((prefix) => String(d.prompt).startsWith(prefix))) {
        const why = 'Эта задача дошла до внешних действий до сбоя или лимита. Проверь результат перед ручным повтором.';
        run("UPDATE deferred_runs SET status = 'dropped' WHERE id = ?", d.id);
        run("UPDATE runs SET status = 'stopped', result = ?, finished_at = ? WHERE id = ? AND status = 'deferred'", why, now(), d.run_id);
        bus.change('run', d.run_id);
        continue;
      }
      const ready = d.reason === 'limit' ? Date.now() >= d.due_at && !limitUntil() : !breakerOpen();
      if (!ready) continue;
      try {
        const project = get('SELECT * FROM projects WHERE id = ?', d.project_id);
        if (!project) { run("UPDATE deferred_runs SET status = 'dropped' WHERE id = ?", d.id); continue; }
        const id = transaction(() => {
          if (!run("UPDATE deferred_runs SET status = 'starting' WHERE id = ? AND status = 'waiting'", d.id).changes) return null;
          const runId = insertQueuedRun({ project, prompt: d.prompt, origin: d.origin, inboxId: d.inbox_id, parentRunId: d.run_id });
          run("UPDATE deferred_runs SET status = 'started', new_run_id = ? WHERE id = ?", runId, d.id);
          if (d.inbox_id) run('UPDATE inbox SET run_id = ? WHERE id = ? AND run_id = ?', runId, d.inbox_id, d.run_id);
          return runId;
        });
        if (id == null) continue;
        launchQueuedRun(id, project, d.origin, d.prompt);
        addLog('run', `Отложенная задача №${d.run_id} продолжена как №${id}`, id);
      } catch (e) { addLog('error', `Отложенная задача №${d.run_id}: ${e.message}`); }
    }
  };
  deferredTimer = setInterval(tick, 30000);
  deferredTimer.unref();
  firstDeferredTick = setTimeout(tick, 5000);
  firstDeferredTick.unref();
}

// Recall refs a session already has in its context; null forgets them (after compaction).
function saveRecallSeen(sessionId, set) {
  const all0 = kvGet('recall_seen', {});
  if (set) all0[sessionId] = [...set].slice(-300); else delete all0[sessionId];
  const ks = Object.keys(all0);
  for (const k of ks.slice(0, Math.max(0, ks.length - 100))) delete all0[k];
  kvSet('recall_seen', all0);
}

// One line about what is down, in front of a run that needs the Mac.
function statusNote(tools) {
  const lines = [];
  if (tools.mac) {
    const down = bridgesDown();
    if (down.length) lines.push(`Сейчас недоступно на Mac: ${down.join(', ')} (мост не отвечает). Если задача требует их, сразу скажи владельцу об этом, не жди и не повторяй вызовы.`);
  }
  return lines.length ? `<mainframe-status>\n${lines.join('\n')}\n</mainframe-status>\n\n` : '';
}

async function executePultGpt(r, project, fork) {
  const abort = new AbortController();
  if (!run("UPDATE runs SET status = 'running', session_id = NULL, started_at = ? WHERE id = ? AND status = 'queued'", now(), r.id).changes) return;
  active.set(r.id, { abort, projectId: project.id, fork, startedAt: Date.now() });
  addEvent(r.id, 'system', 'Модель: GPT · память, вложения и личные задачи');
  bus.change('run', r.id);
  let status = 'error', result;
  try {
    const history = all("SELECT prompt, result FROM runs WHERE project_id = ? AND model = ? AND origin IN ('ui', 'bot') AND status = 'done' AND id < ? ORDER BY id DESC LIMIT 4", project.id, PULT_GPT, r.id).reverse();
    const input = pultInput(r.prompt, UPLOAD_DIR);
    const command = explicitTodo(r.prompt);
    if (command?.kind === 'add') {
      const saved = addTodo(command.title);
      result = `Добавил задачу №${saved.id}: ${saved.title}`;
    } else if (command?.kind === 'done') {
      const saved = setTodoDone(command.id);
      result = `Отметил задачу №${saved.id} выполненной: ${saved.title}`;
    } else if (command?.kind === 'list') {
      result = listTodos().open.map(t => `№${t.id}: ${t.title}`).join('\n') || 'Открытых задач нет.';
    } else {
      // Only owner memory snippets; don't forward inbox or other projects' conversations.
      const memory = (input.prompt.trim() ? recall({ query: input.prompt, kind: 'memory', limit: 4 }) : [])
        .map(n => `${n.title}: ${n.snip}`).join('\n').slice(0, 2800);
      result = await gptAnswer(redact(pultPrompt({ name: project.name, role: project.description, history, ...input, memory })), {
        signal: abort.signal, images: input.images,
      });
    }
    abort.signal.throwIfAborted();
    if (!result?.trim()) throw new Error('GPT не вернул ответ');
    status = 'done';
    addEvent(r.id, 'text', redact(result));
  } catch (e) {
    status = abort.signal.aborted ? 'stopped' : 'error';
    result = status === 'stopped' ? 'Остановлено' : e.message;
    if (status === 'error') addEvent(r.id, 'error', redact(result));
  } finally {
    active.delete(r.id);
  }
  finishWithout(r, project, status, redact(result));
}

async function execute(runId, { fork = false } = {}) {
  if (stopping) return;
  const r = get('SELECT * FROM runs WHERE id = ?', runId);
  if (!r || r.status !== 'queued') return;
  const project = get('SELECT * FROM projects WHERE id = ?', r.project_id);
  if (!project) {
    run("UPDATE runs SET status = 'error', result = 'Проект удалён', finished_at = ? WHERE id = ?", now(), runId);
    bus.change('run', runId);
    return;
  }
  if (r.model === PULT_GPT && ['ui', 'bot'].includes(r.origin)) return executePultGpt(r, project, fork);
  // The subscription is at its limit, or broken (payment, login): don't spend a call that will fail.
  const live = LIVE.has(r.origin);
  // The owner writes himself: check the subscription for real, the limit may already be reset.
  if (live && limitUntil()) await checkLimitNow();
  if (stopping || !get("SELECT id FROM runs WHERE id = ? AND status = 'queued'", runId)) return;
  const until = config.limitResume ? limitUntil() : 0;
  if (until || (breakerOpen() && !live)) {
    const reason = until ? 'limit' : 'access';
    if (reason === 'access' && r.origin === 'cron') {
      // A scheduled task comes again by its schedule: skip this one instead of piling them up.
      return finishWithout(r, project, 'stopped', 'Пропущено: подписка Claude не работает (оплата или вход), фоновые задачи на паузе.\n[[тихо]]');
    }
    deferRun(r, { reason, until, started: false });
    const line = reason === 'limit'
      ? `Лимит подписки Claude до ${whenLabel(until)}: выполню это сразу после сброса.${live ? '' : '\n[[тихо]]'}`
      : 'Подписка Claude не работает (оплата или вход): задача ждёт восстановления и запустится сама.\n[[тихо]]';
    return finishWithout(r, project, 'deferred', line);
  }
  const isolatedInbox = r.origin === 'inbox';
  const onMac = !isolatedInbox && isMacProject(project.cwd);
  if (onMac) {
    const online = await macOnline();
    if (stopping || !get("SELECT id FROM runs WHERE id = ? AND status = 'queued'", runId)) return;
    if (!online) {
      if (!waitingNoted.has(runId)) {
        waitingNoted.add(runId);
        addEvent(runId, 'system', 'Жду Mac: файлы этого проекта на Mac, а он сейчас выключен. Запущу сам, как только он включится.');
        addLog('run', `[${project.name}] ждёт Mac`, runId);
      }
      return 'wait';
    }
  }
  waitingNoted.delete(runId);
  const abortController = new AbortController();
  if (!run("UPDATE runs SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued'", now(), runId).changes) return;
  active.set(runId, { abort: abortController, projectId: project.id, fork, startedAt: Date.now() });
  bus.change('run', runId);

  // A fresh session for a live chat that paused long or grew big (see rotateReason).
  let handoff = '';
  if (!isolatedInbox && !fork && project.session_id && LIVE.has(r.origin)) {
    const why = rotateReason(project, runId);
    if (why) {
      handoff = await makeHandoff(project, runId).catch(() => '');
      if (!abortController.signal.aborted) {
        const flags = kvGet('session_rotate', {});
        if (flags[project.id]) { delete flags[project.id]; kvSet('session_rotate', flags); }
        run('UPDATE projects SET session_id = NULL WHERE id = ?', project.id);
        project.session_id = null;
        addEvent(runId, 'system', `Новая сессия (${why}), передача дел: ${handoff.length} симв.`);
        addLog('run', `[${project.name}] новая сессия: ${why}`, runId);
      }
    }
  }
  // Model and tools by the task: a short "да" doesn't need Opus, a question about money doesn't need the browser.
  const recent = isolatedInbox ? '' : all('SELECT prompt FROM runs WHERE project_id = ? AND id < ? AND started_at > ? ORDER BY id DESC LIMIT 3', project.id, runId, Date.now() - 6 * 3600000)
    .map((x) => String(x.prompt || '').slice(0, 2000)).join('\n');
  const tools = isolatedInbox ? { mac: false, telegram: false, why: 'входящие: только чтение базы знаний' }
    : chooseTools({ prompt: r.prompt, recent, projectId: project.id, origin: r.origin, composioOn: composioConfigured() });
  // The Mac is asked about its bridges only here, when the work needs it (Kai 7.12.2026: no background checks).
  if (tools.mac) await Promise.all([checkBridges(), checkBridge()]).catch((e) => addLog('error', `Проверка мостов: ${e.message.slice(0, 160)}`));
  // A resumed (or forked) session keeps the model its last run used: switching loses the cache.
  const resume = !isolatedInbox && Boolean(project.session_id);
  const lastModel = resume ? get('SELECT model FROM runs WHERE project_id = ? AND session_id = ? AND model IS NOT NULL AND id < ? ORDER BY id DESC LIMIT 1', project.id, project.session_id, runId)?.model : null;
  const pick = chooseModel({ prompt: r.prompt, origin: r.origin, resume, lastModel, project: project.name });
  // The last exchange of this chat: a short «да» is read together with what it answers.
  const prev = get("SELECT prompt, result FROM runs WHERE project_id = ? AND id < ? AND status = 'done' ORDER BY id DESC LIMIT 1", project.id, runId);
  const guard = { consent: consentOf({ prompt: r.prompt, origin: r.origin, prevResult: prev?.result || '' }), testsPassed: false, warnings: [], origin: r.origin, sysOk: sysConsent({ prompt: r.prompt, origin: r.origin }) };
  const options = isolatedInbox
    ? inboxRoleOptions(config.kbDir, abortController)
    : baseOptions({ cwd: project.cwd, abortController, runId, tools, guard });
  // Kai 6.12.2026: the agent's own description («Что ИИ знает о своей работе» in the pult) goes with every run,
  // so an agent Kai writes to in the pult chat works as that agent, not as a general helper. Before, only the
  // dispatcher saw it. Kai writes these descriptions himself, so they win over the general rules above.
  const role = String(project.description || '').trim();
  if (!isolatedInbox && role) options.systemPrompt.append += `\n\nТы агент «${project.name}» в команде владельца. Твоя роль и правила (описание агента, его задаёт владелец; если оно расходится с общими правилами выше, следуй ему):\n${role}`;
  if (pick.model) options.model = pick.model;
  run('UPDATE runs SET model = ? WHERE id = ?', options.model || null, runId);
  addEvent(runId, 'system', `Модель: ${modelName(options.model)} (${pick.why}) · инструменты: ${tools.why}`);
  if (onMac) options.pathToClaudeCodeExecutable = config.macRunner;
  if (resume) options.resume = project.session_id;
  // A fork copies the conversation into a new session; the project keeps its main session.
  if (fork && resume) options.forkSession = true;
  const deny = tools.telegram !== false && !tools.tgRare ? TG_RARE_TOOLS : [];
  if (deny.length) options.disallowedTools = deny;

  let status = 'error';
  let result = '';
  let sessionId = isolatedInbox ? null : project.session_id;
  let lastCtx = 0;
  let final = null; // the result message of the first turn: the answer to the owner's message
  const later = []; // results of turns that background work (agents, subtasks) started afterwards
  let limitReset = null;
  let afterAnswerError = null; // background work failed after the answer went out
  let lastUsage = null; // the last result message: running totals of spend
  let earlyTimer = null; // sends the answer early when background work keeps the run going
  let earlySent = false;
  const base = usageBase(project.id, sessionId, runId);
  try {
    abortController.signal.throwIfAborted();
    if (!isolatedInbox && !path.isAbsolute(project.cwd || '')) throw new Error(`Папка проекта должна быть полным путём, сейчас: «${project.cwd || ''}»`);
    if (!isolatedInbox && !fs.existsSync(project.cwd)) fs.mkdirSync(project.cwd, { recursive: true });
    // Related notes and history go in front of the message (not into the system prompt, which
    // would break the prompt cache of the whole conversation). Other people's work is skipped.
    let prompt = r.prompt;
    let recallSeen = new Set();
    if (!isolatedInbox && fork && !project.session_id) prompt = `${recentSummary(project.id, runId)}${prompt}`;
    if (r.origin !== 'inbox') {
      // What this conversation already got from recall is not sent again (kept per session, reset on compaction).
      if (project.session_id) recallSeen = new Set(kvGet('recall_seen', {})[project.session_id] || []);
      const ctx = await recallContext(r.prompt, { project: project.name, context: prev ? `${prev.prompt}\n${prev.result}` : '', seen: recallSeen }).catch(() => '');
      abortController.signal.throwIfAborted();
      if (project.session_id && !fork) saveRecallSeen(project.session_id, recallSeen);
      if (ctx) { prompt = `${ctx}${prompt}`; addEvent(runId, 'system', `Подсказки из памяти: ${(ctx.match(/^- /gm) || []).length}`); }
      // The work register: sent when the conversation has not seen this version of it yet.
      if (config.workLog.inject) {
        const tail = workLogTail();
        const seen = kvGet('worklog_seen', {});
        const key = project.session_id || `new:${runId}`;
        if (tail && (handoff || seen[key] !== tail.length + tail.slice(0, 200))) {
          if (!handoff) prompt = `${workLogBlock(tail)}${prompt}`;
          if (project.session_id) { seen[key] = tail.length + tail.slice(0, 200); const ks = Object.keys(seen); for (const k of ks.slice(0, Math.max(0, ks.length - 200))) delete seen[k]; kvSet('worklog_seen', seen); }
        }
      }
    }
    if (!isolatedInbox) prompt = `${statusNote(tools)}${prompt}`;
    if (handoff) prompt = `${handoff}${prompt}`;
    const q = sdkQuery({ prompt, options });
    for await (const m of q) {
      abortController.signal.throwIfAborted();
      if (!isolatedInbox && m.session_id && m.session_id !== sessionId) {
        sessionId = m.session_id;
        run('UPDATE runs SET session_id = ? WHERE id = ?', sessionId, runId);
        if (recallSeen.size && !fork) saveRecallSeen(sessionId, recallSeen);
        if (!fork) {
          run('UPDATE projects SET session_id = ? WHERE id = ?', sessionId, project.id);
          bus.change('project', project.id);
        }
      }
      if (m.type === 'system' && m.subtype === 'compact_boundary' && sessionId) saveRecallSeen(sessionId, null);
      else if (m.type === 'system' && m.subtype === 'init') {
        const failed = (m.mcp_servers || []).filter((s) => s.status !== 'connected').map((s) => `${s.name}: ${s.status}`);
        addEvent(runId, 'system', `Сессия запущена · ${m.model}${failed.length ? ` · MCP не подключены: ${failed.join(', ')}` : ''}`);
      } else if (m.type === 'rate_limit_event' && m.rate_limit_info?.status === 'rejected' && m.rate_limit_info.resetsAt) {
        const t = Number(m.rate_limit_info.resetsAt);
        limitReset = t < 1e12 ? t * 1000 : t;
      } else if (m.type === 'assistant' && !m.parent_tool_use_id) {
        // How big the conversation is now: everything the model read for this step.
        const u = m.message?.usage;
        if (u && sessionId) lastCtx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        for (const b of m.message?.content || []) {
          if (b.type === 'text' && b.text.trim()) addEvent(runId, 'text', b.text);
          else if (b.type === 'tool_use') addEvent(runId, 'tool', { name: b.name, input: briefInput(b.name, b.input) });
        }
        if (m.error && m.error !== 'authentication_failed') addEvent(runId, 'error', String(m.error));
      } else if (m.type === 'result') {
        // A background agent finishing after the answer starts another turn with its own result:
        // the answer to the owner stays the first one, the later ones are reported separately.
        // An empty first result is replaced by the first non-empty one (src/finalpick.js).
        const picked = pickFinal(final, m);
        final = picked.final;
        if (picked.report) { later.push(picked.report); addEvent(runId, 'bg_report', picked.report); }
        // The owner's message is answered but the run goes on (a background agent): the answer
        // goes out now instead of after all the background work.
        if (live && !fork && !earlyTimer && final.subtype === 'success' && !final.is_error && String(final.result || '').trim()) {
          const answer = final.result;
          earlyTimer = setTimeout(() => {
            const a = active.get(runId);
            if (!a || stopping || abortController.signal.aborted) return;
            a.answered = true;
            earlySent = true;
            addEvent(runId, 'system', 'Ответ отправлен, фоновая работа продолжается');
            const row = get('SELECT * FROM runs WHERE id = ?', runId);
            for (const fn of answeredListeners) Promise.resolve().then(() => fn({ ...row, status: 'done', result: answer, finished_at: now() }, project)).catch((e) => addLog('error', `onRunAnswered: ${e.message}`));
          }, EARLY_AFTER_MS);
        }
        // Spend counts every turn: the last result carries the running total.
        lastUsage = m;
      }
    }
    abortController.signal.throwIfAborted();
    if (final) {
      result = final.subtype === 'success' ? (final.result || '') : `Ошибка: ${final.subtype}`;
      status = final.subtype === 'success' && !final.is_error ? 'done' : 'error';
      if (final.is_error && final.result) result = final.result;
    }
  } catch (e) {
    if (abortController.signal.aborted) {
      status = 'stopped';
      result = stopping ? 'Остановлено при завершении работы. Часть действий могла выполниться; автоматического повтора не будет.' : 'Остановлено';
    } else if (final && final.subtype === 'success' && !final.is_error) {
      // The answer was already given; only the background work after it failed.
      status = 'done';
      result = final.result || '';
      addEvent(runId, 'error', `После ответа: ${e.message}`);
      afterAnswerError = e.message;
    } else {
      status = 'error';
      result = e.message;
    }
  } finally {
    if (earlyTimer) clearTimeout(earlyTimer);
    active.delete(runId);
    if (lastCtx && sessionId) saveCtxTokens(sessionId, lastCtx);
  }
  // The background work finished before the first answer went out: one message with its result,
  // without the «беру, пришлю итог» that came first.
  // Only reports with something to say replace it: a quiet one ([[тихо]], buttons only) keeps the answer.
  const said = later.filter((x) => String(x || '').split('\n').some((l) => l.trim() && !/^\s*\[\[.*\]\]\s*$/.test(l)));
  if (!earlySent && said.length && status === 'done') {
    result = said.join('\n\n');
    addEvent(runId, 'system', 'Работа закончилась быстро: один итог без промежуточного ответа');
  }
  const spend = lastUsage ? (() => {
    const tot = usageTotals(lastUsage);
    const costTotal = lastUsage.total_cost_usd ?? null;
    return {
      costTotal, cost: costTotal == null ? null : Math.round(minus(costTotal, base.cost) * 10000) / 10000,
      tot, own: base.known ? { in: minus(tot.in, base.usage.in), out: minus(tot.out, base.usage.out), cr: minus(tot.cr, base.usage.cr), cw: minus(tot.cw, base.usage.cw) } : {},
    };
  })() : null;

  // The subscription: limit (wait for the reset, continue by itself), payment or login (the breaker).
  const kind = status === 'error' ? failureKind(result) : null;
  if (status === 'done') noteSuccess();
  if (kind === 'access') {
    setAuthError(result);
    noteAccessFailure(result);
    result = `Подписка Claude не работает: оплата или вход (${result.replace(/^Claude Code returned an error result:\s*/i, '').slice(0, 160)}). Если доступ отключила организация, его может вернуть её администратор. GPT-чат остаётся доступен. Задачи с инструментами автоматически не повторяю.`;
  } else if (kind === 'limit' && config.limitResume) {
    const { until: at, first } = noteLimit(result, limitReset);
    if (isolatedInbox) {
      deferRun(r, { reason: 'limit', until: at, started: true });
      result = `Упёрся в лимит подписки, вернусь к разбору в ${whenLabel(at)}.${first || live ? '' : '\n[[тихо]]'}`;
      status = 'deferred';
    } else {
      result = `Лимит подписки до ${whenLabel(at)}. Задачу не повторяю автоматически: часть действий могла выполниться. Проверь результат перед повтором.`;
      status = 'stopped';
    }
  } else if (status === 'error' && AUTH_RE.test(result)) setAuthError(result);
  else if (status === 'done') setAuthError(null);

  // A lost link is not evidence the remote command did not complete.
  const linkLost = onMac && status === 'error' && /exited with code (255|97)|closed by remote host|Connection reset|Broken pipe/i.test(result);
  if (linkLost) {
    status = 'stopped';
    result = 'Связь с Mac прервалась. Часть действий могла выполниться, поэтому повтор не запускаю. Проверь результат перед повтором.';
  }
  if (afterAnswerError) {
    if (failureKind(afterAnswerError) === 'limit' && config.limitResume) noteLimit(afterAnswerError, limitReset);
    result = appendLine(result, '⚠️ Фоновая работа прервалась. Часть действий могла выполниться; автоматического повтора не будет.');
    status = 'stopped';
    addEvent(runId, 'system', 'Фоновое действие не повторено после сбоя');
  }

  // The answer ends asking for a «да» the owner gave in advance («выкладываю?», «сделать?», a first
  // button «Да, …»): it goes on by itself, once in a row. People, money, deletion and git history,
  // DEPLOY_ASK_RE releases and unrequested posts still wait (guards.js asksNeedlessly). The continuation
  // runs as 'system': not the owner's own words, so it cannot release a DEPLOY_ASK_RE product.
  const autoGo = status === 'done' && !stopping && !isPaused() && !fork && ['bot', 'ui', 'system'].includes(r.origin) && config.autoContinue
    && !config.autoContinueSkip.includes(String(project.name || '').trim().toLowerCase())
    && !String(r.prompt).startsWith(AUTO_GO) && !(config.deployAsk && config.deployAsk.test(String(project.cwd || '')))
    && asksNeedlessly(result);
  if (autoGo && scheduleAutoContinuation(project.id, runId)) {
    result = appendLine(result.split('\n').filter((l) => !/^\s*\[\[кнопки:/i.test(l)).join('\n'), '_Не жду ответа, продолжаю сам._');
    addEvent(runId, 'system', 'Автопродолжение: ответ кончился вопросом, на который владелец уже ответил «да»');
  }

  // A resumed session that no longer exists on disk: forget it so the next message starts fresh.
  if (!isolatedInbox && status === 'error' && project.session_id && /No conversation found|session.*not found/i.test(result)) {
    run('UPDATE projects SET session_id = NULL WHERE id = ?', project.id);
    result += '\nСессия не найдена на диске. Следующее сообщение начнёт новую.';
  }
  if (guard.warnings.length) result += `\n\n⚠️ ${[...new Set(guard.warnings)].join(' ')}`;
  // The conversation is big and automatic rotation is off: suggest /new once per conversation.
  if (status === 'done' && live && !fork && config.sessionSoftTokens > 0 && sessionId && lastCtx > config.sessionSoftTokens) {
    const hinted = kvGet('session_soft_hinted', {});
    if (!hinted[sessionId]) {
      hinted[sessionId] = Date.now();
      const ks = Object.keys(hinted); for (const k of ks.slice(0, Math.max(0, ks.length - 200))) delete hinted[k];
      kvSet('session_soft_hinted', hinted);
      result = appendLine(result, `_Разговор большой (≈${Math.round(lastCtx / 1000)} тыс.), напиши /new: начну новый с передачей дел._`);
    }
  }
  const lastText = get("SELECT content FROM run_events WHERE run_id = ? AND kind = 'text' ORDER BY id DESC LIMIT 1", runId)?.content || '';
  if (status === 'error' && (!lastText || !result.includes(lastText.slice(0, 60)))) addEvent(runId, 'error', result);
  run(`UPDATE runs SET status = ?, result = ?, cost = ?, cost_total = ?, usage_total = ?, tokens_in = ?, tokens_out = ?, tokens_cache_read = ?, tokens_cache_write = ?, ctx_tokens = ?, finished_at = ? WHERE id = ?`,
    status, redact(result), spend?.cost ?? null, spend?.costTotal ?? null, spend ? JSON.stringify(spend.tot) : null,
    spend?.own.in ?? null, spend?.own.out ?? null, spend?.own.cr ?? null, spend?.own.cw ?? null, lastCtx || null, now(), runId);
  addLog('run', `[${project.name}] ${status === 'done' ? 'готово' : status}: ${result.slice(0, 200)}`, runId);
  if (later.length) addLog('run', `[${project.name}] отчёты фоновой работы после ответа: ${later.length}`, runId);
  bus.change('run', runId);
  const finished = get('SELECT * FROM runs WHERE id = ?', runId);
  // Notifications and reply drafts run in the background: the next queued run starts now.
  for (const fn of listeners) {
    Promise.resolve().then(() => fn(finished, project)).catch((e) => addLog('error', `onRunFinished: ${e.message}`));
  }
}
// A line at the end of an answer, above its button lines ([[...]]), so the buttons stay last.
function appendLine(text, line) {
  const lines = String(text || '').split('\n');
  let i = lines.length;
  while (i > 0 && /^\s*(\[\[.*\]\])?\s*$/.test(lines[i - 1])) i--;
  return [...lines.slice(0, i), '', line, ...lines.slice(i)].join('\n');
}

// A run that ends without calling the model (deferred, skipped): same bookkeeping as a normal finish.
function finishWithout(r, project, status, result) {
  run('UPDATE runs SET status = ?, result = ?, finished_at = ? WHERE id = ?', status, result, now(), r.id);
  addLog('run', `[${project.name}] ${status}: ${result.split('\n')[0].slice(0, 200)}`, r.id);
  bus.change('run', r.id);
  const finished = get('SELECT * FROM runs WHERE id = ?', r.id);
  for (const fn of listeners) Promise.resolve().then(() => fn(finished, project)).catch((e) => addLog('error', `onRunFinished: ${e.message}`));
}

export function stopRun(runId) {
  // A run waiting for the subscription limit: its continuation is dropped.
  if (run("UPDATE deferred_runs SET status = 'dropped' WHERE run_id = ? AND status = 'waiting'", Number(runId)).changes) {
    run("UPDATE runs SET status = 'stopped' WHERE id = ? AND status = 'deferred'", Number(runId));
    bus.change('run', Number(runId));
    return true;
  }
  const a = active.get(Number(runId));
  if (a) {
    a.abort.abort();
    return true;
  }
  const r = get("SELECT * FROM runs WHERE id = ? AND status = 'queued'", Number(runId));
  if (r) {
    const q = queues.get(r.project_id) || [];
    queues.set(r.project_id, q.filter((id) => id !== r.id));
    run("UPDATE runs SET status = 'stopped', finished_at = ? WHERE id = ?", now(), r.id);
    bus.change('run', r.id);
    return true;
  }
  return false;
}

export function scheduleAutoContinuation(projectId, parentRunId) {
  if (stopping || isPaused() || pendingContinuations.has(parentRunId)) return false;
  const timer = setTimeout(() => {
    pendingContinuations.delete(parentRunId);
    if (stopping || isPaused()) return;
    try { startRun({ projectId, origin: 'system', prompt: AUTO_GO, parentRunId }); }
    catch (e) { addLog('error', `Автопродолжение: ${e.message}`); }
  }, 1500);
  pendingContinuations.set(parentRunId, timer);
  return true;
}

// Kill switch: stop everything and pause automatic actions until resumed.
export function stopAll() {
  kvSet('paused', true);
  for (const timer of pendingContinuations.values()) clearTimeout(timer);
  pendingContinuations.clear();
  for (const [id] of active) stopRun(id);
  stopGptAsks();
  for (const [pid, q] of queues) {
    for (const id of q) run("UPDATE runs SET status = 'stopped', finished_at = ? WHERE id = ?", now(), id);
    queues.set(pid, []);
  }
  run("UPDATE runs SET status = 'stopped', finished_at = ? WHERE status = 'queued'", now());
  for (const t of waitingMac.values()) clearTimeout(t);
  waitingMac.clear();
  run("UPDATE deferred_runs SET status = 'dropped' WHERE status = 'waiting'");
  addLog('system', 'Всё остановлено. Автоматика на паузе.');
}

export function resumeAll() {
  kvSet('paused', false);
  addLog('system', 'Автоматика снова включена.');
}

// Operational shutdown is not the owner's pause: never-started work remains queued for restart.
export async function stopAgent() {
  stopping = true;
  clearInterval(deferredTimer);
  clearTimeout(firstDeferredTick);
  for (const timer of waitingMac.values()) clearTimeout(timer);
  waitingMac.clear();
  for (const timer of pendingContinuations.values()) clearTimeout(timer);
  pendingContinuations.clear();
  for (const { abort } of active.values()) abort.abort();
  stopGptAsks();
  for (const controller of structuredTasks.keys()) controller.abort();
  await Promise.allSettled([...runTasks, ...structuredTasks.values()]);
}

// One-shot structured call (dispatcher, drafts). Never use ambient tools or a fallback workspace.
export async function structured({ prompt, schema, system, tools = ['Read'], maxTurns = 8, model = config.dispatchModel }) {
  if (stopping) throw new Error('Мейнфрейм останавливается');
  // The subscription is down or at its limit: fail at once instead of a call that cannot work.
  if (breakerOpen()) throw new Error('Claude недоступен (оплата или вход): жду восстановления');
  if (limitUntil()) throw new Error(`Лимит подписки Claude до ${whenLabel(limitUntil())}`);
  const useKb = tools.some((name) => ['Read', 'Grep', 'Glob'].includes(name));
  const kb = kbOptions(useKb ? config.kbDir : undefined);
  const options = {
    ...kb.options, model: resolveModel(model), maxTurns,
    systemPrompt: useKb ? [system, kb.instructions].filter(Boolean).join('\n\n') : system,
    outputFormat: { type: 'json_schema', schema },
    stderr: (d) => { if (!stopping && AUTH_RE.test(d)) setAuthError(d); },
  };
  let out = null;
  let err = null;
  // A hung model call must not block the inbox: give up after 2 minutes.
  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), 120000);
  options.abortController = abortController;
  let settled;
  structuredTasks.set(abortController, new Promise((resolve) => { settled = resolve; }));
  try {
    for await (const m of sdkQuery({ prompt, options })) {
      abortController.signal.throwIfAborted();
      if (m.type === 'result') {
        if (m.subtype === 'success' && m.structured_output) out = m.structured_output;
        else err = m.result || m.subtype;
      }
    }
  } catch (e) {
    err = abortController.signal.aborted ? 'Диспетчер не ответил за 2 минуты' : e.message;
  } finally {
    clearTimeout(timer);
    structuredTasks.delete(abortController);
    settled();
  }
  if (stopping) throw new Error('Мейнфрейм останавливается');
  if (!out) {
    const kind = failureKind(err);
    if (kind === 'access') noteAccessFailure(err);
    else if (kind === 'limit') noteLimit(err);
    if (err && AUTH_RE.test(err)) setAuthError(err);
    throw new Error(err || 'Пустой ответ');
  }
  setAuthError(null);
  noteSuccess();
  return out;
}
