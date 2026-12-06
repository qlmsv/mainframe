import { config } from './config.js';
import { addLog, all, get, recoverInterrupted, kvGet } from './db.js';
import { startWeb, route } from './web.js';
import { loadModules, registerRoutes, startModules } from './modules.js';
import { startBot, stopBot, updateMenuButton } from './bot.js';
import { startTelegramMcp, stopTelegramMcp } from './telegram-mcp.js';
import { watchFeed } from './feed.js';
import { handleFeedEvent, handleMail, handleGroupBatch, classify, recoverUncertainReplies } from './dispatcher.js';
import { watchGroups, stopGroups } from './groups.js';
import { watchMail, stopMail } from './mail.js';
import { startRecall } from './recall.js';
import { startMemory } from './memory.js';
import { startMemoryExtract } from './memory-extract.js';
import { addExpense, listExpenses, financeSummary, rescanInbox, setBalance } from './finance.js';
import { reloadTasks, createTask, resetInterruptedTasks } from './scheduler.js';
import { setMainframeHandlers } from './mcp.js';
import { activeRuns, onRunFinished, startRun, startDeferred, structured, isMacProject, restoreQueuedRuns } from './agent.js';
import { startBreakerProbe, onClaudeRecovered } from './limits.js';
import { logFromRun } from './worklog.js';
import { resumeOutbox } from './outbox.js';
import { ensureMemorySleepTask } from './scheduler.js';
import { startTunnel, stopTunnel } from './tunnel.js';

// Self-restart for code changes: wait until no session is running, then exit;
// launchd (KeepAlive) starts the new code. The run that asked finishes its answer first.
// Several deploys in a row become one restart: wait until a minute passes without a new request
// (each restart drops WhatsApp, Telegram and the pult's live streams; audit 6.12.2026: 43 in 3 days).
let restartRequested = false;
let restartAskedAt = 0;
const RESTART_QUIET_MS = 60000;
let restartTimer = null;
const restartIfIdle = () => {
  if (!restartRequested) return;
  clearTimeout(restartTimer);
  const wait = Math.max(5000, restartAskedAt + RESTART_QUIET_MS - Date.now());
  restartTimer = setTimeout(() => {
    if (activeRuns().length) return; // the next finished run checks again
    if (Date.now() - restartAskedAt < RESTART_QUIET_MS - 1000) return restartIfIdle();
    addLog('system', 'Перезапуск по запросу сессии: применяю новый код');
    process.kill(process.pid, 'SIGTERM');
  }, wait);
};
onRunFinished(() => restartIfIdle());
setMainframeHandlers({ startRun: (a) => startRun(a), createTask: (args) => createTask(args), addExpense: (e) => addExpense(e), setBalance: (b) => setBalance(b), financeSummaryFor: (days) => ({ items: listExpenses({ from: Date.now() - days * 86400000 }), summary: { today: financeSummary().today, month: financeSummary().month, categories: financeSummary().categories } }), requestRestart: () => { restartRequested = true; restartAskedAt = Date.now(); addLog('system', 'Запрошен перезапуск мейнфрейма'); restartIfIdle(); } });

// Optional modules (modules/ and your own personal/): loaded before the web routes and the bot.
await loadModules();
try {
  await startWeb();
} catch (e) {
  console.error(e.code === 'EADDRINUSE'
    ? `Порт ${config.port} уже занят: мейнфрейм, похоже, уже запущен (автозапуск или другой терминал). Второй экземпляр не стартует.`
    : `Не удалось запустить веб-сервер: ${e.message}`);
  process.exit(1);
}
const interrupted = recoverInterrupted();
resetInterruptedTasks();
registerRoutes(route);
try { ensureMemorySleepTask(); } catch (e) { addLog('error', `Ночная уборка памяти: ${e.message}`); }
reloadTasks();
startBot();
// Runs waiting for the subscription limit to reset or for Claude to answer again (src/limits.js).
startDeferred();
startBreakerProbe();
onClaudeRecovered(() => {
  import('./bot.js').then(({ sendOwner }) => sendOwner('✅ Подписка Claude снова работает: фоновые задачи продолжаются.').catch(() => {}));
  // Messages that could not be sorted while Claude was down.
  for (const { id } of all("SELECT id FROM inbox WHERE status = 'new' AND created_at > ?", Date.now() - 86400000)) classify(id).catch(() => {});
});
// The register of finished work: a cheap summary of runs that clearly produced something (src/worklog.js).
onRunFinished((r, project) => { logFromRun(r, project, structured).catch((e) => addLog('error', `Реестр работ: ${e.message.slice(0, 160)}`)); });
// The computer's bridges: checked every minute, restarted when down, one message after a long outage.
import('./bridges.js').then(({ watchBridges }) => import('./bot.js').then(({ sendOwner }) => watchBridges({
  notify: (t) => sendOwner(t, { disable_notification: false }).catch(() => {}),
  busyMac: () => activeRuns().some((id) => { const x = get('SELECT p.cwd FROM runs r JOIN projects p ON p.id = r.project_id WHERE r.id = ?', id); return x && isMacProject(x.cwd); }),
})));
startTunnel(() => updateMenuButton());
import('./modes.js').then(({ watchBridge }) => watchBridge());
import('./macwatch.js').then(({ watchMacTunnel }) => { if (process.env.MAC_RUNNER) watchMacTunnel(); });

if (config.tg.enabled) {
  startTelegramMcp();
  watchFeed(async (event) => {
    if (!event?.chat_id) return;
    await handleFeedEvent(event);
  });
  startRecall();
  startMemory();
  startMemoryExtract();
  watchGroups(async (batch) => { await handleGroupBatch(batch); });
}

watchMail(async (m) => { await handleMail(m); });
import('./alerts.js').then(({ startAlerts }) => import('./bot.js').then(({ sendOwner }) => startAlerts((t) => sendOwner(t, { disable_notification: false }))));
startModules();
// Mark uncertain work before rearming approved sends or restoring never-started work.
resumeOutbox();
const uncertainReplies = recoverUncertainReplies();
if (uncertainReplies) addLog('error', `Ответы: у ${uncertainReplies} доставка не подтверждена после перезапуска`);
if (interrupted) addLog('system', `После перезапуска ${interrupted} начатых задач оставлены остановленными: действия могли уже выполниться`);
restoreQueuedRuns();

try { const n = rescanInbox(); if (n) addLog('system', `Финансы: добавлено ${n} операций из почты`); } catch (e) { addLog('error', `Финансы: ${e.message}`); }
addLog('system', 'Мейнфрейм запущен');

// Messages whose classification was cut off by a restart: classify them again.
for (const { id } of all("SELECT id FROM inbox WHERE status = 'new' AND created_at > ?", Date.now() - 86400000)) {
  classify(id).catch((e) => addLog('error', `Повторный разбор ${id}: ${e.message}`));
}

const shutdown = async (signal) => {
  addLog('system', `Остановлен сигналом ${signal}`);
  stopTunnel();
  stopTelegramMcp();
  stopMail();
  stopGroups();
  await stopBot();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
// The handler must never throw itself: a busy database here used to crash the whole process (audit 6.12.2026).
process.on('unhandledRejection', (e) => {
  try { addLog('error', `unhandled: ${e?.message || e}`); } catch (err) { console.error('unhandled:', e, '| log failed:', err?.message); }
});
