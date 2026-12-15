import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createStore } from '../src/store.js';

export const BOT_TOKEN = '123456:TEST-token';
export const OWNER = 1000;

export function setup(env = {}) {
  const config = loadConfig({
    BOT_TOKEN, OWNER_IDS: String(OWNER), TRIBUTE_API_KEY: 'tribute-key', PUBLIC_URL: 'https://school.example.com',
    TRIBUTE_PAY_URL: 'https://t.me/tribute/app?startapp=sABC', ...env,
  });
  const clock = { t: Date.parse('2026-12-06T12:00:00Z') };
  const store = createStore(openDb(':memory:'), () => clock.t);
  return { config, store, clock };
}

/** Two rubrics, a free post (older) and a paid one (newer). */
export function seedPosts(store) {
  store.upsertRubric({ slug: 'about', title: 'О школе', emoji: '👋', position: 2 });
  store.upsertRubric({ slug: 'money', title: 'Заработок', emoji: '💰', position: 1 });
  const free = store.upsertPost({ slug: 'about/intro', rubric: 'about', title: 'Как устроена школа', html: '<p>Привет</p>', text: 'Привет', free: true, source: 'file', createdAt: Date.parse('2026-12-01T10:00:00Z') });
  const paid = store.upsertPost({ slug: 'money/clients', rubric: 'money', title: 'Первые клиенты', html: '<p>Ищем клиентов через нейросети</p>', text: 'Ищем клиентов через нейросети', source: 'file', createdAt: Date.parse('2026-12-05T10:00:00Z') });
  return { free, paid };
}

export const webhook = (name, payload) => JSON.stringify({ name, created_at: '2026-12-06T12:00:00Z', sent_at: '2026-12-06T12:00:00Z', payload });

export const subPayload = (over = {}) => ({
  subscription_name: 'AI-школа', subscription_id: 77, period_id: 1, period: 'monthly', type: 'regular',
  price: 200000, amount: 180000, currency: 'rub', user_id: 1, trb_user_id: 'T-1', telegram_user_id: 555,
  channel_id: 1, channel_name: 'school', expires_at: '2027-01-06T12:00:00Z', ...over,
});
