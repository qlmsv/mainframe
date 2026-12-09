import './_env.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';

// Real grammY update dispatch against a loopback transport. Never contacts a Telegram
// account, Apple apps, SMTP, or a model.
const owner = { id: 42, is_bot: false, first_name: 'Owner' };
const me = { id: 1, is_bot: true, first_name: 'Test', username: 'fixture_bot' };
const chat = { id: owner.id, type: 'private' };
const pending = [];
const calls = [];
let updateId = 100;
let bot, db, ui;
const message = (text, extra = {}) => ({
  message_id: updateId, date: Math.floor(Date.now() / 1000), chat, from: owner, text, ...extra,
});

const server = http.createServer(async (req, res) => {
  const parts = [];
  for await (const chunk of req) parts.push(chunk);
  const data = JSON.parse(Buffer.concat(parts).toString() || '{}');
  const json = (result) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(result)); };
  if (req.url === '/apple') {
    if (data.method === 'notifications/initialized') {
      res.writeHead(202).end();
    } else if (data.method === 'initialize') {
      json({ jsonrpc: '2.0', id: data.id, result: { protocolVersion: data.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1.0' } } });
    } else if (data.method === 'tools/call') {
      const list = data.params.name === 'events' ? [{ id: 'meeting|1787749200', summary: 'Встреча <тест> 9:00-10:00' }]
        : data.params.name === 'reminders' ? [{ id: 'reminder:test', summary: 'Позвонить' }] : [];
      json({ jsonrpc: '2.0', id: data.id, result: { content: [{ type: 'text', text: JSON.stringify(list) }] } });
    } else {
      res.writeHead(405).end();
    }
    return;
  }
  const method = req.url.split('/').at(-1);
  if (method !== 'getUpdates') calls.push({ method, ...data });
  let result = true;
  if (method === 'getMe') result = me;
  if (method === 'getUpdates') {
    if (!pending.length) await delay(10);
    result = pending.splice(0);
  }
  if (method === 'sendMessage') result = message(data.text, { message_id: 900 + calls.length, from: me });
  json({ ok: true, result });
});

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const root = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, {
    BOT_TOKEN: '1:fixture', OWNER_TG_ID: String(owner.id), CHANNEL: 'telegram', CHAT_SETUP: 'off',
    TELEGRAM_API_ROOT: root, SPARK_STICKERS: '0', WIDGETS: 'cards', PUBLIC_URL: 'https://pult.example',
    MCP_CONFIG: path.join(process.env.DATA_DIR, 'bot-mcp.json'), MODEL_PROVIDER: 'claude',
    // No embedding model here: on CI it would download 120 MB inside the time a run has to answer.
    SEMANTIC: '0',
  });
  fs.writeFileSync(process.env.MCP_CONFIG, JSON.stringify({ apple: { url: `${root}/apple` } }));
  db = await import('../src/db.js');
  ui = await import('../src/botui.js');
  bot = await import('../src/bot.js');
  db.kvSet('menu_version', 3);
  bot.startBot();
  await until(() => bot.botState.status === 'running');
});

after(async () => {
  try {
    if (db) {
      db.run('UPDATE tasks SET enabled = 0');
      (await import('../src/scheduler.js')).reloadTasks();
    }
    await bot?.stopBot();
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    // A run started the embedding worker and agent timers: leave once done, like the other end-to-end tests.
    await (await import('../src/agent.js')).stopAgent();
    setTimeout(() => process.exit(0), 100).unref();
  }
});

async function until(fn) {
  const deadline = Date.now() + 2500;
  while (Date.now() < deadline) {
    const result = fn();
    if (result) return result;
    await delay(10);
  }
  assert.fail('No matching response from the fixture bot');
}

async function command(text) {
  const first = calls.length;
  const entity = /^\/\w+/.exec(text)?.[0];
  pending.push({
    update_id: ++updateId,
    message: message(text, entity ? { entities: [{ type: 'bot_command', offset: 0, length: entity.length }] } : {}),
  });
  return until(() => calls.slice(first).find((x) => x.method === 'sendMessage'));
}

async function tap(data, text = 'Кнопки') {
  const first = calls.length;
  const id = `q${++updateId}`;
  pending.push({
    update_id: updateId,
    callback_query: { id, from: owner, message: message(text, { from: me }), chat_instance: 'fixture', data },
  });
  const answer = await until(() => calls.slice(first).find((x) => x.method === 'answerCallbackQuery' && x.callback_query_id === id));
  return { answer, edit: calls.slice(first).find((x) => x.method === 'editMessageText') };
}

const buttons = (reply) => reply.reply_markup?.inline_keyboard.flat().map((x) => x.callback_data).filter(Boolean) || [];
const addProject = () => Number(db.run('INSERT INTO projects (name, cwd, created_at) VALUES (?, ?, ?)', 'Проект <тест>', '/fixture', db.now()).lastInsertRowid);
const addInbox = () => Number(db.run('INSERT INTO inbox (source, chat_id, name, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', 'telegram', '43', 'Автор <тест>', 'Новое сообщение', db.now(), db.now()).lastInsertRowid);
const addTask = (name, enabled = 0) => Number(db.run('INSERT INTO tasks (name, cron, prompt, enabled) VALUES (?, ?, ?, ?)', name, '0 1 * * *', 'Ничего не делать', enabled).lastInsertRowid);

test('each menu screen opens through commands, the reply keyboard, or its inline route', async () => {
  const project = addProject();
  const inbox = addInbox();
  const home = (await tap('n:home')).edit;
  assert.ok(buttons(home).includes('n:sys'));
  assert.match((await command('/status')).text, /Ждут решения/);
  assert.match((await command('/inbox')).text, /Автор &lt;тест&gt;/);
  assert.match((await tap('n:inbox')).edit.text, /Входящие/);
  assert.match((await tap(`c:${inbox}`)).edit.text, /Новое сообщение/);
  assert.match((await command('/projects')).text, /Проект &lt;тест&gt;/);
  assert.match((await tap('n:sess')).edit.text, /Сессии/);
  assert.match((await tap(`s:${project}`)).edit.text, /Проект &lt;тест&gt;/);
  const today = (await tap('n:today')).edit;
  assert.match(today.text, /Встреча &lt;тест&gt;/);
  assert.ok(buttons(today).some((x) => x.startsWith('rc:')));
  assert.match((await command('/today')).text, /Позвонить/);
  const system = await command('⚙️ Ещё');
  assert.match(system.text, /Система/);
  assert.ok(buttons(system).includes('n:sched'));
  assert.match((await tap('n:sys')).edit.text, /Mini App: доступен/);
  assert.match((await tap('n:sched')).edit.text, /Задач нет/);
  assert.match((await command('/schedule')).text, /Задач нет/);
  assert.match((await command('/model')).text, /Модель/);
  assert.match((await command('/memory')).text, /Память/);
  assert.match((await command('/app')).text, /Пульт/);
});

test('schedule pages stay navigable, toggles are idempotent, and automation can resume', async () => {
  const task = addTask('Первая <задача>', 1);
  for (let i = 0; i < 10; i++) addTask(`Тестовая задача ${i}`);
  const first = await command('/schedule');
  assert.match(first.text, /1\/2/);
  assert.match(first.text, /Первая &lt;задача&gt;/);
  assert.ok(buttons(first).includes('n:sched:1'));
  const second = (await tap('n:sched:1')).edit;
  assert.match(second.text, /2\/2/);
  assert.doesNotMatch(second.text, /Первая/);
  const off = buttons(first).find((x) => x.startsWith(`tt:${task}:`));
  await tap(off);
  const repeated = await tap(off);
  assert.ok(buttons(repeated.edit).includes(`tt:${task}:0:1`));
  assert.equal(db.get('SELECT enabled FROM tasks WHERE id = ?', task).enabled, 0);
  await tap(`tt:${task}`); // pre-update button still works
  assert.equal(db.get('SELECT enabled FROM tasks WHERE id = ?', task).enabled, 1);
  const stopped = await command('/stop');
  assert.ok(buttons(stopped).includes('sys:resume'));
  assert.match((await tap('n:sys')).edit.text, /Автоматика на паузе/);
  assert.equal((await tap('sys:stale')).answer.show_alert, true);
  assert.equal(db.kvGet('paused'), true);
  const resumed = await tap('sys:resume');
  assert.equal(resumed.answer.text, 'Автоматика включена');
  assert.match(resumed.edit.text, /Автоматика включена/);
});

test('old buttons for deleted rows recover without selecting or running another record', async () => {
  const project = addProject();
  const goneProject = addProject();
  const inbox = addInbox();
  const goneInbox = addInbox();
  const goneTask = addTask('Больше нет');
  const answerToken = ui.tok({ text: 'Устаревший ответ', projectId: goneProject });
  const before = db.get('SELECT COUNT(*) n FROM runs').n;
  await tap(`sel:${project}`, '🧠 Проект');
  assert.equal(db.kvGet('bot_project'), project);
  db.run('INSERT INTO bot_msgs (message_id, inbox_id, created_at) VALUES (?, ?, ?)', 987, goneInbox, db.now());
  db.run('DELETE FROM inbox WHERE id = ?', goneInbox);
  db.run('DELETE FROM projects WHERE id = ?', goneProject);
  db.run('DELETE FROM tasks WHERE id = ?', goneTask);

  for (const kind of ['s', 'sel', 'p', 'ns']) {
    const result = await tap(`${kind}:${goneProject}`);
    assert.match(result.answer.text, /Сессия больше не существует/);
    assert.match(result.edit.text, /Сессии/);
  }
  assert.equal(db.kvGet('bot_project'), project);
  for (const data of [`c:${goneInbox}`, `pick:${goneInbox}`, `tk:${goneInbox}`, `r:${goneInbox}`, `i:${goneInbox}`, `f:${goneInbox}:${project}`]) {
    const result = await tap(data);
    assert.match(result.answer.text, /Сообщение удалено/);
    assert.match(result.edit.text, /Входящие/);
  }
  const forward = await tap(`f:${inbox}:${goneProject}`);
  assert.match(forward.answer.text, /Сессия больше не существует/);
  assert.ok(buttons(forward.edit).includes(`pick:${inbox}`));
  for (const kind of ['t', 'tt']) {
    const result = await tap(`${kind}:${goneTask}:0`);
    assert.match(result.answer.text, /Задача больше не существует/);
    assert.match(result.edit.text, /Задачи по расписанию/);
  }
  assert.match((await tap('x:999999')).answer.text, /завершён или удалён/);
  assert.match((await tap(`ask:${answerToken}`)).answer.text, /Сессия больше не существует/);
  const first = calls.length;
  pending.push({ update_id: ++updateId, message: message('Текст', { reply_to_message: message('Карточка', { message_id: 987, from: me }) }) });
  const swipe = await until(() => calls.slice(first).find((x) => x.method === 'sendMessage'));
  assert.match(swipe.text, /Сообщение удалено/);
  assert.equal(db.get('SELECT COUNT(*) n FROM runs').n, before);
});

test('an owner message runs in the session and its answer comes back to the chat', async () => {
  const agent = await import('../src/agent.js');
  agent.setQueryForTests(() => {
    async function* gen() {
      yield { type: 'system', subtype: 'init', session_id: 'fixture-session', model: 'fake', tools: [], mcp_servers: [] };
      yield { type: 'result', subtype: 'success', is_error: false, result: 'Готово: проверил фикстуру', session_id: 'fixture-session',
        total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, num_turns: 1 };
    }
    const it = gen();
    it.interrupt = async () => { await it.return(); };
    return it;
  });
  try {
    // Earlier tests point the bot at a fixture project with a cwd that cannot be created: use the main one.
    db.kvSet('bot_project', db.defaultProject().id);
    const first = calls.length;
    pending.push({ update_id: ++updateId, message: message('проверь фикстуру') });
    const delivered = (x) => ['sendMessage', 'sendRichMessage', 'editMessageText'].includes(x.method)
      && /проверил фикстуру/.test(x.text || x.rich_message?.markdown || '');
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline && !calls.slice(first).some(delivered)) await delay(25);
    const why = () => JSON.stringify({
      runs: db.all('SELECT id, status, origin, substr(result, 1, 200) AS result FROM runs ORDER BY id DESC LIMIT 3'),
      log: db.all('SELECT kind, substr(message, 1, 200) AS message FROM log ORDER BY id DESC LIMIT 8'),
      calls: calls.slice(first).map((x) => `${x.method}: ${String(x.text || x.rich_message?.markdown || '').slice(0, 80)}`),
    });
    assert.ok(calls.slice(first).some(delivered), `ответ не дошёл до чата: ${why()}`);
  } finally {
    agent.setQueryForTests(null);
  }
});

test('«Что сейчас» and «Ждёт тебя»: commands, menu buttons and their taps', async () => {
  // The migrated table is the plain «Мои задачи» list; older installs (the server) also carry status, who and due.
  const have = new Set(db.all('PRAGMA table_info(todos)').map((c) => c.name));
  for (const [c, def] of [['notes', 'TEXT'], ['status', "TEXT NOT NULL DEFAULT 'inbox'"], ['who', "TEXT NOT NULL DEFAULT 'owner'"], ['due', 'TEXT'], ['source', 'TEXT']]) {
    if (!have.has(c)) db.db.exec(`ALTER TABLE todos ADD COLUMN ${c} ${def}`);
  }
  const a = Number(db.run("INSERT INTO todos (title, status, created_at) VALUES ('Написать Ивану', 'today', ?)", db.now()).lastInsertRowid);
  db.run("INSERT INTO todos (title, status, created_at) VALUES ('Позвонить в банк', 'week', ?)", db.now());
  const now = await command('/now');
  assert.match(now.text, /⚡ <b>Написать Ивану<\/b>[\s\S]*👉[\s\S]*⏱ ~\d+ мин/);
  assert.deepEqual(buttons(now), [`fn:d:t${a}`, `fn:o:t${a}`, `fn:l:t${a}`]);
  assert.match((await tap(`fn:o:t${a}`)).edit.text, /Позвонить в банк/);
  const done = await tap(`fn:d:t${a}`);
  assert.match(done.answer.text, /Написать Ивану/);
  assert.match(done.edit.text, /Позвонить в банк/);
  assert.equal(db.get('SELECT status FROM todos WHERE id = ?', a).status, 'done');
  const later = await tap(`fn:l:t${a + 1}`);
  assert.match(later.edit.text, /дел сейчас нет/);
  assert.match((await command('⚡ Что сейчас')).text, /дел сейчас нет/);
  const mkt = await import('../src/mkt.js');
  const post = mkt.addPost({ network: 'threads', text: 'Текст', topic: 'Тема <поста>' });
  mkt.updatePost(post.id, { status: 'ждёт Кая' });
  const wait = await command('/wait');
  assert.match(wait.text, /🟡 <b>Ждёт тебя: \d+<\/b>/);
  assert.match(wait.text, /Пост Threads: Тема &lt;поста&gt;/);
  assert.ok(buttons(wait).includes(`fw:y:p${post.id}`));
  assert.match((await command('🟡 Ждёт тебя')).text, /Ждёт тебя/);
  const yes = await tap(`fw:y:p${post.id}`);
  assert.equal(yes.answer.text, 'Пост одобрен');
  assert.equal(mkt.postById(post.id).status, 'одобрен');
  assert.doesNotMatch(yes.edit.text, /Тема &lt;поста&gt;/);
});
