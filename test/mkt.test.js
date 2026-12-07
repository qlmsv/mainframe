import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const m = await import('../src/mkt.js');

test('marketing board: a task moves through the columns, head sees every department', () => {
  const t = m.addTask({ dept: 'crm', title: 'Напомнить заявкам про созвон', owner: 'CRM-маркетинг', by: 'Руководитель маркетинга' });
  assert.equal(t.status, 'сделать');
  assert.equal(m.updateTask(t.id, { status: 'ждёт Кая' }).status, 'ждёт Кая');
  assert.throws(() => m.updateTask(t.id, { status: 'куда-то' }));
  assert.throws(() => m.addTask({ dept: 'nope', title: 'x' }));
  assert.throws(() => m.addTask({ dept: 'crm', title: '  ' }));
  m.addTask({ dept: 'growth', title: 'Выключить divan_c' });
  assert.equal(m.board({ dept: 'head' }).tasks.length, 2);
  assert.equal(m.board({ dept: 'crm' }).tasks.length, 1);
  assert.match(m.tasksText({ dept: 'head', owner: 'crm-маркетинг' }), /#\d+ \[ждёт Кая\] CRM-маркетинг/);
});

test('marketing board: reports go to the live feed, an unknown kind becomes «отчёт»', () => {
  m.addReport({ dept: 'head', kind: 'решение', text: '1А: выключить divan_c\n1Б: оставить', author: 'Руководитель маркетинга' });
  m.addReport({ dept: 'crm', kind: 'что-то', text: 'Сделано: 3 напоминания' });
  const b = m.board({ dept: 'head' });
  assert.equal(b.reports.length, 2);
  assert.ok(b.reports.some((r) => r.kind === 'отчёт'));
  assert.equal(m.board({ dept: 'crm' }).reports.length, 1);
  assert.throws(() => m.addReport({ dept: 'crm', text: '' }));
});

test('content pipeline: top of the day, styles in rotation, posts, video bank', () => {
  const a = m.addTop({ source: '@aiffring', title: 'Бесплатный гайд по Claude Code', url: 'https://t.me/aiffring/1', views: 2705, forwards: 150 });
  assert.equal(m.addTop({ source: '@aiffring', title: 'то же', url: 'https://t.me/aiffring/1' }).dup, true);
  m.addTop({ source: 'Нейроцех', title: 'Вебинар', views: 900 });
  assert.deepEqual(m.topOf().map((r) => r.id)[0], a.id);
  assert.match(m.stylesText({ kind: 'текст' }), /ещё нет/);
  const s1 = m.addStyle({ kind: 'текст', name: 'История с цифрой', how: 'начать с цифры' }).id;
  const s2 = m.addStyle({ kind: 'текст', name: 'Список из 3 шагов' }).id;
  assert.throws(() => m.addStyle({ kind: 'текст', name: 'история с цифрой' }));
  assert.throws(() => m.addStyle({ kind: 'нет', name: 'x' }));
  assert.equal(m.styles({ kind: 'текст', network: 'threads' }).next.id, s1);
  const p = m.addPost({ network: 'threads', text: 'Пост', style_id: s1, top_id: a.id });
  assert.equal(p.status, 'черновик');
  assert.equal(m.styles({ kind: 'текст', network: 'threads' }).next.id, s2);
  assert.throws(() => m.addPost({ network: 'tiktok', text: 'x' }));
  m.updatePost(p.id, { status: 'вышел', views: 120, reactions: 4 });
  const st = m.styles({ kind: 'текст' }).rows.find((r) => r.id === s1);
  assert.equal(st.out, 1); assert.equal(Math.round(st.views), 120);
  const v = m.addVideo({ title: 'Как я отвечаю клиентам с ИИ', hook: 'Я не пишу клиентам сам', points: '1\n2\n3' });
  assert.throws(() => m.addVideo({ title: 'как я отвечаю клиентам с ии' }));
  assert.equal(m.updateVideo(v.id, { status: 'снять' }).status, 'снять');
  assert.throws(() => m.updateVideo(v.id, { status: 'куда' }));
  const c = m.board({ dept: 'content' }).content;
  assert.equal(c.top.length, 2); assert.equal(c.posts.length, 1); assert.equal(c.videos.length, 1); assert.equal(c.styles.length, 2);
  assert.ok(m.board({ dept: 'crm' }).content, 'пульт берёт одну доску на все вкладки маркетинга');
});

test('rivals ranking: against the channel average, young posts scaled, ads, short, taken and repeated news dropped', () => {
  const H = 3600000, at = Date.UTC(2026, 11, 6, 6);
  const long = (s) => `${s} ${'да и '.repeat(60)}`;
  const old = (n, v) => Array.from({ length: n }, (_, i) => ({ id: 100 + i, at: at - (40 + i) * H, text: long(`старый пост ${i}`), views: v }));
  const channels = [
    { source: '@big', base: 'https://t.me/big', posts: [...old(4, 5000),
      { id: 1, at: at - 20 * H, text: long('Claude Code бесплатный гайд'), views: 6000, forwards: 40 },
      { id: 2, at: at - 10 * H, text: long('Реклама erid: курс'), views: 20000 },
      { id: 3, at: at - 12 * H, text: 'коротко', views: 30000 },
      { id: 4, at: at - 14 * H, text: long('слабый пост'), views: 2000 }] },
    { source: '@small', base: 'https://t.me/small', posts: [...old(4, 300),
      { id: 7, at: at - 6 * H, text: long('Нейросеть отвечает клиентам ночью'), views: 300 },
      { id: 8, at: at - 8 * H, text: long('Claude Code бесплатный гайд'), views: 900 },
      { id: 9, at: at - 1 * H, text: long('совсем свежий'), views: 900 }] },
  ];
  const r = m.rankRivals(channels, { at, usedUrls: ['https://t.me/small/7'] });
  const urls = r.picked.map((p) => p.url);
  // @small/8: 900 against an average of 300, 8 hours old, scaled ×3 = ratio 9; the same news at @big/1 drops.
  assert.equal(urls[0], 'https://t.me/small/8');
  assert.ok(!urls.includes('https://t.me/big/1'));
  assert.ok(!urls.includes('https://t.me/big/2') && !urls.includes('https://t.me/big/3') && !urls.includes('https://t.me/big/4'));
  assert.ok(!urls.includes('https://t.me/small/7'), 'already taken');
  assert.ok(!urls.includes('https://t.me/small/9'), 'younger than 3 hours');
  assert.deepEqual(r.skipped, { ads: 1, short: 1, used: 1, same: 1 });
  assert.ok(m.similar(long('Claude Code бесплатный гайд'), long('Claude Code бесплатный гайд')) > 0.35);
});

test('styles: one day, a different style for each network; video keeps format and script', () => {
  const ids = m.styles({ kind: 'текст' }).rows.map((r) => r.id);
  const s3 = m.addStyle({ kind: 'текст', name: 'Миф и правда' }).id;
  ids.push(s3);
  const first = m.styles({ kind: 'текст', network: 'linkedin' }).next.id;
  m.addPost({ network: 'linkedin', text: 'x', style_id: first });
  const second = m.styles({ kind: 'текст', network: 'telegram' }).next.id;
  assert.notEqual(second, first);
  m.addPost({ network: 'telegram', text: 'y', style_id: second });
  const third = m.styles({ kind: 'текст', network: 'blog' }).next.id;
  assert.ok(![first, second].includes(third));
  const v = m.addVideo({ title: 'Скринкаст: агент разбирает почту', hook: 'Смотри, я не открываю почту', format: 'скринкаст', script: '0–3 с: хук\n3–40 с: показ\n40–50 с: призыв' });
  const row = m.videos().find((x) => x.id === v.id);
  assert.equal(row.format, 'скринкаст'); assert.match(row.script, /0–3 с/);
});

test('marketing overview aggregates full tagged expenses and bounds next seven days', async () => {
  const { run } = await import('../src/db.js');
  const at = new Date(2026, 11, 6, 12).getTime();
  const from = new Date(2026, 11, 1).getTime();
  for (let i = 0; i < 305; i++) run("INSERT INTO expenses (at, amount, currency, category, direction, created_at) VALUES (?, 1, 'RUB', 'маркетинг', 'out', ?)", at, at);
  run("INSERT INTO expenses (at, amount, currency, category, direction, created_at) VALUES (?, 9, 'USD', 'маркетинг', 'out', ?)", at, at);
  run("INSERT INTO expenses (at, amount, currency, category, direction, created_at) VALUES (?, 900, 'RUB', 'еда', 'out', ?)", at, at);
  run("INSERT INTO expenses (at, amount, currency, category, direction, created_at) VALUES (?, 900, 'RUB', 'маркетинг', 'in', ?)", at, at);
  run("INSERT INTO expenses (at, amount, currency, category, direction, created_at) VALUES (?, 900, 'RUB', 'маркетинг', 'out', ?)", from - 1, at);
  m.addPost({ network:'blog', text:'План будущего', day:'2026-12-12' });
  m.addPost({ network:'blog', text:'Вне недели', day:'2026-12-13' });
  const result = m.marketingOverview(at);
  assert.equal(result.groups.find((g) => g.currency === 'RUB').amount, 305);
  assert.equal(result.groups.find((g) => g.currency === 'USD').amount, 9);
  assert.ok(result.launches.some((p) => p.text === 'План будущего'));
  assert.ok(!result.launches.some((p) => p.text === 'Вне недели'));
});

test('pulse: content funnel week over week, approval timestamps, stuck work, best posts and best hour', async () => {
  const { run } = await import('../src/db.js');
  for (const t of ['mkt_posts', 'mkt_top', 'mkt_video', 'mkt_reports', 'mkt_tasks']) run(`DELETE FROM ${t}`);
  const H = 3600000, D = 24 * H, at = new Date(2026, 11, 6, 12).getTime(), day = m.today(at);
  // Неделей раньше вышло 4 поста, на этой неделе 1: тревога аналитике.
  for (let i = 0; i < 4; i++) {
    const p = m.addPost({ network: 'threads', text: `Старый ${i}`, day: m.today(at - 9 * D) });
    m.updatePost(p.id, { status: 'вышел', published_at: new Date(2026, 10, 27, 9 + (i % 2) * 9).getTime(), views: i % 2 ? 100 : 900, reactions: 9 });
  }
  const fresh = m.addPost({ network: 'threads', text: 'Свежий', day });
  m.updatePost(fresh.id, { status: 'одобрен' });
  const out = m.updatePost(fresh.id, { status: 'вышел' });
  assert.ok(out.approved_at && out.published_at);
  assert.equal(m.updatePost(fresh.id, { views: 50 }).published_at, out.published_at, 'время выхода не сдвигается при обновлении цифр');
  assert.throws(() => m.updatePost(fresh.id, { published_at: 'вчера' }));
  run('UPDATE mkt_posts SET at = ?, updated_at = ?, approved_at = ?, published_at = ? WHERE id = ?', at - H, at - H, at - 2 * H, at - H, fresh.id);
  const wait = m.addPost({ network: 'linkedin', text: 'Ждёт', day: m.today(at - 2 * D) });
  m.updatePost(wait.id, { status: 'ждёт Кая' });
  run('UPDATE mkt_posts SET updated_at = ? WHERE id = ?', at - 30 * H, wait.id);
  m.addPost({ network: 'blog', text: 'Забытый черновик', day: m.today(at - 4 * D) });
  run("UPDATE mkt_posts SET at = ? WHERE text = 'Забытый черновик'", at - 4 * D);
  const blind = m.addPost({ network: 'telegram', text: 'Без цифр', day: m.today(at - 3 * D) });
  m.updatePost(blind.id, { status: 'вышел', published_at: at - 3 * D });
  m.addTop({ source: '@x', title: 'Вчерашний хит', day: m.today(at - D) });
  run('UPDATE mkt_top SET at = ?', at - D);
  const t = m.addTask({ dept: 'growth', title: 'Запустить рекламу' });
  m.updateTask(t.id, { status: 'в работе' });
  run('UPDATE mkt_tasks SET updated_at = ? WHERE id = ?', at - 4 * D, t.id);

  const f = m.funnel({ at });
  assert.equal(f.prev.published, 4);
  assert.equal(f.cur.published, 2);
  assert.equal(f.cur.approved, 1);
  assert.equal(f.cur.ideas, 1);
  assert.equal(f.waiting, 1);
  assert.equal(f.cur.views, 50);

  const al = m.alerts(at);
  const has = (dept, re) => al.some((a) => a.dept === dept && re.test(a.text));
  assert.ok(has('content', /Топа конкурентов за сегодня нет/));
  assert.ok(has('content', /Сегодня ещё нет постов/) === false, 'свежий пост сегодня есть');
  assert.ok(has('head', /^1 пост ждёт твоего «да»/));
  assert.ok(has('content', /1 пост лежит черновиком/));
  assert.ok(has('analytics', /без цифр: 1 пост/));
  assert.ok(has('growth', /без движения больше трёх дней: 1/));
  assert.ok(has('analytics', /выходит вдвое меньше: 2 за неделю против 4/));
  // Пустой отдел не тревожит: нет работы на неделе — нет предупреждений про топ и посты.
  assert.ok(!m.alerts(at + 30 * D).some((a) => /Топа конкурентов|ещё нет постов/.test(a.text)));

  const best = m.bestPosts({ at });
  assert.equal(best[0].views, 900);
  assert.equal(best[0].er, 1);
  const times = m.bestTimes({ at });
  assert.equal(times.length, 1);
  assert.equal(times[0].network, 'threads');
  assert.equal(times[0].best.hour, 9);
  assert.equal(times[0].best.views, 900);
  // Сети: средние только по постам с цифрами, заявки суммой.
  const nets = m.byNetwork({ at });
  const th = nets.find((n) => n.network === 'threads');
  assert.ok(th && th.posts >= th.measured && th.measured >= 1);
  assert.equal(typeof th.leads, 'number');
  assert.ok(m.pulse(at).networks.length >= 1);

  const txt = m.pulseText(at);
  assert.match(txt, /Воронка за 7 дней: идеи из топа 1 \(неделей раньше 0\)/);
  assert.match(txt, /Застряло:/);
  assert.match(txt, /threads в 9:00/);
  assert.ok(m.board({ dept: 'content' }).content.waiting.some((p) => p.id === wait.id));
});

test('pult: a post is approved, then marked published with link and numbers; plan of the month is saved', async () => {
  await import('../src/routes/marketing.js');
  const { findRoute } = await import('../src/router.js');
  const { kvGet } = await import('../src/db.js');
  const call = (method, path, body) => { const r = findRoute(method, path); return r.handler({ p: r.p, body }); };
  const p = m.addPost({ network: 'threads', text: 'Пост для пульта' });
  assert.throws(() => call('PATCH', `/api/mkt/posts/${p.id}`, { status: 'вышел' }), /только одобренный/);
  assert.equal(call('PATCH', `/api/mkt/posts/${p.id}`, { status: 'одобрен', text: 'Пост, поправленный Каем' }).text, 'Пост, поправленный Каем');
  assert.throws(() => call('PATCH', `/api/mkt/posts/${p.id}`, { status: 'вышел', url: 'javascript:alert(1)' }), /http/);
  const out = call('PATCH', `/api/mkt/posts/${p.id}`, { status: 'вышел', url: 'https://threads.net/p/1', views: '1200', reactions: 40, leads: 2 });
  assert.equal(out.status, 'вышел'); assert.equal(out.views, 1200); assert.equal(out.leads, 2); assert.ok(out.published_at);
  assert.equal(call('PATCH', `/api/mkt/posts/${p.id}`, { views: 1500 }).views, 1500);
  assert.throws(() => call('PUT', '/api/mkt/plan', { period: '2026-13', currency: 'USD' }));
  assert.throws(() => call('PUT', '/api/mkt/plan', { period: '2026-12', currency: 'USD', targets: { spend: -5 } }));
  const plan = call('PUT', '/api/mkt/plan', { period: '2026-12', currency: 'usd', targets: { spend: '600', qualified: 0, revenue: '' }, allSources: true, qualifiedStages: ['talk', 'won'] });
  assert.deepEqual(plan.targets, { spend: 600, qualified: 0 });
  assert.equal(plan.currency, 'USD'); assert.equal(plan.sources, 'all');
  assert.deepEqual(kvGet('mkt_plan'), plan);
});

test('idea bank: a top post goes to the bank once, a post and a script are asked for and linked back', async () => {
  const top = m.addTop({ source: '@rival', title: 'Агент закрыл 40 заявок за ночь', url: 'https://t.me/rival/1', views: 9000, why: 'цифра в заголовке' });
  const idea = m.ideaFromTop(top.id, 'Кай');
  assert.equal(idea.top_id, top.id);
  assert.equal(idea.hook, 'цифра в заголовке');
  assert.equal(m.ideaFromTop(top.id).id, idea.id, 'второй раз та же идея');
  assert.equal(m.markAsked(idea.id, 'post', 'threads').post_net, 'threads');
  assert.throws(() => m.markAsked(idea.id, 'post', 'myspace'));
  assert.ok(m.markAsked(idea.id, 'script').script_at);
  const post = m.addPost({ network: 'threads', text: 'Пост по идее', idea_id: idea.id });
  assert.equal(post.idea_id, idea.id);
  assert.equal(post.top_id, top.id, 'источник идеи переходит к посту');
  assert.throws(() => m.addPost({ network: 'threads', text: 'x', idea_id: 99999 }));
  const v = m.updateVideo(idea.id, { script: '0–3 с: хук', format: 'говорящая голова' });
  assert.equal(v.script, '0–3 с: хук');
  assert.equal(v.status, 'новая', 'статус без запроса не меняется');
  const c = m.contentBoard();
  assert.ok(c.topWeek.some((t) => t.id === top.id));
  assert.ok(c.ideaPosts.some((p) => p.idea_id === idea.id));

  const { writerFor } = await import('../src/mkt-ideas.js');
  const dash = { marketingStaff: [{ name: 'Руководитель маркетинга', department: 'head' }, { name: 'Контент', department: 'content' }, { name: 'Автор текстов', department: 'content' }] };
  const list = [{ id: 1, name: 'Глеб', project: 'Руководитель маркетинга', role: '' }, { id: 2, name: 'Артём', project: 'Контент', role: 'видео и сценарии' }, { id: 3, name: 'Лиза', project: 'Автор текстов', role: '' }];
  assert.equal(writerFor('post', dash, list).id, 3);
  assert.equal(writerFor('script', dash, list).id, 2);
  assert.equal(writerFor('post', { marketingStaff: [dash.marketingStaff[0]] }, list).id, 1, 'без контента пишет руководитель');
});
