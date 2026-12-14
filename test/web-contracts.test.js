import './_env.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixedWindow} from '../src/web-rate-limit.js';
process.env.PORT = '0';
const {startWeb} = await import('../src/web.js');
test('a limiter isolates peers and forgets expired counters', () => {
  let now = 0;
  const attempt = fixedWindow({limit:2, interval:100, capacity:2, clock:()=>now});
  assert.deepEqual([attempt('a'),attempt('a'),attempt('a'),attempt('b'),attempt('c')], [true,true,false,true,false]);
  now = 100;
  assert.equal(attempt('c'),true);
});
test('project HTTP contracts validate IDs, working directory and trimmed name', async (t) => {
  const server = await startWeb();
  t.after(() => new Promise((done) => server.close(done)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (route, method, body) => fetch(base + route,{method,headers:{'x-mf-client':'1','content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await call('/api/projects/1','PATCH',{name:'   '})).status,400);
  assert.equal((await call('/api/projects/not-a-number','PATCH',{name:'Ready'})).status,400);
  assert.equal((await call('/api/claude-sessions/attach','POST',{sessionId:'mock-session',cwd:'relative/project'})).status,400);
  assert.equal((await call('/api/projects/1','PATCH',{name:' A valid name '})).status,200);
});
test('the pult approves or rejects a marketing post, nothing else', async (t) => {
  const mkt = await import('../src/mkt.js');
  const server = await startWeb();
  t.after(() => new Promise((done) => server.close(done)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (route, body) => fetch(base + route,{method:'PATCH',headers:{'x-mf-client':'1','content-type':'application/json'},body:JSON.stringify(body)});
  const p = mkt.addPost({ network:'threads', text:'На одобрение' });
  mkt.updatePost(p.id, { status:'ждёт Кая' });
  assert.equal((await call(`/api/mkt/posts/${p.id}`, { status:'вышел' })).status, 400);
  const ok = await call(`/api/mkt/posts/${p.id}`, { status:'одобрен' });
  assert.equal(ok.status, 200);
  const row = await ok.json();
  assert.equal(row.status, 'одобрен');
  assert.ok(row.approved_at);
});

test('project deletion preserves schedules until explicitly reassigned and removes only its chat data', async (t) => {
  const { get, run } = await import('../src/db.js');
  const server = await startWeb();
  t.after(() => new Promise((done) => server.close(done)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const project = (name) => Number(run('INSERT INTO projects (name, cwd, created_at) VALUES (?, ?, ?)', name, '/tmp', 1).lastInsertRowid);
  const id = project('Lifecycle delete'), other = project('Lifecycle keep');
  const ask = (pid) => run("INSERT INTO gpt_asks (project_id, prompt, at, status) VALUES (?, 'synthetic', 1, 'done')", pid);
  ask(id); ask(other);
  const rid = Number(run("INSERT INTO runs (project_id, prompt, status) VALUES (?, 'synthetic', 'done')", id).lastInsertRowid);
  run("INSERT INTO recall_docs (ref, kind, chat, at, title, body) VALUES (?, 'session', 'fake', 1, 'fake', 'fake')", `run:${rid}`);
  const tid = Number(run("INSERT INTO tasks (name, cron, prompt, project_id, enabled) VALUES ('synthetic', '0 8 * * *', 'test', ?, 0)", id).lastInsertRowid);
  const remove = () => fetch(`${base}/api/projects/${id}`, { method: 'DELETE', headers: { 'x-mf-client': '1' } });
  const blocked = await remove();
  assert.equal(blocked.status, 400);
  assert.match((await blocked.json()).error, /Переназначь|переназначь/u);
  assert.equal(get('SELECT project_id FROM tasks WHERE id = ?', tid).project_id, id);
  assert.ok(get('SELECT id FROM gpt_asks WHERE project_id = ?', id));
  run('UPDATE tasks SET project_id = ? WHERE id = ?', other, tid);
  assert.equal((await remove()).status, 200);
  assert.equal(get('SELECT project_id FROM tasks WHERE id = ?', tid).project_id, other);
  assert.equal(get('SELECT id FROM gpt_asks WHERE project_id = ?', id), undefined);
  assert.ok(get('SELECT id FROM gpt_asks WHERE project_id = ?', other));
  assert.equal(get('SELECT id FROM runs WHERE id = ?', rid), undefined);
  assert.equal(get('SELECT id FROM recall_docs WHERE ref = ?', `run:${rid}`), undefined);
});

test('timeline paginates complete run and GPT history without losses at identical times', async (t) => {
  const { run } = await import('../src/db.js');
  const server = await startWeb();
  t.after(() => new Promise((done) => server.close(done)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const project = (name) => Number(run('INSERT INTO projects (name, cwd, created_at) VALUES (?, ?, ?)', name, '/tmp', 1).lastInsertRowid);
  const id = project('History include'), other = project('History exclude');
  const expected = [];
  for (let i = 0; i < 38; i++) {
    if (i % 2 === 0) {
      const rid = Number(run("INSERT INTO runs (project_id, prompt, status, started_at) VALUES (?, 'synthetic', 'done', 42)", id).lastInsertRowid);
      run("INSERT INTO run_events (run_id, kind, content, created_at) VALUES (?, 'text', 'event', 42)", rid);
      expected.push(rid);
    } else {
      const gid = Number(run("INSERT INTO gpt_asks (project_id, prompt, at, status) VALUES (?, 'synthetic', 42, 'done')", id).lastInsertRowid);
      expected.push(`g${gid}`);
    }
  }
  run("INSERT INTO gpt_asks (project_id, prompt, at, status) VALUES (?, 'excluded', 100, 'done')", other);
  const root = `${base}/api/projects/${id}/timeline`;
  const fetchTimeline = (qs = '') => fetch(root + qs, { headers: { 'x-mf-client': '1' } });
  assert.ok(Array.isArray(await (await fetchTimeline()).json()));
  assert.equal((await fetchTimeline('?paged=1&before=invalid')).status, 400);
  let cursor;
  const seen = [];
  for (let i = 0; i < 3; i++) {
    const resp = await fetchTimeline('?paged=1' + (cursor ? '&before=' + encodeURIComponent(cursor) : ''));
    assert.equal(resp.status, 200, await resp.clone().text());
    const { items, nextCursor } = await resp.json();
    assert.equal(items.length, i < 2 ? 15 : 8);
    assert.ok(items.every((item) => item.prompt === 'synthetic'));
    assert.ok(items.filter((item) => typeof item.id === 'number').every((item) => item.events[0].content === 'event'));
    cursor = nextCursor;
    seen.push(...items.map((r) => r.id));
  }
  assert.equal(cursor, null);
  assert.equal(seen.length, new Set(seen).size);
  assert.deepEqual(new Set(seen), new Set(expected));
});

test('web inbox sends can be cancelled until delivery and sent immediately with undo off', async (t) => {
  const { run, now } = await import('../src/db.js');
  const { config } = await import('../src/config.js');
  const { registerChatSender } = await import('../src/dispatcher.js');
  const id = Number(run("INSERT INTO inbox (source,chat_id,status,created_at,updated_at) VALUES ('fixture','42','routed',?,?)", now(), now()).lastInsertRowid);
  let sends = 0;
  registerChatSender('fixture', async () => { sends++; });
  const server = await startWeb();
  const delay = config.sendUndoSec;
  t.after(() => { config.sendUndoSec = delay; return new Promise((done) => server.close(done)); });
  config.sendUndoSec = 15;
  const call = (path, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
    method:body ? 'POST':'GET', headers:{'x-mf-client':'1','content-type':'application/json'},body:JSON.stringify(body)
  });
  const reply = () => call('inbox/' + id + '/reply', {text:'ok'});
  const { queued } = await (await reply()).json();
  assert.equal((await (await call('outbox/replies')).json())[0].item_id, id);
  const cancel = () => call('outbox/replies/' + queued.id + '/cancel', {});
  assert.equal((await cancel()).status, 200);
  assert.equal((await cancel()).ok, false);
  assert.equal(sends, 0);
  config.sendUndoSec = 0;
  assert.equal((await reply()).status, 200);
  assert.equal(sends, 1);
});
