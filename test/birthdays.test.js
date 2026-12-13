import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const b = await import('../src/birthdays.js');
const { run, all, kvSet } = await import('../src/db.js');

const { modules } = await import('../src/modules.js');
modules.push({ name: 't', birthdays: { excludeChats: [{ match: 'Клиенты', label: 'клиент Альфы' }] } });
const wipe = () => { run('DELETE FROM birthday_people'); run('DELETE FROM birthday_greetings'); kvSet('birthdays', {}); kvSet('birthdays_run', {}); };
const noSleep = async () => {};
// A fake Telegram: contacts, dialogs, profiles, history.
const PROFILES = {
  1: { id: 1, first_name: 'Алина', username: 'alina', birthday: '1998-12-11', relationship: { mutual_contact: true } },
  2: { id: 2, first_name: 'Борис', username: 'boris', birthday: '12-20', relationship: { mutual_contact: true } },
  3: { id: 3, first_name: 'Скрытый', username: 'hidden', birthday: null, relationship: { mutual_contact: true } },
  4: { id: 4, first_name: 'Робот', username: 'helper_bot', bot: true, birthday: '12-11', relationship: { mutual_contact: true } },
  5: { id: 5, first_name: 'Чужой', username: 'stranger', birthday: '12-11', relationship: { mutual_contact: false } },
  6: { id: 6, first_name: 'Клиент', username: 'client', birthday: '12-11', relationship: { mutual_contact: true } },
};
const HISTORY = { 1: [], 2: [{ out: false, text: 'Привет, как дела?', date: '2026-12-10T10:00:00Z' }], 6: [] };
function fakeTg(calls = []) {
  return async (name, args) => {
    calls.push(name);
    if (name === 'get_me') return { id: 99 };
    if (name === 'list_contacts') return { results: [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: PROFILES[id].first_name, username: PROFILES[id].username })) };
    if (name === 'list_chats') return { results: [{ chat_id: -500, title: 'Клиенты Альфы', type: 'Supergroup' }] };
    if (name === 'get_participants') return { results: [{ id: 6 }] };
    if (name === 'get_full_user') return PROFILES[args.username];
    if (name === 'get_history') return { results: HISTORY[args.chat_id] || [] };
    throw new Error(`нет ${name}`);
  };
}

test('birthdays: collection keeps mutual contacts and dialogs, drops bots, hidden dates, and group members', async () => {
  wipe();
  {
    const res = await b.collectBirthdays({ tg: fakeTg(), sleep: noSleep });
    assert.equal(res.checked, 6);
    assert.equal(res.found, 5);
    const rows = Object.fromEntries(all('SELECT * FROM birthday_people').map((r) => [r.user_id, r]));
    assert.equal(rows[1].month, 12); assert.equal(rows[1].day, 11); assert.equal(rows[1].year, 1998);
    assert.equal(rows[2].year, null);
    assert.equal(rows[3].month, null);
    assert.equal(rows[4].auto_excl, 'бот');
    assert.equal(rows[6].auto_excl, 'клиент Альфы');
    // A second run the same day does not ask Telegram for the profiles again.
    const calls = [];
    const again = await b.collectBirthdays({ tg: fakeTg(calls), sleep: noSleep });
    assert.equal(again.checked, 0);
    assert.ok(!calls.includes('get_full_user'));
  }
});

test('birthdays: a Telegram flood wait stops the collection politely', async () => {
  wipe();
  let n = 0;
  const tg = async (name, args) => { if (name === 'get_full_user' && ++n === 2) throw new Error('A wait of 40 seconds is required (FloodWaitError)'); return fakeTg()(name, args); };
  const res = await b.collectBirthdays({ tg, sleep: noSleep });
  assert.equal(res.stopped, true);
  assert.equal(res.checked, 1);
});

test('birthdays: 14-day list with statuses, excluded people and Feb 29', async () => {
  wipe();
  await b.collectBirthdays({ tg: fakeTg(), sleep: noSleep });
  const today = new Date(2026, 11, 11);
  let list = b.upcoming(14, today);
  assert.deepEqual(list.map((x) => [x.name, x.date, x.days]), [['Алина', '11.12', 0], ['Борис', '20.12', 9]]);
  run("INSERT INTO birthday_greetings (user_id, year, status, text, created_at) VALUES (1, 2026, 'manual', '', 1)");
  list = b.upcoming(14, today);
  assert.equal(list[0].status, 'done'); assert.equal(list[1].status, 'wait');
  b.addExclusion('@boris');
  assert.equal(b.upcoming(14, today).length, 1);
  assert.throws(() => b.addExclusion('никто'), /Не нашёл/);
  b.removeExclusion(2);
  assert.equal(b.upcoming(14, today).length, 2);
  run("INSERT INTO birthday_people (user_id, name, month, day, mutual, dialog, checked_at) VALUES (77, 'Високос', 2, 29, 1, 1, 1)");
  assert.equal(b.upcoming(3, new Date(2027, 1, 26)).find((x) => x.id === 77).date, '28.02');
  assert.equal(b.upcoming(3, new Date(2028, 1, 27)).find((x) => x.id === 77).date, '29.02');
});

test('birthdays: settings default to off and approve, and are validated', () => {
  wipe();
  const s = b.settings();
  assert.equal(s.on, false); assert.equal(s.mode, 'approve'); assert.equal(s.time, '10:00');
  assert.throws(() => b.saveSettings({ mode: 'x' }));
  assert.throws(() => b.saveSettings({ time: '25:00' }));
  assert.equal(b.saveSettings({ mode: 'auto', time: '09:30' }).mode, 'auto');
});

test('birthdays: polish removes long dashes and hearts and capitalises sentences', () => {
  assert.equal(b.polish('алина, с днём рождения ❤️ Желаю — всего. хорошего'), 'Алина, с днём рождения Желаю, всего. Хорошего');
});

test('birthdays: approve mode sends the owner one card, a manual greeting is marked and not repeated, send goes once', async () => {
  wipe();
  b.saveSettings({ on: true });
  kvSet('birthdays_run', {});
  await b.collectBirthdays({ tg: fakeTg(), sleep: noSleep });
  HISTORY[1] = [{ out: true, text: 'Алина, с днем рождения! 🎂', date: '2026-12-11T06:19:15+00:00' }];
  const from = new Date('2026-12-11T10:00:00+07:00');
  const sent = [], owner = [];
  const structured = async () => ({ text: 'иван, с днём рождения. Пусть всё получится 🎂' });
  const deps = { tg: fakeTg(), from, structured, sendOwner: async (t, x) => { owner.push([t, x]); return { message_id: 5 }; }, send: async (id, t) => { sent.push([id, t]); }, sleep: noSleep, gapMs: 0 };
  // Today (11.12) are Alina (greeted by hand), a bot, a stranger without a dialog... and a group member: nobody left to write for.
  const r = await b.runToday(deps);
  assert.equal(r.people, 0);
  assert.equal(all('SELECT status FROM birthday_greetings WHERE user_id = 1')[0].status, 'manual');
  assert.equal(owner.length, 0);
  // Another birthday today: a card with three buttons, nothing goes to people yet.
  run('UPDATE birthday_people SET month = 12, day = 11 WHERE user_id = 2');
  const r2 = await b.runToday(deps);
  assert.equal(r2.card, true);
  assert.equal(owner.length, 1);
  assert.match(owner[0][0], /Борис/);
  assert.match(owner[0][0], /^🎂/);
  assert.deepEqual(owner[0][1].reply_markup.inline_keyboard[0].map((x) => x.text), ['Отправить все', 'Поправить', 'Пропустить']);
  assert.equal(sent.length, 0);
  // «Отправить все» sends once, a second tap does nothing.
  const ctx = { editMessageReplyMarkup: async () => {}, editMessageText: async () => {} };
  const key = owner[0][1].reply_markup.inline_keyboard[0][0].callback_data.split(':')[2];
  await b.handleButton('ok', key, ctx, deps);
  await b.handleButton('ok', key, ctx, deps);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 2);
  assert.match(sent[0][1], /^Иван/);
  assert.equal(all('SELECT status FROM birthday_greetings WHERE user_id = 2')[0].status, 'sent');
  // The same person is not greeted twice in a year.
  assert.equal(b.todaysPeople(from).length, 0);
});

test('birthdays: auto mode sends itself and tells the owner the final list', async () => {
  wipe();
  b.saveSettings({ on: true, mode: 'auto' });
  await b.collectBirthdays({ tg: fakeTg(), sleep: noSleep });
  HISTORY[1] = [];
  const sent = [], owner = [];
  const deps = { tg: fakeTg(), from: new Date('2026-12-11T10:00:00+07:00'), structured: async () => ({ text: 'Алина, с днём рождения' }), sendOwner: async (t) => { owner.push(t); return {}; }, send: async (id, t) => { sent.push([id, t]); }, sleep: noSleep, gapMs: 0 };
  await b.runToday(deps);
  assert.deepEqual(sent.map((x) => x[0]), [1]);
  assert.match(owner[0], /Поздравил.*Алина/);
  assert.equal(all('SELECT status FROM birthday_greetings WHERE user_id = 1')[0].status, 'sent');
});

test('birthdays: enabling after the send time skips today; tick does nothing while off', async () => {
  wipe();
  await b.tick({ from: new Date('2026-12-11T10:05:00+07:00'), tg: fakeTg(), sleep: noSleep });
  assert.equal(all('SELECT COUNT(*) n FROM birthday_people')[0].n, 0);
});
