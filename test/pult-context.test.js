import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatTarget, contactMatches, filterClients, movementKind, postTarget, queueState } from '../public/glass/context.js';

test('post destinations retain the object and its real network, including older content links', () => {
  assert.equal(postTarget({ id:12, network:'instagram' }), 'marketing/instagram?post=12');
  assert.equal(postTarget({ id:13, network:'youtube' }), 'marketing/content?post=13');
});
test('inbox links only exact supported contacts; names cannot create inferred associations', () => {
  assert.equal(contactMatches({ source:'telegram', username:'Test_Person' }, { contact:'@test_person' }), true);
  assert.equal(contactMatches({ source:'telegram', name:'Same name' }, { name:'Same name', contact:'@someone' }), false);
  assert.equal(contactMatches({ source:'whatsapp', chat_id:'15550000001' }, { contact:'+1 (555) 000-0001' }), true);
  assert.equal(contactMatches({ source:'whatsapp', chat_id:'123' }, { contact:'123' }), false);
  assert.equal(contactMatches({ source:'mail', chat_id:'@someone' }, { contact:'@someone' }), false);
});
test('queue prioritises uncertain deliveries over AI work and resolved messages', () => {
  assert.equal(queueState([{ status:'forwarded' }, { status:'replied' }]), 'working');
  assert.equal(queueState([{ status:'forwarded' }, { status:'send_uncertain' }]), 'needs');
  assert.equal(queueState([{ status:'done' }, { status:'ignored' }]), 'done');
});
test('analytics cohorts use creation time and exact source with an exclusive end', () => {
  const list = [{ id:1, created_at:10, source:'Meta', stage:'won' }, { id:2, created_at:20, source:'Meta Ads', stage:'won' }, { id:3, created_at:30, source:'Meta', stage:'new' }];
  assert.deepEqual(filterClients(list, { from:10, to:30, sources:['Meta'], stage:'won' }).map((x) => x.id), [1]);
});
test('transfers and exchanges remain other movements regardless of direction', () => {
  assert.equal(movementKind({ category:'обмен', direction:'in' }), 'other');
  assert.equal(movementKind({ category:'переводы', direction:'out' }), 'other');
  assert.equal(movementKind({ category:'оплата клиента', direction:'in' }), 'in');
  assert.equal(movementKind({ category:'продукты', direction:'out' }), 'out');
});

test('chat targets keep exact thread and turn IDs without combining assistant histories', () => {
  const main = new URLSearchParams(chatTarget(1, 950, 'home').split('?')[1]);
  const stored = new URLSearchParams(chatTarget(17, 950, 'home').split('?')[1]);
  assert.equal(main.get('proj'), '1'); assert.equal(stored.get('proj'), '17');
  assert.equal(stored.get('run'), '950'); assert.equal(stored.get('from'), 'home');
  assert.equal(new URLSearchParams(chatTarget(17, 'g:12', 'https://example.com').split('?')[1]).get('from'), null);
});
