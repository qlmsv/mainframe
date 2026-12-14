/* global window, document, location */
// Builds first: node scripts/build-demo.mjs. Uses only the synthetic demo, never the live API.
// PLAYWRIGHT_MODULE may point to an already installed Playwright entry point.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const root = path.resolve('demo/dist');
const shots = process.env.AUDIT_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'mainframe-audit-shots-'));
fs.mkdirSync(shots, { recursive:true });
const types = { '.js':'text/javascript', '.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png' };
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, pathname === '/' || pathname === '/app' ? 'index.html' : `.${pathname}`);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream'); res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless:true, channel:'chrome' });
let checks = 0, activePage;
try {
  for (const [mode, viewport] of [['desktop',{ width:1440, height:1000 }], ['mobile',{ width:390, height:844 }]]) {
    const context = await browser.newContext({ viewport, isMobile:mode === 'mobile', hasTouch:mode === 'mobile' });
    const page = await context.newPage(), errors = []; activePage = page; page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.goto(`${base}/app#home`);
    await page.waitForFunction(async () => { const { S } = await import('/glass/state.js'); return S.data.mkt && S.data.home && S.data.projects && !S.busy.mkt; });
    await page.waitForSelector('#page [data-nav="marketing/telegram?post=702"]', {state:'attached'});
    await page.waitForFunction(() => !document.querySelector('#page .sk'));
    const navigate = async (route) => { await page.evaluate(async (r) => { const { go } = await import('/glass/notify.js'); go(r); }, route); await page.waitForFunction(async (r) => { const { S } = await import('/glass/state.js'); return S.address === r && !Object.values(S.busy).some(Boolean); }, route); };
    assert.equal(await page.locator('#tabbar [data-nav="chat"]').count(), 1); checks++;
    assert.equal(await page.locator('#tabbar [data-nav="team"]').count(), 0); checks++;
    const homeFirst = await page.locator('#page').innerText();
    assert(homeFirst.indexOf('Ждут твоего решения') < homeFirst.indexOf('Заявки с рекламы')); checks++;
    await page.screenshot({ path:path.join(shots, `${mode}-home.png`), animations:'disabled' });
    const toggle = page.locator('[data-decisions]');
    const count = () => page.locator('#decision-list > li:visible').count();
    assert.equal(await count(), mode === 'mobile' ? 3 : 6); checks++;
    assert.equal(await page.locator('#top .demo-badge').count(), 1); checks++;
    assert.deepEqual(await page.locator('.dw-go').allTextContents(), ['К вопросу','К счёту','К задаче','К посту','К посту','К посту']); checks++;
    if (mode === 'mobile') {
      const first = await page.locator('.td-l .td').first().boundingBox();
      const bar = await page.locator('#tabbar').boundingBox();
      assert(first.y + first.height <= bar.y, 'first task visible above tabbar'); checks++;
      await toggle.click();
      assert.equal(await count(), 6); checks++;
      await toggle.click();
      assert.equal(await count(), 3); checks++;
      await toggle.click();
    }
    await page.locator(mode === 'mobile' ? '[data-menu="bar"]' : '#user').click();
    const reset = page.locator('[data-demo-reset]');
    await reset.waitFor();
    page.once('dialog', (dialog) => dialog.dismiss());
    await reset.click();
    await page.keyboard.press('Escape');
    assert.equal(await count(), 6); checks++;
    // Click the real decision entry: Telegram post must not open Threads.
    await page.locator('#page [data-nav="marketing/telegram?post=702"]').first().click();
    await page.waitForSelector('.object-focus');
    assert.equal(await page.evaluate(() => location.hash), '#marketing/telegram?post=702');
    assert.match(await page.locator('.object-focus').innerText(), /Эфиопия/); checks++;
    await page.screenshot({ path:path.join(shots, `${mode}-post.png`), animations:'disabled' });
    await page.locator('[data-route-back]').click();
    await page.waitForFunction(() => location.hash === '#home'); checks++;
    // Old ambiguous network link from a notification resolves by the stored object.
    await navigate('home');
    await page.locator('#bell').click();
    await page.waitForFunction(async () => { const { S } = await import('/glass/state.js'); return S.drawer?.type === 'notif' && !S.busy.notif && !S.busy.home; });
    await page.evaluate(async () => { const { S } = await import('/glass/state.js'); S.data.notif.items.unshift({ id:99000, at:Date.now(), kind:'post', title:'Synthetic Telegram post', url:'/app#marketing/threads?post=702' }); const { renderDrawer } = await import('/glass/drawers/drawers.js'); renderDrawer(); });
    await page.locator('[data-nfgo="marketing/threads?post=702"]').click();
    await page.waitForSelector('.object-focus');
    assert.equal(await page.evaluate(() => location.hash), '#marketing/telegram?post=702'); checks++;
    // Inbox filters and scroll survive a route round trip.
    console.log(`${mode}: post and bell links passed`);
    await navigate('inbox');
    await page.locator('[data-inbch="telegram"]').click();
    await page.locator('[data-inbst="needs"]').click();
    const firstInboxId = await page.locator('[data-inb]').first().getAttribute('data-inb');
    await page.evaluate(async (id) => { const { handle } = await import('/demo/server.js'); handle('GET', '/api/crm').json.clients[0].contact = '@synthetic_contact'; handle('GET', `/api/inbox/${id}`).json.username = 'synthetic_contact'; const { load } = await import('/glass/api.js'); await load(['inboxAll', 'crm']); const { render } = await import('/glass/render.js'); render({ calm:true }); }, firstInboxId);
    await page.locator('[data-inb]').first().click();
    await page.waitForSelector('[data-inb-deal]');
    const dealCount = await page.evaluate(async () => (await import('/glass/state.js')).S.data.crm.clients.length);
    await page.locator('[data-inb-deal]').first().click();
    await page.waitForSelector('[data-nav^="inbox?msg="]');
    assert.equal(await page.evaluate(async () => (await import('/glass/state.js')).S.data.crm.clients.length), dealCount); checks++;
    await page.locator('[data-nav^="inbox?msg="]').click();
    await page.waitForSelector('[data-inb-deal]'); checks++;
    await page.locator('[aria-label="К списку входящих"]').click();
    // An older message must remain the return target even when the contact has newer messages.
    const olderMessage = await page.evaluate(async () => { const { handle } = await import('/demo/server.js'); const rows = handle('GET','/api/inbox?filter=all').json.filter((x) => x.source === 'telegram'); const older = rows[rows.length - 1]; older.username = 'synthetic_contact'; return older.id; });
    await navigate(`inbox?msg=${olderMessage}`);
    await page.waitForSelector(`[data-inb-deal][data-msg="${olderMessage}"]`);
    await page.locator(`[data-inb-deal][data-msg="${olderMessage}"]`).click();
    await page.waitForSelector(`[data-nav="inbox?msg=${olderMessage}"]`); checks++;
    await navigate('marketing/analytics');
    await page.locator('[data-nav^="crm?from="]').first().click();
    await page.waitForSelector('[data-crm-clear]');
    assert.match(await page.locator('#page').innerText(), /Выборка из аналитики/); checks++;
    assert(await page.locator('#tw-h').evaluate((el) => el.getBoundingClientRect().top) < await page.locator('.board').evaluate((el) => el.getBoundingClientRect().top)); checks++;
    await page.screenshot({ path:path.join(shots, `${mode}-crm.png`), animations:'disabled' });
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#marketing/analytics');
    await navigate('inbox');
    assert.equal(await page.locator('[data-inbch="telegram"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-inbst="needs"]').getAttribute('aria-pressed'), 'true'); checks++;
    await navigate('memory'); await page.locator('#recallQ').fill('Synthetic list context');
    const rememberedTop = await page.evaluate(() => { const sc = document.querySelector('#scroll'); sc.scrollTop = 180; return sc.scrollTop; });
    await navigate('finance'); await page.goBack(); await page.waitForFunction(() => location.hash === '#memory');
    assert.equal(await page.locator('#recallQ').inputValue(), 'Synthetic list context');
    assert.equal(await page.locator('#scroll').evaluate((el) => el.scrollTop), rememberedTop); checks++;
    // Every registered route must render through /app, including old aliases.
    const routes = await page.evaluate(async () => Object.keys((await import('/glass/render.js')).ROUTES));
    for (const route of routes) { await navigate(route); assert.equal(await page.locator('#page .err').count(), 0, `${mode}: ${route}`); assert((await page.locator('#page').innerText()).trim(), route); }
    checks += routes.length;
    const aliases = await page.evaluate(async () => { const { REDIRECT, ROUTES, routeOf } = await import('/glass/render.js'); return Object.keys(REDIRECT).every((r) => Boolean(ROUTES[routeOf(r)])); });
    assert(aliases); checks++;
    console.log(`${mode}: section routes passed`);
    await navigate('chat');
    await page.locator('[data-c2t]').first().click();
    await page.waitForSelector('#c2msg');
    await page.waitForFunction(() => document.querySelectorAll('[data-c2-quote]').length > 0);
    await page.locator('[data-c2-quote]').last().click({ force:true });
    // Intercept uploads and message requests entirely inside the synthetic page.
    await page.evaluate(() => { const previous = window.fetch; window.auditRequests = []; window.fetch = (url, init) => { if (String(url) === '/api/upload') return Promise.resolve(new Response(JSON.stringify({ path:'/synthetic/attachment.txt' }), { status:200 })); if (/\/api\/projects\/\d+\/message$/.test(String(url))) { window.auditRequests.push(JSON.parse(init.body)); return new Promise((r) => { window.auditResolve = (status) => r(new Response(JSON.stringify(status === 200 ? { ok:true } : { error:'Синтетическая ошибка отправки' }), { status })); }); } return previous(url,init); }; });
    await page.locator('[data-c2-file]').setInputFiles({ name:'attachment.txt', mimeType:'text/plain', buffer:Buffer.from('Synthetic file only') });
    await page.waitForFunction(() => !document.querySelector('#c2Pre').textContent.includes('загружаю'));
    await page.locator('#c2msg').fill('Synthetic complete draft');
    await page.locator('[data-c2form]').evaluate((f) => f.requestSubmit());
    await page.waitForFunction(() => window.auditRequests.length === 1);
    await page.evaluate(async () => { const { render } = await import('/glass/render.js'); render(); document.querySelector('[data-c2form]').requestSubmit(); });
    assert.equal(await page.locator('.c2-go').isDisabled(), true); checks++;
    await page.evaluate(() => window.auditResolve(500));
    await page.waitForFunction(() => !document.querySelector('.c2-go').disabled);
    assert.equal(await page.locator('#c2msg').inputValue(), 'Synthetic complete draft');
    assert.equal(await page.locator('[data-c2-unquote]').count(), 1);
    assert.equal(await page.locator('[data-c2-unfile]').count(), 1);
    assert.equal(await page.evaluate(() => window.auditRequests.length), 1); checks++;
    // A successful response must not erase edits made during the request.
    await page.locator('[data-c2form]').evaluate((f) => f.requestSubmit());
    await page.waitForFunction(() => window.auditRequests.length === 2);
    await page.locator('#c2msg').fill('New edits while pending');
    await page.evaluate(async () => { const { render } = await import('/glass/render.js'); render({ calm:true }); window.auditResolve(200); });
    await page.waitForFunction(() => !document.querySelector('.c2-go').disabled);
    assert.equal(await page.locator('#c2msg').inputValue(), 'New edits while pending');
    assert.equal(await page.locator('[data-c2-unquote]').count(), 1);
    assert.equal(await page.locator('[data-c2-unfile]').count(), 1); checks++;
    await page.evaluate(async () => { const { S } = await import('/glass/state.js'); S.data.state.gpt = { ...S.data.state.gpt, webChat:true, connected:true }; const { render } = await import('/glass/render.js'); render({ calm:true }); });
    assert.match(await page.locator('#c2Bar').innerText(), /GPT/); checks++;
    await page.locator('#toast').evaluate((el) => el.classList.remove('on'));
    await page.screenshot({ path:path.join(shots, `${mode}-chat.png`), animations:'disabled' });
    await navigate('home'); await navigate('chat');
    assert.equal(await page.locator('#c2msg').inputValue(), 'New edits while pending'); checks++;
    await page.locator('[data-c2form]').evaluate((f) => f.requestSubmit());
    await page.waitForFunction(() => window.auditRequests.length === 3);
    await page.evaluate(() => window.auditResolve(200));
    await page.waitForFunction(() => !document.querySelector('.c2-go').disabled);
    assert.equal(await page.locator('#c2msg').inputValue(), '');
    assert.equal(await page.locator('[data-c2-unquote]').count(), 0);
    assert.equal(await page.locator('[data-c2-unfile]').count(), 0); checks++;
    if (mode === 'mobile') {
      for (const route of ['marketing/rivals', 'marketing/ideas']) {
        await navigate(route);
        await page.waitForSelector('.mk-material');
        assert(await page.locator('.mk-material:visible').evaluateAll((links) => links.length && links.every((el) => el.offsetHeight >= 44 && el.offsetWidth >= 44))); checks++;
      }
    }
    // Check that the server-side undo window remains available after a refreshed list.
    await navigate('inbox');
    await page.evaluate(() => {
      const original = window.fetch;
      let pending = [];
      window.fetch = async (path, init) => {
        const match = String(path).match(/^\/api\/inbox\/(\d+)\/reply$/);
        if (match) {
          const dueAt = Date.now() + 15000;
          pending = [{ id:991, item_id:Number(match[1]), name:'Тест', due_at:dueAt }];
          return Response.json({queued:{id:991,dueAt}});
        }
        if (path === '/api/outbox/replies') return Response.json(pending);
        if (path === '/api/outbox/replies/991/cancel') { pending = []; return Response.json({ok:true}); }
        return original(path, init);
      };
    });
    if (await page.locator(".drawer [data-close]").count()) await page.locator(".drawer [data-close]").first().click();
    await page.locator('[data-inbsend]').first().click();
    await page.locator('[data-cfm="1"]').click();
    const undo = page.locator('#pendingReplies [data-cancel-reply="991"]');
    await undo.waitFor();
    await navigate('home');
    await undo.click();
    await undo.waitFor({state:'detached'});
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('отменена'));
    checks += 2;
    await navigate('finance');
    await page.waitForSelector('.tile .t-c');
    assert(await page.locator('.tile .t-c').evaluateAll((items) => items.every((el) => el.scrollHeight <= el.clientHeight + 1))); checks++;
    await page.screenshot({ path:path.join(shots, mode + '-money-final.png'), animations:'disabled' });
    for (const width of mode === 'mobile' ? [390,320] : [1440]) {
      await page.setViewportSize({width, height:viewport.height});
      await page.waitForSelector('.finance-totals .t-v .money');
      assert(await page.locator('.finance-totals .t-v').evaluateAll((items) => items.length === 4 && items.every((el) => el.scrollWidth <= el.clientWidth + 1)), 'finance values fit at ' + width);
      checks++;
      if (width === 320) await page.screenshot({path:path.join(shots,'small-money-final.png'), animations:'disabled'});
    }
    await page.setViewportSize(viewport);
    assert.deepEqual(errors, [], `${mode} browser errors`);
    console.log(`${mode}: routes, home, bell, CRM, inbox and draft failure/concurrency checks passed`);
    const direct = await context.newPage(); await direct.goto(`${base}/app#marketing/threads?post=702`); await direct.waitForSelector('.object-focus'); assert.equal(await direct.evaluate(() => location.hash), '#marketing/telegram?post=702'); checks++; await direct.close();
    await context.close();
  }
  console.log(`${checks} checks passed. Synthetic screenshots: ${shots}`);
} catch (e) { if (activePage && !activePage.isClosed()) { await activePage.screenshot({ path:path.join(shots, 'failure.png') }); console.error(await activePage.evaluate(async () => { const { S } = await import('/glass/state.js'); return { route:S.route, selected:S.ui.inb, drawer:S.drawer, text:document.querySelector('#page').innerText.slice(-1500), crm:S.data.crm?.clients[0]?.contact, inbox:S.data.inboxAll?.slice(0,3).map((x) => ({ id:x.id, username:x.username, source:x.source })) }; })); } throw e; } finally { await browser.close(); await new Promise((r) => server.close(r)); }
