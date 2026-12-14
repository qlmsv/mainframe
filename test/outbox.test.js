import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { sendOnce, sendKey, SendNotAttempted, SendUncertain, registerSender, queueSend, getSend, resumeOutbox, resolveUncertainSend } = await import('../src/outbox.js');

test('the same send within a day goes out once', async () => {
  let calls = 0;
  const msg = { kind: 'test', channel: 'tg', target: '42', text: 'привет' };
  const a = await sendOnce(msg, async () => { calls++; return { id: 1 }; });
  const b = await sendOnce(msg, async () => { calls++; return { id: 2 }; });
  assert.equal(calls, 1);
  assert.equal(a.id, 1);
  assert.equal(b.repeated, true);
});
test('the key ignores spacing but not the recipient', () => {
  assert.equal(sendKey('tg', '1', 'a  b'), sendKey('tg', '1', 'a b'));
  assert.notEqual(sendKey('tg', '1', 'a'), sendKey('tg', '2', 'a'));
});
const { run, get, now } = await import('../src/db.js');
const { registerChatSender, replyItem, queueInboxReply, recoverUncertainReplies, resolveUncertainReply, classify, ignoreItem } = await import('../src/dispatcher.js');

test('a proven pre-delivery failure can be retried', async () => {
  const msg = { kind: 'test', channel: 'tg', target: '43', text: 'x' };
  await assert.rejects(sendOnce(msg, async () => { throw new SendNotAttempted('local validation'); }), SendNotAttempted);
  const ok = await sendOnce(msg, async () => ({ ok: true }));
  assert.equal(ok.ok, true);
});
test('an ambiguous transport error holds both immediate sends and queued retries until verified', async () => {
  const msg = { kind: 'test', channel: 'chat', target: '44', text: 'x' };
  await assert.rejects(sendOnce(msg, async () => { throw new Error('timeout'); }), SendUncertain);
  let calls = 0;
  registerSender(msg.kind, async () => { calls++; });
  assert.throws(() => queueSend(msg), SendUncertain);
  await assert.rejects(sendOnce(msg, async () => { calls++; }), SendUncertain);
  assert.equal(calls, 0);
  const row = get("SELECT id FROM outbox WHERE target = ? AND status = 'uncertain'", msg.target);
  assert.equal(resolveUncertainSend(row.id, false), true);
  assert.equal(resolveUncertainSend(row.id, false), false);
  await sendOnce(msg, async () => { calls++; });
  assert.equal(calls, 1);
});
test('recovery holds old in-flight sends; an approved but not started send still executes once', async () => {
  const msg = { kind: 'restart', channel: 'chat', target: '45', text: 'old' };
  const old = run("INSERT INTO outbox (key, kind, channel, target, status, created_at) VALUES (?, ?, ?, ?, 'sending', ?) RETURNING id",
    sendKey(msg.channel, msg.target, msg.text), msg.kind, msg.channel, msg.target, now() - 45 * 86400000);
  let calls = 0;
  registerSender(msg.kind, async () => { calls++; return 'delivered'; });
  const pending = queueSend({ ...msg, text: 'new', delaySec: 0.01 });
  resumeOutbox();
  assert.throws(() => queueSend(msg), SendUncertain);
  assert.equal(getSend(Number(old.lastInsertRowid)).status, 'uncertain');
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(getSend(pending.id).status, 'sent');
  assert.equal(calls, 1);
});
const card = (chat, draft = 'черновик', status = 'routed') => Number(run(
  'INSERT INTO inbox (source, chat_id, status, draft, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  'test', chat, status, draft, now(), now()).lastInsertRowid);

test('parallel sends and edited drafts cannot duplicate an uncertain inbox reply', async () => {
  const id = card('concurrent');
  let fail;
  let calls = 0;
  registerChatSender('test', () => { calls++; return new Promise((_, reject) => { fail = reject; }); });
  const first = replyItem(id, { text: 'первый' });
  await assert.rejects(replyItem(id, { text: 'второй' }), SendNotAttempted);
  fail(new Error('timeout after write'));
  await assert.rejects(first, SendUncertain);
  assert.equal(get('SELECT status FROM inbox WHERE id = ?', id).status, 'send_uncertain');
  assert.equal(get('SELECT draft FROM inbox WHERE id = ?', id).draft, 'первый');
  await assert.rejects(replyItem(id, { text: 'второй' }), SendUncertain);
  assert.throws(() => queueInboxReply(id), SendUncertain);
  assert.throws(() => ignoreItem(id), SendUncertain);
  await classify(id);
  assert.equal(get('SELECT status FROM inbox WHERE id = ?', id).status, 'send_uncertain');
  assert.equal(calls, 1);
  assert.throws(() => resolveUncertainReply(id, 'false'));
  assert.equal(resolveUncertainReply(id, true).status, 'replied');
  assert.equal(calls, 1);
});
test('a verified inbox non-send can be retried but resolution itself sends nothing', async () => {
  const id = card('not-delivered');
  registerChatSender('test', async () => { throw new Error('unknown'); });
  await assert.rejects(replyItem(id), SendUncertain);
  assert.equal(resolveUncertainReply(id, false).status, 'routed');
  registerChatSender('test', async () => {});
  assert.equal((await replyItem(id)).status, 'replied');
});
test('startup preserves definitive evidence of a sent reply and blocks uncertain cards', () => {
  const sentId = card('confirmed', 'yes', 'sending');
  run("INSERT INTO outbox (kind, key, status, payload, created_at) VALUES ('inbox_reply', 'sent-fixture', 'sent', ?, ?)", JSON.stringify({ id: sentId, text: 'yes' }), now());
  const unknownId = card('unknown', 'maybe', 'sending');
  recoverUncertainReplies();
  assert.equal(get('SELECT status FROM inbox WHERE id = ?', sentId).status, 'replied');
  assert.equal(get('SELECT status FROM inbox WHERE id = ?', unknownId).status, 'send_uncertain');
});

test('identical replies are independent across cards and deduplicated within a card', async () => {
  const { config } = await import('../src/config.js');
  const delay = config.sendUndoSec;
  const sent = [];
  registerChatSender('test', async (i) => { sent.push(i.id); });
  try {
    config.sendUndoSec = 0;
    const a = card('same'), b = card('same'), c = card('same'), d = card('same');
    await replyItem(a);
    await assert.rejects(replyItem(a), SendNotAttempted);
    await replyItem(b);
    const q = queueInboxReply(c);
    assert.throws(() => queueInboxReply(c), SendNotAttempted);
    assert.notEqual(queueInboxReply(d).id, q.id);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(sent, [a,b,c,d]);
  } finally { config.sendUndoSec = delay; }
});
