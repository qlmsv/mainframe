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
