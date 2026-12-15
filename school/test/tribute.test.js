import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { handleWebhook, lookupSubscriber, verifySignature } from '../src/tribute.js';
import { setup, subPayload, webhook } from './helpers.js';

test('signature: hex and base64 HMAC of the raw body', () => {
  const body = '{"a":1}';
  const mac = crypto.createHmac('sha256', 'k').update(body).digest();
  assert.ok(verifySignature(body, mac.toString('hex'), 'k'));
  assert.ok(verifySignature(Buffer.from(body), mac.toString('base64'), 'k'));
  assert.ok(!verifySignature(body, mac.toString('hex'), 'other'));
  assert.ok(!verifySignature(body + ' ', mac.toString('hex'), 'k'));
  assert.ok(!verifySignature(body, undefined, 'k'));
  assert.ok(!verifySignature(body, mac.toString('hex'), ''));
});

test('new subscription opens access until expires_at', () => {
  const { store } = setup();
  const r = handleWebhook(store, webhook('new_subscription', subPayload()));
  assert.deepEqual([r.status, r.action, r.tgId], [200, 'new', 555]);
  assert.ok(store.hasAccess(555));
  const sub = store.subscription(555);
  assert.equal(sub.status, 'active');
  assert.equal(Number(sub.expires_at), Date.parse('2027-01-06T12:00:00Z'));
  assert.equal(Number(sub.price), 200000);
});

test('same webhook twice is handled once', () => {
  const { store } = setup();
  const body = webhook('new_subscription', subPayload());
  handleWebhook(store, body);
  assert.equal(handleWebhook(store, body).action, 'duplicate');
});

test('renewal extends; a late older webhook never shortens paid time', () => {
  const { store } = setup();
  handleWebhook(store, webhook('renewed_subscription', subPayload({ expires_at: '2027-02-06T12:00:00Z' })));
  handleWebhook(store, webhook('new_subscription', subPayload({ expires_at: '2027-01-06T12:00:00Z' })));
  assert.equal(Number(store.subscription(555).expires_at), Date.parse('2027-02-06T12:00:00Z'));
});

test('cancellation keeps access until the paid period ends', () => {
  const { store, clock } = setup();
  handleWebhook(store, webhook('new_subscription', subPayload()));
  const r = handleWebhook(store, webhook('cancelled_subscription', { ...subPayload(), cancel_reason: '' }));
  assert.equal(r.action, 'cancelled');
  assert.equal(store.subscription(555).status, 'cancelled');
  assert.ok(store.hasAccess(555));
  clock.t = Date.parse('2027-01-07T00:00:00Z');
  assert.ok(!store.hasAccess(555));
});

test('cancellation does not cut a longer grant from the owner', () => {
  const { store } = setup();
  store.grantDays(555, 365);
  const r = handleWebhook(store, webhook('cancelled_subscription', { ...subPayload(), cancel_reason: '' }));
  assert.equal(r.action, 'kept-owner-grant');
  assert.equal(store.subscription(555).source, 'owner');
});

test('other subscriptions on the account are ignored when ids are set', () => {
  const { store } = setup();
  const r = handleWebhook(store, webhook('new_subscription', subPayload({ subscription_id: 1 })), { subscriptionIds: [77] });
  assert.equal(r.action, 'other-subscription');
  assert.ok(!store.hasAccess(555));
});

test('bad input: not JSON, no payload, no user, other events', () => {
  const { store } = setup();
  assert.equal(handleWebhook(store, '{').status, 400);
  assert.equal(handleWebhook(store, '{"name":"x"}').status, 400);
  assert.equal(handleWebhook(store, webhook('new_subscription', subPayload({ telegram_user_id: null }))).status, 400);
  assert.equal(handleWebhook(store, webhook('new_donation', { telegram_user_id: 1 })).action, 'ignored');
});

test('lookupSubscriber finds the latest membership of the person', async () => {
  const rows = [
    { telegramUserId: 555, subscriptionId: 77, status: 'active', expireAt: '2027-01-01T00:00:00Z' },
    { telegramUserId: 555, subscriptionId: 77, status: 'pre_cancelled', expireAt: '2027-03-01T00:00:00Z' },
    { telegramUserId: 556, subscriptionId: 77, status: 'active', expireAt: '2028-01-01T00:00:00Z' },
    { telegramUserId: 555, subscriptionId: 9, status: 'active', expireAt: '2029-01-01T00:00:00Z' },
  ];
  let seen;
  const fetchImpl = async (url, init) => { seen = { url, key: init.headers['Api-Key'] }; return { ok: true, json: async () => rows }; };
  const found = await lookupSubscriber({ apiKey: 'K', apiBase: 'https://tribute.tg/api/v1', subscriptionIds: [77] }, 555, fetchImpl);
  assert.deepEqual(seen, { url: 'https://tribute.tg/api/v1/subscribers', key: 'K' });
  assert.deepEqual(found, { expiresAt: Date.parse('2027-03-01T00:00:00Z'), status: 'pre_cancelled', subscriptionId: 77 });
  assert.equal(await lookupSubscriber({ apiKey: '', apiBase: 'x' }, 555, fetchImpl), null);
});
