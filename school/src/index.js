// Entry point: storage, posts from files, the bot, the HTTP server, hourly reminders.
import { loadConfig } from './config.js';
import { syncContent } from './content.js';
import { createCurator } from './curator.js';
import { pickEngine } from './engines.js';
import { openDb } from './db.js';
import { createServer } from './server.js';
import { createStore } from './store.js';
import { createBot } from './bot.js';

const log = (...args) => console.log(new Date().toISOString(), ...args);
const config = loadConfig();
if (!config.botToken) {
  console.error('BOT_TOKEN не задан: создай бота у @BotFather и впиши токен в .env');
  process.exit(1);
}

const db = openDb(config.dbPath);
const store = createStore(db);
const synced = syncContent(store, config.contentDir);
log(`content: ${synced.rubrics} rubrics, ${synced.posts} post files, ${synced.changed} updated, ${synced.removed} removed`);

const engine = pickEngine(config);
const curator = createCurator({ config, store, engine });
const school = createBot({ config, store, curator, log });
const server = createServer({
  config, store, log,
  curatorEnabled: curator.enabled,
  sendPostMedia: school.sendPostMedia,
  onPayment: school.onPayment,
});

server.listen(config.port, config.host, () => log(`http on ${config.host}:${config.port}, public ${config.publicUrl || '(PUBLIC_URL not set)'}`));
await school.setup().catch((e) => log('bot setup failed:', e?.description || e?.message));
school.bot.start({ drop_pending_updates: false, onStart: (me) => log(`bot @${me.username} polling`) })
  .catch((e) => { log('bot stopped:', e?.message || e); process.exit(1); });

const reminders = setInterval(() => school.remindEnding().catch((e) => log('reminders failed:', e?.message)), 60 * 60 * 1000);
log(`curator: ${engine ? engine.name : 'off'}`);
if (!config.tribute.apiKey) log('TRIBUTE_API_KEY not set: payments will not be accepted');

let stopping = false;
async function stop(signal) {
  if (stopping) return;
  stopping = true;
  log(`${signal}: stopping`);
  clearInterval(reminders);
  await school.bot.stop().catch(() => {});
  server.close();
  db.close();
  process.exit(0);
}
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));
