// Settings come from the environment (.env next to package.json, loaded by Node's --env-file
// in the systemd unit). Everything except the bot token has a sane default, so tests and a
// first run work without a full setup.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const list = (value) => String(value || '').split(/[\s,]+/).filter(Boolean);
const int = (value, fallback) => {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
};

/** @param {NodeJS.ProcessEnv} env */
export function loadConfig(env = process.env) {
  const dataDir = path.resolve(ROOT, env.DATA_DIR || 'data');
  return {
    botToken: env.BOT_TOKEN || '',
    ownerIds: list(env.OWNER_IDS).map(Number).filter(Number.isSafeInteger),
    host: env.HOST || '127.0.0.1',
    port: int(env.PORT, 7790),
    publicUrl: (env.PUBLIC_URL || '').replace(/\/+$/, ''),
    dataDir,
    dbPath: path.join(dataDir, 'school.db'),
    contentDir: path.resolve(ROOT, env.CONTENT_DIR || 'content'),
    school: {
      name: env.SCHOOL_NAME || 'AI-школа Kai',
      price: env.PRICE_TEXT || '2000 ₽ в месяц',
      payUrl: env.TRIBUTE_PAY_URL || '',
      channelUrl: env.CHANNEL_URL || '',
    },
    tribute: {
      apiKey: env.TRIBUTE_API_KEY || '',
      apiBase: (env.TRIBUTE_API_BASE || 'https://tribute.tg/api/v1').replace(/\/+$/, ''),
      // Several subscriptions on one Tribute account: only these grant access to the school.
      subscriptionIds: list(env.TRIBUTE_SUBSCRIPTION_IDS).map(Number).filter(Number.isSafeInteger),
    },
    curator: {
      // claude: the server's Claude login (the mainframe's), api: ANTHROPIC_API_KEY, off. Empty: api if a key is set.
      engine: env.CURATOR_ENGINE || '',
      apiKey: env.ANTHROPIC_API_KEY || '',
      model: env.CURATOR_MODEL || 'claude-opus-5-5',
      effort: env.CURATOR_EFFORT || 'low',
      dailyLimit: int(env.CURATOR_DAILY_LIMIT, 40),
      historyTurns: int(env.CURATOR_HISTORY, 6),
    },
  };
}

/** @typedef {ReturnType<typeof loadConfig>} Config */
