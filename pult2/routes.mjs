// Playwright only sees local files and the in-process synthetic server.
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { seed } from '../demo/mock/seed.js';
const { webkit, chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = resolve(process.argv[2] || '/tmp/pult2-candidate');
const entry = 'https://preview.invalid/app';
const cases = [
  ['home', '.dashboard'],
  ['lookup', '[data-search="all"]'],
  ['home?notif=1', 'h1:text("Уведомления")'],
  ['bell', 'h1:text("Уведомления")'],
  ['chat', '.search'],
  ['inbox', 'select[aria-label="Канал"]'],
  ['crm', 'h2:text("Все сделки")'],
  ['crm?view=board', '.board'],
  ['crm?edit=new', '[name="contact"]'],
  ['marketing', 'h2:text("Задачи отдела")'],
  ['marketing/ideas', 'h2:text("Банк идей")'],
  ['marketing/rivals', 'h2:text("Конкуренты")'],
  ['marketing/content', '.content section'],
  ...['telegram', 'threads', 'instagram', 'linkedin'].map((net) => [
    'marketing/' + net,
    '.tabs .active:text("Контент")',
  ]),
  ['marketing/shorts', 'h2:text("Шортсы и рилсы")'],
  ['marketing/analytics', '[name="period"]'],
  ['marketing/threads?post=702', 'article b:text("telegram")'],
  ['marketing?task=3', '[name="status"]'],
  ['finance', 'h2:text("Операции")'],
  ['finance/trading', 'h2:text("Стратегии")'],
  ['team', '[data-search="member"]'],
  ['team/meet', 'h2:text("Повестка")'],
  ['team/schedule', 'h2:text("По расписанию")'],
  ['team?member=1', 'article button:text("Написать")'],
  ['memory', '[name="q"]'],
  ['memory?note=owner-profile', 'article h2'],
  ['system', 'h2:text("Нужна проверка")'],
  ['profile', 'h2:text("Входы")'],
  ['school', 'text=Этот раздел убран из Пульта. Данные сохранены.'],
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
      traffic = [],
      writes = [],
      missing = [];
    const p = await browser.newPage({
      ...(mobile ? devices['iPhone 13'] : {}),
      viewport: { width, height: mobile ? 844 : 980 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    });
    const db = seed();
    const data = {
      ...db,
      ...Object.fromEntries(
        ['telegram', 'instagram', 'threads', 'youtube', 'ads'].map((k) => ['social/' + k, db['sn_' + k]]),
      ),
      inbox: db.inboxAll,
      'crm/posts': db.crmPosts,
      'push/feed': db.notif,
      meetings: db.meet,
      'outbox/uncertain': [],
      birthdays: { exclude: [], upcoming: [] },
      'whatsapp/status': db.wa,
      'webchats/status': db.web,
      'zalo/status': db.zalo,
      'push/status': { list: [] },
    };
    db.home.asked.push({ id: 9901, project_id: 1, title: 'Проверка', choices: ['Вариант'] });
    db.timelines[1] = Array.from({ length: 66 }, (_, i) => ({
      id: 9901 + i,
      project_id: 1,
      result: 'Сообщение ' + i,
      status: 'done',
      started_at: Date.now() + i,
    }));
    db.crm.clients[0].contact = '@demo';
    db.inboxAll[0].username = 'demo';
    let logged = false,
      fail = true;
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    await p.route('**/*', async (route) => {
      const r = route.request(),
        url = new URL(r.url()),
        path = url.pathname;
      if (url.hostname === 'telegram.org' && path === '/js/telegram-web-app.js')
        return route.fulfill({ body: '', contentType: 'text/javascript' });
      if (url.hostname !== 'preview.invalid') {
        traffic.push(r.url());
        return route.abort();
      }
      if (path === '/app' || path === '/glass/app.js' || path === '/glass/app.css')
        return route.fulfill({ path: resolve(dir, path === '/app' ? 'index.html' : path.slice(7)) });
      if (!path.startsWith('/api/')) return route.fulfill({ body: '', status: 204 });
      const k = path.slice(5);
      const json = (o, status = 200) => route.fulfill({ json: o, status });
      if (k === 'events') return route.fulfill({ body: '', contentType: 'text/event-stream' });
      if (k === 'login-request') return json({ id: 'demo' });
      if (k === 'login-poll') {
        logged = true;
        return json({ ok: true });
      }
      if (!logged) return json({}, 401);
      if (r.method() !== 'GET') {
        writes.push([k, r.postDataJSON()]);
        if (k === 'upload') {
          await new Promise((ok) => setTimeout(ok, 500));
          return json({ path: '/demo/image.txt' });
        }
        if (k === 'projects/1/message') {
          await new Promise((ok) => setTimeout(ok, 400));
          if (fail) {
            fail = false;
            return json({ error: 'Ошибка теста' }, 503);
          }
          db.timelines[1].push({
            id: 20001,
            project_id: 1,
            prompt: r.postDataJSON().prompt,
            result: 'Принято',
            status: 'done',
          });
          return json({ runId: 20001 });
        }
        return json({ ok: true });
      }
      let m = k.match(/^projects\/(\d+)\/timeline$/);
      if (m) {
        const rows = db.timelines[m[1]],
          end = Number(url.searchParams.get('before') || rows.length);
        return json({
          items: rows.slice(Math.max(0, end - 15), end),
          nextCursor: end > 15 ? String(end - 15) : null,
        });
      }
      m = k.match(/^inbox\/(\d+)(\/history)?$/);
      if (m) return json(m[2] ? db.history[m[1]] : db.inboxAll.find((x) => x.id === Number(m[1])));
      if (!(k in data)) {
        missing.push(k);
        return json({}, 404);
      }
      return json(data[k]);
    });
    const click = async (sel) => {
      const el = p.locator(sel).first();
      await (mobile ? el.tap() : el.click());
    };
    const check = async (sel) => p.locator(sel).first().waitFor();
    const visit = async (hash, sel) => {
      await p.evaluate((h) => {
        location.hash = h;
      }, hash);
      await check(sel);
      assert(
        await p.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            !document.querySelector('.warn') &&
            ![...document.querySelectorAll('main,.body,article,.scroll')].some(
              (x) => x.clientWidth && x.scrollWidth > x.clientWidth + 2,
            ),
        ),
        hash + ' overflow or API failure',
      );
    };
    await p.goto(entry);
    await click('.login button');
    await check('.dashboard');
    for (const [hash, sel] of cases) {
      try {
        await visit(hash, sel);
      } catch (err) {
        console.log(
          hash,
          await p
            .locator('body')
            .innerText()
            .then((t) => t.slice(0, 360)),
          missing,
        );
        throw err;
      }
    }
    await visit('lookup', '[data-search="all"]');
    await p.fill('[data-search="all"]', 'Школа');
    assert.equal(await p.locator('[data-go*="school"]').count(), 0);
    await visit('home', '.dashboard');
    await click('[data-go^="chat?proj=1&run=9901"]');
    await check('[data-run="9901"].target');
    assert(
      await p.evaluate(
        () =>
          document.querySelector('.target').getBoundingClientRect().top >=
          document.querySelector('#feed').getBoundingClientRect().top - 2,
      ),
    );
    await click('.target [aria-label="Цитировать"]');
    await p.fill('#message', 'Сохранить текст');
    await p
      .locator('#upload')
      .setInputFiles({ name: 'image.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
    await click('.back');
    await check('.dashboard');
    await click('[data-go^="chat?proj=1&run=9901"]');
    await check('#send:not(:disabled)');
    assert.equal(await p.locator('#attachments button').count(), 2);
    assert.equal(await p.inputValue('#message'), 'Сохранить текст');
    const geometry = async () => {
      assert(
        await p.evaluate(() =>
          ['message', 'send'].every((id) => {
            const el = document.getElementById(id),
              r = el.getBoundingClientRect(),
              v = visualViewport,
              css = getComputedStyle(el);
            return (
              r.width >= 44 &&
              r.height >= 44 &&
              r.bottom <= v.height + v.offsetTop + 1 &&
              r.left >= 0 &&
              r.right <= innerWidth + 1 &&
              parseFloat(css.borderRadius) > 0 &&
              css.appearance === 'none' &&
              el.form === document.querySelector('#send').form &&
              [0.15, 0.5, 0.85].every(
                (x) => el === document.elementFromPoint(r.left + x * r.width, r.top + r.height * 0.5),
              )
            );
          }),
        ),
        width + ' hit testing',
      );
    };
    await geometry();
    await click('#message');
    assert(await p.evaluate(() => document.activeElement.id === 'message'));
    await p.evaluate(() => {
      document.documentElement.style.setProperty('--safe', '34px');
      document.querySelector('#feed').scrollTop = 520;
    });
    if (mobile)
      for (const [height, offset] of [
        [430, 0],
        [350, 52],
        [844, 0],
        [385, 20],
        [844, 0],
      ]) {
        await p.evaluate(
          ([height, offset]) => {
            for (const [key, value] of Object.entries({ height, offsetTop: offset }))
              Object.defineProperty(visualViewport, key, { get: () => value, configurable: true });
            visualViewport.dispatchEvent(new Event('resize'));
          },
          [height, offset],
        );
        await geometry();
        assert(
          await p.evaluate(
            () => document.activeElement.id === 'message' && document.querySelector('#feed').scrollTop === 520,
          ),
        );
      }
    await click('#send');
    const hit = await p.locator('#send').boundingBox();
    if (mobile) await p.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2);
    await p.evaluate(() => document.querySelector('#message').form.requestSubmit());
    await check('#notice:text("Отправка не подтверждена")');
    assert.equal(writes.length, 2);
    assert.equal(await p.inputValue('#message'), 'Сохранить текст');
    assert.equal(await p.locator('#attachments button').count(), 2);
    await click('#send');
    await p.fill('#message', 'Новая правка');
    await check('[data-run="20001"]');
    assert.equal(await p.inputValue('#message'), 'Новая правка');
    assert.equal(writes.length, 3);
    assert(writes[2][1].prompt.includes('/demo/image.txt') && writes[2][1].prompt.includes('> Сообщение 0'));
    await visit('team?proj=8', '#message');
    await check('[data-run="950"]');
    assert.equal(await p.inputValue('#message'), '');
    assert(await p.isDisabled('#send'));
    const emptyHit = await p.locator('#send').boundingBox();
    if (mobile) await p.touchscreen.tap(emptyHit.x + 20, emptyHit.y + 20);
    assert.equal(writes.length, 3);
    await visit('chat?ask=9901', '.target[data-run="9901"]');
    assert.equal(await p.inputValue('#message'), 'Новая правка');
    await visit('marketing/analytics', '[name="period"]');
    await click('[data-go^="crm?from="]');
    await check('[data-search="crm"]');
    const filtered = p.url();
    await click('.list [data-go^="crm?deal="]');
    await check('article [name="stage"]');
    await click('.back');
    await check('[data-search="crm"]');
    assert.equal(p.url(), filtered);
    assert.deepEqual(errors, []);
    assert.deepEqual(missing, []);
    assert.deepEqual(traffic, []);
    console.log(
      engine.name(),
      width,
      cases.length,
      'routes, auth, 5 history pages, send/503/retry, focus, CRM back OK',
    );
  } finally {
    await browser.close();
  }
}
