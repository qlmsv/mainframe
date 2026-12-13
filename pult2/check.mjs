import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { webkit, chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = resolve(process.argv[2] || '/tmp/pult2-final');
const entry = pathToFileURL(resolve(dir, 'Pult-2-Safari.html')).href;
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
      traffic = [];
    const p = await browser.newPage({
      ...(mobile ? devices['iPhone 13'] : {}),
      viewport: { width, height: mobile ? 844 : 980 },
      deviceScaleFactor: 1,
    });
    p.on('pageerror', (e) => {
      console.error(e);
      errors.push(e.message);
    });
    p.on('request', (r) => {
      if (!r.url().startsWith('file:')) traffic.push(r.url());
    });
    p.setDefaultTimeout(4000);
    const click = async (sel) => {
      const el = p.locator(sel).first();
      await (mobile ? el.tap() : el.click());
    };
    const to = (addr) => click('[data-go="' + addr + '"]:visible');
    const shot = async (name) => {
      if (width === 1440 || (width === 390 && engine === webkit))
        await p.screenshot({ path: resolve(dir, 'Pult-2-' + name + '-' + width + '.png') });
    };
    const check = async (sel) => p.locator(sel).first().waitFor();
    const hash = async (addr) => {
      await p.goto(entry + '#' + addr);
      await p.waitForFunction((addr) => location.hash === '#' + addr, addr);
    };
    await p.goto(entry);
    await check('.dashboard');
    await shot('today');
    if (mobile) assert.equal(await p.locator('nav button:visible').count(), 5);
    await to('bell');
    await to('home?ask=9901');
    await check('.target[data-run="9901"]');
    await click('#message');
    assert(await p.evaluate(() => document.activeElement.id === 'message'));
    await p.fill('#message', 'Проверим расписание');
    await shot('chat');
    await click('.back');
    await check('h1:text("Уведомления")');
    await to('chat');
    await to('chat?proj=1');
    await check('#message');
    assert.equal(await p.inputValue('#message'), 'Проверим расписание');
    await click('[aria-label="Меню чата"]');
    await click('button:text("Имитировать ошибку")');
    await click('#send');
    await check('#notice:text("Отправка не подтверждена")');
    assert.equal(await p.inputValue('#message'), 'Проверим расписание');
    await click('#send');
    await check('.mine:text("Проверим расписание")');
    await click('.back');
    await to('inbox');
    await click('[data-go$="msg=1201"]');
    await check('article [data-go^="crm?deal=101"]');
    await shot('inbox');
    await click('article [data-go^="crm?deal=101"]');
    await click('article [data-go="inbox?msg=1201"]');
    await check('#message');
    assert.equal(await p.inputValue('#message'), 'Конечно, ждём вас в 17:00!');
    await hash('home');
    await check('.dashboard');
    await click('[data-go="chat?proj=1&run=9901&from=home"]');
    await click('.target button:text("Да, перенести")');
    await p.waitForFunction(() => !document.querySelector('.target .soft'));
    await click('.back');
    await check('.dashboard');
    assert.equal(await p.locator('[data-go^="chat?proj=1&run=9901"]').count(), 0);
    await click('[data-go="crm?deal=101"]');
    await p.selectOption('article [name="stage"]', 'offer');
    await click('article button:text("Сохранить")');
    await p.waitForFunction(
      () =>
        document.querySelector('article .tag') &&
        document.querySelector('article [name="stage"]').value === 'offer' &&
        !document.querySelector('article form[data-dirty]'),
    );
    await hash('marketing/threads?post=702');
    await check('article b:text("telegram")');
    p.on('dialog', (dialog) => dialog.accept());
    await click('article button:text("Одобрить")');
    await check('article small:text("одобрен")');
    await hash('marketing/ideas');
    await click('summary:text("Новая идея")');
    await p.fill('[name="title"]', 'Пробная серия');
    await click('button:text("Добавить")');
    await click('summary:text("Пробная серия")');
    await click('details[open] button:text("Подготовить пост")');
    await check('#notice:text("Запрос принят")');
    await p.waitForTimeout(3400);
    await hash('marketing/content');
    await check('b:text("Пробная серия")');
    await hash('finance?kind=other');
    await check('h2:text("Операции")');
    await shot('money');
    await hash('team/schedule');
    await check('h2:text("По расписанию")');
    await hash('team/meet');
    await check('h2:text("Повестка")');
    await click('button:text("Начать собрание")');
    await check('h2:text("Идёт собрание")');
    await p.fill('[name="text"]', 'Проверка на демоданных');
    await click('button:text("Отправить")');
    await check('p:text("Проверка на демоданных")');
    await click('button:text("Подвести итог")');
    await check('h2:text("Повестка")');
    await hash('team/schedule');
    await click('summary:text("Добавить задачу")');
    await p.fill('details[open] [name="name"]', 'Тест расписания');
    await p.fill('details[open] [name="prompt"]', 'Сверить отчёт');
    await click('details[open] button:text("Сохранить")');
    await check('summary:text("Тест расписания")');
    await hash('system');
    await click('summary:text("Режим СДВГ")');
    await click('details[open] button:text("Включить")');
    await check('details[open] button:text("Отключить")');
    await hash('memory');
    await check('[name="q"]');
    await p.fill('[name="q"]', 'Ирина');
    await click('button:text("Найти")');
    await check('[data-go="inbox?msg=1201"]');
    await hash('profile');
    await check('button:text("Тёмная")');
    await click('button:text("Тёмная")');
    await hash('home');
    await check('.dashboard');
    await shot('night');
    await hash('school');
    await check('text=Этот раздел убран из Пульта. Данные сохранены.');
    assert.deepEqual(errors, []);
    assert.deepEqual(traffic, []);
    console.log(engine.name(), width, 'OK offline');
  } finally {
    await browser.close();
  }
}
