/* global location,document */
// Browser-only checks. No request may reach a real API or a third-party origin.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { webkit, chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = resolve(process.argv[2] || '/tmp/mainframe-style-preview');
const entry = pathToFileURL(resolve(dir, 'Pult-Preview.html')).href;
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
      requests = [];
    const p = await browser.newPage({
      ...(mobile ? devices['iPhone 13'] : {}),
      viewport: { width, height: mobile ? 844 : 1000 },
      deviceScaleFactor: 1,
    });
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (!r.url().startsWith('file:')) requests.push(r.url());
    });
    const click = async (selector) => {
      const el = p.locator(selector).first();
      await (mobile ? el.tap() : el.click());
    };
    const ready = async (selector) => p.locator(selector).first().waitFor();
    const route = async (hash, selector) => {
      await p.evaluate((h) => (location.hash = h), hash);
      await p.waitForFunction((h) => document.querySelector('.pv-shell')?.dataset.address === h, hash==='marketing/threads?post=702'?'marketing/telegram?post=702':hash);
      await ready(selector);
    };
    const shot = async (name) => {
      if (width === 1440 || (width === 390 && engine === webkit))
        await p.screenshot({ path: resolve(dir, name + '-' + width + '.png') });
    };
    await p.goto(entry);
    await ready('.pv-card [data-route="chat?proj=8&run=950&from=home"]');
    if (mobile) assert.equal(await p.locator('.pv-mobile-nav button:visible').count(), 5);
    await shot('today');
    await click('.pv-card [data-route="chat?proj=8&run=950&from=home"]');
    await ready('.pv-target[data-run="950"]');
    await p.fill('#pv-message', 'Черновик на проверку');
    await shot('chat');
    await click('[aria-label="Меню чата"]');
    await click('button:text("Имитировать ошибку")');
    await click('#pv-send');
    await ready('#pv-notice:text("Отправка не подтверждена")');
    assert.equal(await p.inputValue('#pv-message'), 'Черновик на проверку');
    await click('.pv-back');
    await ready('.pv-card [data-route="chat?proj=8&run=950&from=home"]');
    await click('.pv-card [data-route="chat?proj=8&run=950&from=home"]');
    await ready('#pv-message');
    assert.equal(await p.inputValue('#pv-message'), 'Черновик на проверку');
    await route('inbox', '.pv-list');
    await shot('inbox');
    await click('[data-route$="msg=1201"]');
    await ready('#pv-message');
    assert.equal(await p.inputValue('#pv-message'), 'Конечно, ждём вас в 17:00!');

    p.on('dialog', (d) => d.accept());
    await route('home', '.pv-day');
    await click('[data-route="chat?proj=8&run=950&from=home"]');
    await ready('.pv-target');
    await click('.pv-target button:text("Обучение бесплатно")');
    await p.waitForFunction(() => !document.querySelector('.pv-target .pv-soft'));
    await click('.pv-back');
    await ready('.pv-day');
    assert.equal(await p.locator('.pv-card [data-route="chat?proj=8&run=950&from=home"]').count(), 0);
    await route('crm?deal=101', '.pv-object [name="stage"]');
    await p.selectOption('[data-form="deal-stage-101"] [name="stage"]', 'offer');
    await click('[data-form="deal-stage-101"] button[type="submit"]');
    await ready('#pv-notice:text("Запрос принят")');
    await route('crm?edit=new', '[name="contact"]');
    await p.fill('[data-form="deal-edit-new"] [name="name"]', 'Демо-клиент');
    await click('[data-form="deal-edit-new"] button[type="submit"]');
    await ready('.pv-object h2:text("Демо-клиент")');
    await route('marketing/threads?post=702', '.pv-object b:text("telegram")');
    await click('button:text-is("Одобрить")');
    await ready('.pv-object small:text("одобрен")');
    await route('marketing/ideas', 'h2:text("Банк идей")');
    await click('summary:text("Своя идея")');
    await p.fill('[data-form="idea-new"] [name="title"]', 'Тестовая серия');
    await click('[data-form="idea-new"] button[type="submit"]');
    await click('summary:text("Тестовая серия")');
    await click('details[open] button:text("Подготовить пост")');
    await ready('#pv-notice:text("Запрос принят")');
    await p.waitForTimeout(3400);
    await route('marketing/content', '.pv-tabs');
    await ready('b:text("Тестовая серия")');
    await route('team/schedule', 'h2:text("Расписание")');
    await click('summary:text("Добавить задачу")');
    await p.fill('[data-form="schedule-new"] [name="name"]', 'Демо-расписание');
    await p.fill('[data-form="schedule-new"] [name="prompt"]', 'Сверить отчёт');
    await click('[data-form="schedule-new"] button[type="submit"]');
    await ready('summary:text("Демо-расписание")');
    await route('team/meet', 'h2:text("Повестка")');
    await click('[data-form="meeting-new"] button[type="submit"]');
    await ready('h2:text("Идёт собрание")');
    await p.fill('[name="text"]', 'Вопрос для демо');
    await click('form[data-form^="meeting-say-"] button[type="submit"]');
    await ready('.pv-prose:text("Вопрос для демо")');
    await click('button:text("Подвести итог")');
    await ready('h2:text("Повестка")');
    await route('memory', '[name="q"]');
    await p.fill('[name="q"]', 'Ирина');
    await click('[data-form="recall"] button[type="submit"]');
    await ready('[data-route="inbox?msg=1201"]');
    await route('system', 'h2:text("Нужна проверка")');
    await click('summary:text("Режим СДВГ")');
    await click('details[open] button:text-is("Включить")');
    await ready('details[open] button:text-is("Отключить")');
    await route('profile', 'button:text-is("Планер")');
    await click('button:text-is("Планер")');
    await route('home', '.pv-day');
    await shot('planner');
    await route('profile', 'button:text-is("Стекло")');
    await click('button:text-is("Стекло")');
    await route('school', 'text=Школа убрана из нового варианта. Данные сохранены.');
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(engine.name(), width, 'synthetic scenarios and mutations OK');
  } finally {
    await browser.close();
  }
}
