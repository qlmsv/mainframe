import './_env.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
const { run, get, kvSet, now } = await import('../src/db.js');
const agent = await import('../src/agent.js');
const pipe = await import('../src/pipeline.js');
const mkt = await import('../src/mkt.js');
const { chooseTools } = await import('../src/routing.js');

// Без модели: прогон сразу отвечает одной строкой.
agent.setQueryForTests(() => {
  const text = 'Сделано: 3 идеи в топе\n[[тихо]]';
  const it = (async function* () {
    yield { type: 'system', subtype: 'init', session_id: 'p1', model: 'fake', tools: [], mcp_servers: [] };
    yield { type: 'assistant', message: { content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: 'p1' };
    yield { type: 'result', subtype: 'success', is_error: false, result: text, session_id: 'p1', total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, num_turns: 1 };
  })();
  it.interrupt = async () => {}; it.close = () => {};
  return it;
});
agent.onRunFinished((r) => pipe.onFinished(r));
after(async () => { agent.setQueryForTests(null); await agent.stopAgent(); setTimeout(() => process.exit(0), 100).unref(); });

const add = (name) => Number(run('INSERT INTO projects (name, cwd, created_at) VALUES (?, ?, ?)', name, '/tmp', now()).lastInsertRowid);
const artem = add('Разведка конкурентов'), dasha = add('Автор текстов'), timur = add('Привлечение'), nika = add('CRM-маркетинг');
kvSet('pipeline_agents', { idea: 'Разведка конкурентов', content: 'Автор текстов', ads: 'Привлечение', clients: 'CRM-маркетинг' });
const noon = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); })();
const settle = async (ok, ms = 5000) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 20)); };

test('pipeline: each stage says when it has work, from the numbers alone', () => {
  const c = { idea: { unused: 0, topToday: 0, videos: 0 }, content: { draft: 0, waiting: 0, approved: 0, today: 0, published7: 0 }, ads: { waiting: 0, approved: 0, live: 0, adable: 0 }, leads7: 0 };
  assert.match(pipe.needs('idea', c), /свежих идей в запасе 0/);
  assert.equal(pipe.needs('content', c), '', 'no ideas, nothing to write from');
  assert.equal(pipe.needs('ads', c), '');
  assert.equal(pipe.needs('clients', c, null), '');
  c.idea.unused = 4;
  assert.equal(pipe.needs('idea', c), '', 'enough ideas in stock');
  assert.match(pipe.needs('content', c), /сегодня постов 0 из 3/);
  c.content.today = 3; c.content.approved = 1;
  assert.match(pipe.needs('content', c), /одобрено и ждёт выхода: 1/);
  c.ads.adable = 2;
  assert.match(pipe.needs('ads', c), /без рекламы: 2/);
  c.ads.waiting = 2;
  assert.equal(pipe.needs('ads', c), '', 'two campaigns already wait for Kai');
  assert.match(pipe.needs('clients', c, { open: 5 }), /открытых заявок: 5/);
});

test('pipeline: counts follow ideas into posts, and stuck shows what waits for Kai', () => {
  const t = mkt.addTop({ source: '@rival', title: 'Тема', url: 'https://t.me/rival/1', views: 100 });
  mkt.addTop({ source: '@rival', title: 'Тема 2', url: 'https://t.me/rival/2', views: 90 });
  let c = pipe.counts();
  assert.equal(c.idea.unused, 2);
  const p = mkt.addPost({ network: 'threads', text: 'Пост', top_id: t.id });
  c = pipe.counts();
  assert.equal(c.idea.unused, 1, 'an idea with a post is used');
  assert.equal(c.content.draft, 1);
  mkt.updatePost(p.id, { status: 'ждёт Кая' });
  run('UPDATE mkt_posts SET updated_at = ? WHERE id = ?', Date.now() - 2 * 86400000, p.id);
  const s = pipe.stuck(pipe.counts());
  assert.match(s.content.join(), /ждут твоего «да» больше суток/);
});

test('pipeline: a campaign waits for Kai; only Kai approves, then the agent may run it', () => {
  const p = mkt.addPost({ network: 'telegram', text: 'Вышедший пост' });
  mkt.updatePost(p.id, { status: 'вышел', views: 500, reactions: 40 });
  assert.equal(pipe.counts().ads.adable, 1);
  const c = pipe.addCampaign({ title: 'Продвинуть пост про агентов', post_id: p.id, budget: 30, currency: 'usd' });
  assert.equal(c.status, 'ждёт Кая');
  assert.equal(c.currency, 'USD');
  assert.throws(() => pipe.addCampaign({ title: 'продвинуть пост про агентов' }), /уже есть/);
  assert.throws(() => pipe.updateCampaign(c.id, { status: 'одобрена' }), /только Кай/);
  assert.throws(() => pipe.updateCampaign(c.id, { status: 'идёт' }), /одобренную/);
  assert.equal(pipe.updateCampaign(c.id, { status: 'одобрена' }, { byOwner: true }).status, 'одобрена');
  const live = pipe.updateCampaign(c.id, { status: 'идёт', spend: 12.5, clicks: 40, leads: 2 });
  assert.equal(live.status, 'идёт');
  assert.ok(live.started_at && live.approved_at);
  const cc = pipe.counts();
  assert.equal(cc.ads.live, 1);
  assert.equal(cc.ads.adable, 0);
  assert.equal(cc.leads7, 2);
});

test('pipeline: a tick wakes the free agent of each stage with work, once per interval, and logs the move', async () => {
  const before = get('SELECT COUNT(*) n FROM pipeline_moves').n;
  const started = await pipe.tick({ at: noon });
  const stages = started.map((s) => s.stage);
  assert.ok(stages.includes('content'), 'ideas wait and posts are short today');
  assert.ok(stages.includes('ads'), 'a live campaign needs fresh numbers');
  assert.ok(stages.includes('clients'), 'leads from posts and ads this week');
  const r = get('SELECT * FROM runs WHERE id = ?', started.find((s) => s.stage === 'content').runId);
  assert.equal(r.project_id, dasha);
  assert.equal(r.origin, 'cron');
  assert.match(r.prompt, /^\[Конвейер · Контент\]/);
  assert.match(r.prompt, /Почему: /);
  assert.equal(chooseTools({ prompt: r.prompt, origin: 'cron' }).mac, false, 'the pipeline never reaches for the Mac');
  await settle(() => !get("SELECT id FROM pipeline_moves WHERE status = 'идёт'"));
  const m = get('SELECT * FROM pipeline_moves WHERE stage = ? ORDER BY id DESC', 'content');
  assert.equal(m.status, 'готово');
  assert.equal(m.result, 'Сделано: 3 идеи в топе');
  assert.ok(get('SELECT COUNT(*) n FROM pipeline_moves').n > before);
  assert.deepEqual(await pipe.tick({ at: noon + 60000 }), [], 'the interval holds');
  assert.deepEqual(await pipe.tick({ at: new Date(noon).setHours(23) }), [], 'quiet at night');
  pipe.setOn(false);
  assert.deepEqual(await pipe.tick({ at: noon + 6 * 3600000 }), [], 'paused');
  pipe.setOn(true);
});

test('pipeline: Kai can run a stage now; the state shows agents, counts and moves', async () => {
  const s = await pipe.tick({ force: 'idea' });
  assert.equal(s[0].stage, 'idea');
  await assert.rejects(pipe.tick({ force: 'idea' }), /занят/);
  const st = await pipe.pipelineState();
  assert.deepEqual(st.stages.map((x) => x.key), ['idea', 'content', 'ads', 'clients']);
  assert.equal(st.stages[0].agent.id, artem);
  assert.equal(st.stages[3].agent.id, nika);
  assert.equal(st.crm, null, 'no CRM module in tests');
  assert.ok(st.moves.length >= 3);
  assert.ok(st.campaigns.length >= 1);
  assert.equal(pipe.shortPrompt('[Конвейер · Идеи] текст'), 'Конвейер: Идеи');
  await settle(() => !get("SELECT id FROM pipeline_moves WHERE status = 'идёт'"));
  assert.ok(timur);
});
