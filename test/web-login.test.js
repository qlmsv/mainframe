import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.PORT = '0';
process.env.DASHBOARD_TOKEN = 'test-only-install-token';
const { startWeb } = await import('../src/web.js');

test('web login sets separate browser credentials and revocation blocks that browser', async (t) => {
  const server = await startWeb();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const host = { 'x-forwarded-for':'192.0.2.15', 'x-mf-client':'1' };
  const get = (route, init = {}) => fetch(base + route, { ...init, headers:{ ...host, ...init.headers } });
  const login = async (agent) => {
    const res = await get('/?token=' + encodeURIComponent(process.env.DASHBOARD_TOKEN), { redirect:'manual', headers:{ 'user-agent':agent } });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    const value = res.headers.get('set-cookie');
    assert.match(value, /HttpOnly/);
    assert.ok(!value.includes(process.env.DASHBOARD_TOKEN));
    return value.split(';', 1)[0];
  };
  const a = await login('iPhone Safari'), b = await login('Linux Chrome');
  assert.notEqual(a, b);
  const res = await get('/api/sessions', {headers:{cookie:a}});
  assert.equal(res.status, 200);
  const { sessions } = await res.json();
  const bid = sessions.find((s) => !s.current).id;
  assert.equal((await get('/api/sessions/' + bid, {method:'DELETE',headers:{cookie:a}})).status, 200);
  assert.equal((await get('/api/state', {headers:{cookie:b}})).status, 401);
  assert.equal((await get('/api/state', {headers:{cookie:a}})).status, 200);
});
