/* global getComputedStyle, location,document,innerWidth,visualViewport */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { seed } from '../demo/mock/seed.js';
const { chromium, webkit, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = 'https://preview.invalid',
  entry = origin + '/glass/preview/index.html';
const cases = [
  ['home', '.pv-day'],
  ['notifications', 'h2:text("Недавние события")'],
  ['chat', '.pv-list'],
  ['inbox', '.pv-list'],
  ['crm', 'h2:text("Все сделки")'],
  ['crm?view=board', '.pv-board'],
  ['crm?edit=new', '[name="contact"]'],
  ['marketing', 'h2:text("Задачи отдела")'],
  ['marketing/ideas', 'h2:text("Банк идей")'],
  ['marketing/rivals', 'h2:text("Конкуренты")'],
  ['marketing/content', '.pv-tabs'],
  ['marketing/telegram', '.pv-tabs'],
  ['marketing/threads', '.pv-tabs'],
  ['marketing/instagram', '.pv-tabs'],
  ['marketing/linkedin', '.pv-tabs'],
  ['marketing/analytics', '[name="period"]'],
  ['marketing/shorts', 'h2:text("Шортсы и рилсы")'],
  ['marketing/threads?post=702', '.pv-object b:text("telegram")'],
  ['marketing?task=3', '[name="status"]'],
  ['finance', 'h2:text("Операции")'],
  ['finance/trading', 'h2:text("Стратегии")'],
  ['team', '.pv-list'],
  ['team?member=1', '.pv-object button:text("Написать")'],
  ['team?edit=new', '[name="nick"]'],
  ['team/meet', 'h2:text("Повестка")'],
  ['team/schedule', 'h2:text("Расписание")'],
  ['memory', '[name="q"]'],
  ['memory?note=owner-profile', '.pv-object h2'],
  ['system', 'h2:text("Нужна проверка")'],
  ['profile', 'h2:text("Входы в Пульт")'],
  ['school', 'text=Школа убрана из нового варианта. Данные сохранены.'],
  ['home?notif=1', 'h2:text("Недавние события")'],
  ['search', '[data-filter="global"]'],
];
for (const [engine, width] of [
  [chromium, 1440],
  [webkit, 390],
  [webkit, 320],
  [webkit, 375],
  [webkit, 430],
  [chromium, 390],
]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
  try {
    const mobile = width < 800,
      errors = [],
      external = [],
      unknown = [],
      writes = [];
    const p = await browser.newPage({
      ...(mobile ? devices['iPhone 13'] : {}),
      viewport: { width, height: mobile ? 844 : 1000 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    });
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    p.setDefaultTimeout(5000);
    p.on('dialog', (d) => d.accept());
    const db = seed();
    db.home.asked.unshift({ id: 9901, project_id: 1, title: 'Тестовый вопрос', choices: ['Подтвердить'] });
    db.timelines[1] = Array.from({ length: 66 }, (_, i) => ({
      id: 9901 + i,
      project_id: 1,
      result: 'Тестовый ответ ' + i,
      status: 'done',
      started_at: Date.now() + i,
    }));
    db.inboxAll[0].username = 'preview_user';
    db.crm.clients[0].contact = '@preview_user';
    db.projects.push({ ...db.projects[0], id: 87, is_default: 0, name: 'Другой проект', last: null });
    db.team[87] = { nick: 'Мила' };
    db.timelines[87] = [{ id: 87, result: 'Другая история', status: 'done' }];
    const data = {
      ...db,
      inbox: db.inboxAll,
      meetings: db.meet,
      'crm/posts': db.crmPosts,
      'push/feed': db.notif,
      'outbox/uncertain': [],
      'whatsapp/status': db.wa,
      'zalo/status': db.zalo,
      'webchats/status': db.web,
      chats: db.chats,
      birthdays: { exclude: [], upcoming: [] },
      'push/status': { list: [] },
    };
    for (const k of ['instagram', 'threads', 'telegram', 'youtube', 'ads']) data['social/' + k] = db['sn_' + k];
    db.timelines[1][0].result += '\n[[фото: тестовое изображение]]';
    let authenticated = false,
      fail = true;
    await p.route('**/*', async (route) => {
      if (
        route
          .request()
          .url()
          .startsWith('blob:' + origin + '/')
      )
        return route.continue();
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (url.hostname === 'telegram.org' && path === '/js/telegram-web-app.js')
        return route.fulfill({ body: '', contentType: 'text/javascript' });
      if (url.origin !== origin) {
        external.push(req.url());
        return route.abort();
      }
      const json = (body, status = 200) => route.fulfill({ json: body, status });
      if (path === '/app') return route.fulfill({ body: '<h1>Текущий Пульт</h1>', contentType: 'text/html' });
      if (path.startsWith('/glass/')) {
        const f = resolve('public', '.' + path);
        if (!f.startsWith(resolve('public') + '/')) return json({}, 403);
        return route.fulfill({
          body: await readFile(f),
          contentType:
            { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[extname(f)] || 'text/plain',
        });
      }
      if (!path.startsWith('/api/')) {
        unknown.push(path);
        return json({}, 404);
      }
      const key = path.slice(5);
      if (key === 'login-request') return json({ id: 'test' });
      if (key === 'login-poll') {
        authenticated = true;
        return json({ ok: true });
      }
      if (!authenticated) return json({}, 401);
      if (req.method() !== 'GET') {
        writes.push([key, req.postDataJSON()]);
        if (key === 'upload') {
          await new Promise((ok) => setTimeout(ok, 500));
          return json({ path: '/uploads/test.txt' });
        }
        if (key === 'projects/1/message') {
          await new Promise((ok) => setTimeout(ok, 450));
          if (fail) {
            fail = false;
            return json({ error: 'Synthetic failure' }, 503);
          }
          db.timelines[1].push({
            id: 20001,
            project_id: 1,
            prompt: req.postDataJSON().prompt,
            result: 'Принято',
            status: 'done',
          });
          return json({ runId: 20001 });
        }
        return json({ ok: true });
      }
      if (/^runs\/\d+\/photo\/\d+$/.test(key))
        return route.fulfill({
          body: Buffer.from('R0lGODlhAQABAAAAACwAAAAAAQABAAA=', 'base64'),
          contentType: 'image/gif',
        });
      const timeline = key.match(/^projects\/(\d+)\/timeline$/),
        msg = key.match(/^inbox\/(\d+)(\/history)?$/);
      if (timeline) {
        const rows = db.timelines[timeline[1]],
          end = Number(url.searchParams.get('before') || rows.length);
        return json({
          items: rows.slice(Math.max(0, end - 15), end),
          nextCursor: end > 15 ? String(end - 15) : null,
        });
      }
      if (msg) return json(msg[2] ? db.history[msg[1]] : db.inboxAll.find((x) => String(x.id) === msg[1]));
      if (!(key in data)) {
        unknown.push(key);
        return json({}, 404);
      }
      return json(data[key]);
    });
    const click = async (sel) => {
      const locator = p.locator(sel).first();
      await (mobile ? locator.tap() : locator.click());
    };
    const ready = async (sel) => p.locator(sel).first().waitFor();
    const visit = async (hash, sel) => {
      await p.evaluate((h) => (location.hash = h), hash);
      await p.waitForFunction((h) => document.querySelector('.pv-shell')?.dataset.address === h, hash==='marketing/threads?post=702'?'marketing/telegram?post=702':hash);
      await ready(sel);
      assert.equal(await p.locator('.pv-warning').count(), 0, hash + ' API error');
      assert(
        await p.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            ![...document.querySelectorAll('.pv-main,.pv-page,.pv-scroll,.pv-thread')].some(
              (e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2,
            ),
        ),
        hash + ' overflow',
      );
    };
    await p.goto(entry);
    await click('.pv-login button');
    await ready('.pv-day');
    assert.equal(await p.locator('.pv-old[href="/app"]').first().getAttribute('href'), '/app');
    for (const [hash, sel] of cases) {
      try {
        await visit(hash, sel);
      } catch (error) {
        console.log(hash, (await p.locator('body').innerText()).slice(0, 180), unknown);
        throw error;
      }
    }
    await p.fill('[data-filter="global"]', 'Школа');
    assert.equal(await p.locator('[data-route*="school"]').count(), 0);
    await visit('home', '.pv-day');
    await click('[data-route="chat?proj=1&run=9901&from=home"]');
    await ready('.pv-target[data-run="9901"]');
    await click('.pv-target [aria-label="Цитировать"]');
    await p.fill('#pv-message', 'Сохранить полностью');
    await p
      .locator('#pv-upload')
      .setInputFiles({ name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('fake file') });
    await click('.pv-back');
    await ready('.pv-day');
    await click('[data-route="chat?proj=1&run=9901&from=home"]');
    await ready('#pv-send:not(:disabled)');
    assert.equal(await p.inputValue('#pv-message'), 'Сохранить полностью');
    assert.equal(await p.locator('#pv-files button').count(), 2);
    const hit = async () => {
      assert(
        await p.evaluate(() =>
          ['pv-message', 'pv-send'].every((id) => {
            const el = document.getElementById(id),
              r = el.getBoundingClientRect(),
              css = getComputedStyle(el);
            return (
              r.width >= 44 &&
              r.height >= 44 &&
              r.left >= 0 &&
              r.right <= innerWidth + 1 &&
              r.bottom <= visualViewport.height + visualViewport.offsetTop + 1 &&
              parseFloat(css.borderRadius) > 0 &&
              css.appearance === 'none' &&
              el.form === document.getElementById('pv-send').form &&
              [0.15, 0.5, 0.85].every(
                (x) => el === document.elementFromPoint(r.left + r.width * x, r.top + r.height * 0.5),
              )
            );
          }),
        ),
        width + ' hit geometry',
      );
    };
    await hit();
    await click('#pv-message');
    assert(await p.evaluate(() => document.activeElement.id === 'pv-message'));
    await p.evaluate(() => {
      document.querySelector('#pv-feed').scrollTop = 450;
      document.documentElement.style.setProperty('--preview-safe', '34px');
    });
    if (mobile)
      for (const [height, offset] of [
        [430, 0],
        [350, 52],
        [844, 0],
        [395, 20],
        [844, 0],
      ]) {
        await p.evaluate(
          ([height, offset]) => {
            for (const [k, v] of Object.entries({ height, offsetTop: offset }))
              Object.defineProperty(visualViewport, k, { get: () => v, configurable: true });
            visualViewport.dispatchEvent(new Event('resize'));
          },
          [height, offset],
        );
        await hit();
        assert(
          await p.evaluate(
            () =>
              document.activeElement.id === 'pv-message' && document.querySelector('#pv-feed').scrollTop === 450,
          ),
        );
      }
    await click('#pv-send');
    const send = await p.locator('#pv-send').boundingBox();
    if (mobile) await p.touchscreen.tap(send.x + 22, send.y + 22);
    await p.evaluate(() => document.getElementById('pv-message').form.requestSubmit());
    await ready('#pv-notice:text("Отправка не подтверждена")');
    assert.equal(writes.length, 2);
    assert.equal(await p.inputValue('#pv-message'), 'Сохранить полностью');
    assert.equal(await p.locator('#pv-files button').count(), 2);
    await click('#pv-send');
    await p.fill('#pv-message', 'Новая правка');
    assert(
      await p.evaluate(async () => {
        const el = document.getElementById('pv-message');
        const { state } = await import('/glass/preview/core.js');
        await state.refresh();
        return (
          el === document.getElementById('pv-message') &&
          document.activeElement === el &&
          el.value === 'Новая правка'
        );
      }),
    );
    await ready('[data-run="20001"]');
    assert.equal(await p.inputValue('#pv-message'), 'Новая правка');
    assert(
      writes[2][1].prompt.includes('> Тестовый ответ 0') && writes[2][1].prompt.includes('/uploads/test.txt'),
    );
    assert.equal(writes.length, 3);
    await p.evaluate(() => (location.hash = 'team?proj=87'));
    await ready('[data-key="ai:87"] #pv-message');
    assert.equal(await p.inputValue('#pv-message'), '');
    assert(await p.isDisabled('#pv-send'));
    assert.equal(await p.locator('[data-run="9901"]').count(), 0);
    await p.evaluate(() => (location.hash = 'chat?ask=9901'));
    await ready('.pv-target[data-run="9901"]');
    assert.equal(await p.inputValue('#pv-message'), 'Новая правка');
    await visit('inbox?status=needs&channel=telegram&msg=1201', '#pv-message');
    await click('[data-route^="crm?deal=101&originMsg="]');
    await ready('.pv-object [data-route="inbox?msg=1201"]');
    await click('[data-route="inbox?msg=1201"]');
    await ready('#pv-message');
    assert.equal(await p.inputValue('#pv-message'), 'Конечно, ждём вас в 17:00!');
    await visit('marketing/analytics', '[name="period"]');
    await click('[data-route^="crm?from="]');
    await ready('[data-filter="crm"]');
    const cohortURL = p.url();
    await click('.pv-list [data-route^="crm?deal="]');
    await ready('.pv-object [name="stage"]');
    await click('.pv-back');
    await ready('[data-filter="crm"]');
    assert.equal(p.url(), cohortURL);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    assert.deepEqual(unknown, []);
    console.log(
      engine.name(),
      width,
      cases.length,
      'routes + login + exact IDs + draft/upload + 503/double tap + viewport + CRM return OK',
    );
  } finally {
    await browser.close();
  }
}
