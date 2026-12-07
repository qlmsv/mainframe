import './_env.js';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { defaultProject, run, get, now, recoverInterrupted, INTERRUPTED_RESULT } = await import('../src/db.js');
const { resetInterruptedTasks } = await import('../src/scheduler.js');
const { inboxRoleOptions, kbOptions } = await import('../src/session-options.js');

test('restart preserves never-started runs, task bindings and inbox links without replaying running work', () => {
  const project = defaultProject();
  const addRun = (state) => Number(run(
    "INSERT INTO runs (project_id, status, origin, prompt, started_at) VALUES (?, ?, 'cron', 'placeholder', ?)",
    project.id, state, now()).lastInsertRowid);
  const addTask = (id) => {
    const task = Number(run("INSERT INTO tasks (name, cron, prompt, last_status, enabled) VALUES ('fixture','0 1 * * *','placeholder','running',1)").lastInsertRowid);
    run('INSERT INTO kv (key, value) VALUES (?, ?)', `task_run_${id}`, String(task));
    return task;
  };
  const addInbox = (id) => Number(run(
    "INSERT INTO inbox (source, status, run_id, created_at, updated_at) VALUES ('telegram','forwarded', ?, ?, ?)",
    id, now(), now()).lastInsertRowid);
  const running = addRun('running'), queued = addRun('queued');
  const runTask = addTask(running), queuedTask = addTask(queued);
  const runInbox = addInbox(running), queuedInbox = addInbox(queued);
  assert.equal(recoverInterrupted(), 1);
  resetInterruptedTasks();
  assert.equal(recoverInterrupted(), 0);
  assert.equal(get('SELECT status FROM runs WHERE id = ?', running).status, 'stopped');
  assert.equal(get('SELECT result FROM runs WHERE id = ?', running).result, INTERRUPTED_RESULT);
  assert.equal(get('SELECT status FROM runs WHERE id = ?', queued).status, 'queued');
  assert.equal(get('SELECT last_status FROM tasks WHERE id = ?', runTask).last_status, 'stopped');
  assert.equal(get('SELECT last_status FROM tasks WHERE id = ?', queuedTask).last_status, 'running');
  assert.equal(get('SELECT status FROM inbox WHERE id = ?', runInbox).status, 'routed');
  assert.equal(get('SELECT status FROM inbox WHERE id = ?', queuedInbox).status, 'forwarded');
  assert.equal(get('SELECT value FROM kv WHERE key = ?', `task_run_${queued}`).value, String(queuedTask));
});

test('incoming task has no external operations or ambient project session and only explicit KB docs', async () => {
  const kb = path.join(process.env.DATA_DIR, 'knowledge');
  fs.mkdirSync(kb);
  fs.writeFileSync(path.join(kb, 'help.md'), 'test help document');
  fs.writeFileSync(path.join(kb, 'source.js'), 'not part of knowledge base');
  const opts = inboxRoleOptions(kb);
  assert.deepEqual(opts.tools, ['Read']);
  assert.deepEqual(opts.allowedTools, ['Read']);
  assert.deepEqual(opts.mcpServers, {});
  assert.deepEqual(opts.settingSources, []);
  assert.equal(opts.strictMcpConfig, true);
  assert.equal(opts.persistSession, false);
  assert.equal(opts.resume, undefined);
  assert.equal(opts.permissionMode, 'dontAsk');
  const hook = opts.hooks.PreToolUse[0].hooks[0];
  const doc = fs.realpathSync(path.join(kb, 'help.md'));
  assert.deepEqual(await hook({ tool_name:'Read', tool_input:{ file_path:doc } }), {});
  const relativeRead = await hook({ tool_name:'Read', tool_input:{ file_path:'help.md' } });
  assert.equal(relativeRead.hookSpecificOutput.updatedInput.file_path, doc);
  assert.equal((await hook({ tool_name:'Read', tool_input:{ file_path:path.join(kb, 'source.js') } })).hookSpecificOutput.permissionDecision, 'deny');
});

test('knowledge-base hook lets structured answers through and still blocks other tools', async () => {
  for (const dir of [undefined, path.join(process.env.DATA_DIR, 'knowledge')]) {
    const hook = kbOptions(dir).options.hooks.PreToolUse[0].hooks[0];
    assert.deepEqual(await hook({ tool_name:'StructuredOutput', tool_input:{ reply:'ok' } }), {});
    assert.equal((await hook({ tool_name:'Bash', tool_input:{ command:'ls' } })).hookSpecificOutput.permissionDecision, 'deny');
  }
});

test('a scheduled task switched off in the database does not fire before the next reload', async () => {
  const { fireTask } = await import('../src/scheduler.js');
  const id = Number(run("INSERT INTO tasks (name, cron, prompt, enabled) VALUES ('off','0 1 * * *','placeholder',0)").lastInsertRowid);
  assert.equal(fireTask(id), null);
  assert.equal(get('SELECT last_run_at FROM tasks WHERE id = ?', id).last_run_at, null);
});
