// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import net from 'node:net';
import { ROOT, ENV_FILE, isHttpEndpoint } from './env.js';
import { PROVIDERS } from './models.js';
import { collectLiterals, registerEnvSecrets, registerSecretLiterals, SECRET_LITERALS } from './secrets.js';

export { ROOT, SECRET_LITERALS };
// Slow routes (servers in Russia from Singapore) took longer than Node's 250 ms per address family
// and every fetch to them failed with ETIMEDOUT: give each attempt 3 s.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);

// Validate effective startup settings before touching the data dir or starting any services.
export function validateConfigEnv(values) {
  const get = (key) => String(values[key] ?? '').trim();
  const errors = [];
  const oneOf = (key, options, fold = false) => {
    const v = get(key);
    if (v && !options.includes(fold ? v.toLowerCase() : v)) errors.push(`${key}: допустимо ${options.join(', ')}`);
  };
  const int = (key, min, max = Number.MAX_SAFE_INTEGER) => {
    if (values[key] === undefined) return;
    const v = get(key);
    const n = Number(v);
    if (!/^-?\d+$/.test(v) || !Number.isSafeInteger(n) || n < min || n > max) {
      errors.push(`${key}: нужно целое число от ${min} до ${max}`);
    }
  };
  const url = (key, off = []) => {
    const v = get(key);
    if (!v || off.includes(v.toLowerCase())) return;
    if (!isHttpEndpoint(v)) errors.push(`${key}: нужен адрес http:// или https:// без логина и пароля`);
  };
  oneOf('CHANNEL', ['telegram', 'max'], true);
  oneOf('TUNNEL', ['cloudflared', 'off']);
  oneOf('MF_MODE', ['server', 'computer', 'both']);
  oneOf('MAINFRAME_BOT_ENGINE', ['gpt', 'claude']);
  oneOf('PULT_CHAT_ENGINE', ['gpt', 'claude']);
  oneOf('MODEL_PROVIDER', Object.keys(PROVIDERS));
  oneOf('PERMISSION_MODE', ['default', 'acceptEdits', 'bypassPermissions', 'plan', 'dontAsk', 'auto']);
  oneOf('DEPLOY_GUARD', ['block', 'warn', 'off'], true);
  oneOf('MAIL_AUTH', ['password', 'google']);
  // PORT=0 is supported for an ephemeral local listener, e.g. release smoke tests.
  int('PORT', 0, 65535);
  int('TG_MCP_PORT', 1, 65535);
  int('MAC_SSH_PORT', 1, 65535);
  int('MF_PORT_SHIFT', -2221, 65535 - 8803);
  int('SESSION_MAX_TOKENS', 1);
  int('SESSION_SOFT_TOKENS', 0);
  const gap = get('SESSION_GAP_HOURS');
  if (values.SESSION_GAP_HOURS !== undefined && (!/^\d+(?:\.\d+)?$/.test(gap) || !Number.isFinite(Number(gap)) || Number(gap) <= 0)) {
    errors.push('SESSION_GAP_HOURS: нужно положительное число часов');
  }
  const host = get('HOST');
  if (values.HOST !== undefined && !net.isIP(host) && !/^[a-z0-9][a-z0-9.-]*$/i.test(host)) {
    errors.push('HOST: нужен IPv4, IPv6 или имя хоста');
  }
  for (const key of ['PUBLIC_URL', 'TG_MCP_URL', 'MODEL_BASE_URL', 'TELEGRAM_API_ROOT', 'MAX_API_URL']) url(key);
  for (const provider of Object.keys(PROVIDERS)) url(`MODEL_BASE_${provider.toUpperCase()}`);
  url('WHISPER_URL', ['off', 'none', '0']);
  url('HEARTBEAT_URL');
  if (get('OWNER_TZ')) {
    try { assertOwnerTimezone(get('OWNER_TZ')); } catch (e) { errors.push(`OWNER_TZ: ${e.message}`); }
  }
  for (const [key, flags] of [['DEPLOY_TRUSTED_RE', 'i'], ['DEPLOY_ASK_RE', 'i'], ['KEEP_ASK_RE', 'iu']]) {
    const v = get(key);
    if (v) try { new RegExp(v, flags); } catch { errors.push(`${key}: неверное регулярное выражение`); }
  }
  if (errors.length) throw new Error(`Проверь настройки .env:\n- ${errors.join('\n- ')}`);
}

export function assertOwnerTimezone(tz) {
  try {
    if (typeof tz !== 'string' || /^[+-]/.test(tz)) throw new Error();
    new Intl.DateTimeFormat('en', { timeZone: tz });
  } catch { throw new Error('Нужен часовой пояс вида Europe/Moscow'); }
}

const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
try { process.loadEnvFile(ENV_FILE); } catch (e) { if (e.code !== 'ENOENT') throw e; }
validateConfigEnv(process.env);
// Mask both env sources: explicitly inherited values can override values in the configuration file.
const expandHome = (p) => (p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);
const env = (k, d = '') => (process.env[k] ?? d).toString().trim();
const mcpFile = path.resolve(ROOT, expandHome(env('MCP_CONFIG', 'mcp.json')));
registerEnvSecrets(process.env);
registerSecretLiterals(...collectLiterals({ envText: readText(ENV_FILE), mcpText: readText(mcpFile) }));
// An empty token in .env must not shadow the normal `claude auth login` credentials.
if (!process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) delete process.env.CLAUDE_CODE_OAUTH_TOKEN;

const flag = (k, d = false) => {
  const v = env(k, d ? '1' : '0').toLowerCase();
  return ['1', 'true', 'yes', 'on'].includes(v);
};
export const DATA_DIR = path.resolve(ROOT, expandHome(env('DATA_DIR', 'data')));
fs.mkdirSync(path.join(DATA_DIR, 'logs'), { recursive: true });

function secret(name, bytes = 18) {
  const file = path.join(DATA_DIR, `${name}.secret`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const value = crypto.randomBytes(bytes).toString('base64url');
  fs.writeFileSync(file, value, { mode: 0o600 });
  return value;
}

export const config = {
  botChatEngine: env('MAINFRAME_BOT_ENGINE', 'gpt'),
  pultChatEngine: env('PULT_CHAT_ENGINE', 'gpt'),
  host: env('HOST', '127.0.0.1'),
  port: Number(env('PORT', '7777')),
  dashboardToken: env('DASHBOARD_TOKEN') || secret('dashboard-token'),
  pairingCode: secret('pairing-code', 6),

  botToken: env('BOT_TOKEN'),
  // Where the owner talks to the assistant: telegram (BOT_TOKEN) or max (MAX_TOKEN, src/max.js).
  channel: (env('CHANNEL') || (env('MAX_TOKEN') && !env('BOT_TOKEN') ? 'max' : 'telegram')).toLowerCase(),
  ownerTgId: env('OWNER_TG_ID'),
  publicUrl: env('PUBLIC_URL'),
  tunnel: env('TUNNEL', 'cloudflared'),

  dispatchModel: env('DISPATCH_MODEL', 'haiku'),
  workModel: env('WORK_MODEL'),
  // Short replies and simple questions from the owner go to the fast model; MODEL_ROUTING=0 turns it off.
  fastModel: env('FAST_MODEL', 'claude-sonnet-5-5'),
  modelRouting: flag('MODEL_ROUTING', true),
  // Mac/browser MCP servers and claude.ai connectors load only when the request needs them; TOOL_ROUTING=0 loads all.
  toolRouting: flag('TOOL_ROUTING', true),
  // A live chat starts a fresh session (with a short handoff from the old one) after a long pause
  // or once the context grows big. SESSION_ROTATE=0 keeps one session forever.
  sessionRotate: flag('SESSION_ROTATE', true),
  sessionGapHours: Number(env('SESSION_GAP_HOURS', '3')),
  sessionMaxTokens: Number(env('SESSION_MAX_TOKENS', '80000')),
  // Without automatic rotation: once a finished answer's conversation is bigger than this, one line
  // at its end suggests /new (once per conversation). 0 turns the hint off.
  sessionSoftTokens: Number(env('SESSION_SOFT_TOKENS', '250000')),
  permissionMode: env('PERMISSION_MODE') || 'bypassPermissions',
  autoForward: flag('AUTO_FORWARD'),

  workspaceDir: path.resolve(expandHome(env('WORKSPACE_DIR', path.join(os.homedir(), 'Assistant')))),
  kbDir: path.resolve(ROOT, expandHome(env('KB_DIR', 'kb'))),
  mcpFile,

  tg: {
    apiId: env('TELEGRAM_API_ID'),
    apiHash: env('TELEGRAM_API_HASH'),
    session: env('TELEGRAM_SESSION_STRING'),
    autostart: flag('TG_MCP_AUTOSTART', true),
    dir: path.resolve(ROOT, expandHome(env('TG_MCP_DIR', 'vendor/telegram-mcp'))),
    port: Number(env('TG_MCP_PORT', '8765')),
    feedFile: path.join(DATA_DIR, 'tg-feed.jsonl'),
  },
};
registerSecretLiterals(config.dashboardToken, config.pairingCode);
// Server mode: projects outside SERVER_DIRS live on the owner's Mac and run there through MAC_RUNNER
// (scripts/mac-claude.sh over the SSH tunnel). Empty on the Mac itself: everything is local.
config.macRunner = env('MAC_RUNNER');
// Settings read once at start (they used to be read from process.env in each module).
config.telegramApiRoot = (env('TELEGRAM_API_ROOT') || 'https://api.telegram.org').replace(/\/$/, '');
config.telegramApiCustom = Boolean(env('TELEGRAM_API_ROOT'));
config.maxApiUrl = (env('MAX_API_URL') || 'https://platform-api2.max.ru').replace(/\/$/, '');
config.macSshPort = Number(env('MAC_SSH_PORT', '2222'));
config.portShift = Number(env('MF_PORT_SHIFT')) || 0;
config.memoryDirName = env('MEMORY_DIR_NAME') || 'Память';
config.fastProjects = env('FAST_PROJECTS').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
config.heartbeatUrl = env('HEARTBEAT_URL');
// Meaning search with the local embedding model (src/semantic.js). SEMANTIC=0 leaves word search only.
config.semantic = flag('SEMANTIC', true);
config.logMaxBytes = (Number(env('LOG_MAX_MB')) || 10) * 1048576;
config.serverDirs = env('SERVER_DIRS').split(',').map((d) => d.trim()).filter(Boolean);
// LinkedIn app (self-serve products): see src/linkedin.js.
config.linkedin = { clientId: env('LINKEDIN_CLIENT_ID'), clientSecret: env('LINKEDIN_CLIENT_SECRET') };
// Threads: comments under the owner's posts in Входящие (src/threads.js).
config.threads = { token: env('THREADS_ACCESS_TOKEN') };
// Главная пульта: соцсети владельца напрямую (src/social.js). Telegram-канал (ник без @) через Bot API,
// Instagram по токену Instagram Login (IG_ACCESS_TOKEN), Threads по THREADS_ACCESS_TOKEN, YouTube (id канала
// или @ник) по публичной странице.
config.social = {
  channel: env('SOCIAL_TG_CHANNEL').replace(/^@/, ''),
  youtube: env('SOCIAL_YOUTUBE'),
};
config.instagram = { token: env('IG_ACCESS_TOKEN') };
// Запасной источник цифр соцсетей: REST API Metricool (тариф Advanced), если токен когда-нибудь появится.
config.metricool = { token: env('METRICOOL_TOKEN'), userId: env('METRICOOL_USER_ID'), blogId: env('METRICOOL_BLOG_ID') };
// Composio из кода (src/composio.js): Главная берёт через него Meta Ads (META_ADS_ACCOUNT act_…, без него первый
// кабинет), и YouTube Analytics.
config.composio = { key: env('COMPOSIO_API_KEY'), metaAds: env('META_ADS_ACCOUNT') };
// Who the mainframe works for, and what their posts lead to. Everything personal lives here and
// in the memory folder, not in the code.
// Main currency for totals in «Финансы» and the money widget (ISO code), and the owner's time zone.
config.currency = env('CURRENCY', 'RUB').toUpperCase();
// The assistant's name people see: bot name, greeting, the remote's title and icon caption.
config.assistantName = env('ASSISTANT_NAME', 'Некит');
// OWNER_TZ moves the whole process to that zone: schedules, «today», day cards.
if (env('OWNER_TZ')) process.env.TZ = env('OWNER_TZ');
config.timezone = env('OWNER_TZ') || env('TZ') || Intl.DateTimeFormat().resolvedOptions().timeZone;
config.owner = {
  name: env('OWNER_NAME', 'владелец'),
  about: env('OWNER_ABOUT'),
  siteUrl: env('OFFER_URL').replace(/\/?$/, '/').replace(/^\/$/, ''),
  offerCta: env('OFFER_CTA', 'ссылка на мой продукт'),
  // Kai 4.12.2026: posts lead to the page whose form lands in the CRM (POST_URL); ads and the course keep OFFER_URL.
  postUrl: (env('POST_URL') || env('OFFER_URL')).replace(/\/?$/, '/').replace(/^\/$/, ''),
  postCta: env('POST_CTA') || env('OFFER_CTA', 'ссылка на мой продукт'),
  // The owner's Telegram @username: work groups pass on messages that mention it.
  username: env('OWNER_TG_USERNAME').replace(/^@/, ''),
};
// Apple Mail (all accounts added in Mail, Gmail included) into the inbox; MAIL=off disables.
// Mail is checked at fixed local times, not polled (Kai 7.12.2026: morning and evening). MAIL_TIMES=09:00,19:00
const mailTimes = env('MAIL_TIMES', '09:00,19:00').split(',').map((t) => /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(t)).filter(Boolean)
  .map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
config.mail = { enabled: !['off', '0', 'no', 'false'].includes(env('MAIL', 'on').toLowerCase()), times: [...new Set(mailTimes.length ? mailTimes : ['09:00', '19:00'])].sort() };
// Local whisper.cpp server for voice messages; WHISPER_URL=off disables transcription.
config.whisper = {
  url: ['off', 'none', '0'].includes(env('WHISPER_URL').toLowerCase()) ? '' : env('WHISPER_URL', 'http://127.0.0.1:8178').replace(/\/+$/, ''),
  language: env('WHISPER_LANGUAGE'),
};
// The subscription hit its limit: the run waits for the reset and continues by itself (LIMIT_RESUME=0: just fail).
// Payment or login broken: after BREAKER_FAILS errors in a row background work pauses, a cheap check
// runs every BREAKER_PROBE_MIN minutes until Claude answers again.
config.limitResume = flag('LIMIT_RESUME', true);
config.breakerFails = Math.max(1, Number(env('BREAKER_FAILS', '2')) || 2);
config.breakerProbeMin = Math.max(5, Number(env('BREAKER_PROBE_MIN', '15')) || 15);
// git push to main/master, vercel --prod and the like: block (default), warn, or off. Allowed when this
// run passed its tests and the owner's last message agreed to the release.
config.deployGuard = ['block', 'warn', 'off'].includes(env('DEPLOY_GUARD', 'block').toLowerCase()) ? env('DEPLOY_GUARD', 'block').toLowerCase() : 'block';
// Projects where the owner allowed releases without asking each time (a regex matched against the run's
// folder and the push command, e.g. DEPLOY_TRUSTED_RE=my-site). Tests are still required there.
config.deployTrusted = (() => { const v = env('DEPLOY_TRUSTED_RE', ''); try { return v ? new RegExp(v, 'i') : null; } catch { return null; } })();
// Where a release still needs the owner's «да»: someone else's product (a regex matched against the run's
// folder, the push command and the answer, e.g. DEPLOY_ASK_RE=client-site|clientname). Empty: nowhere.
config.deployAsk = (() => { const v = env('DEPLOY_ASK_RE', ''); try { return v ? new RegExp(v, 'i') : null; } catch { return null; } })();
// How the prompt names those products (DEPLOY_ASK_NOTE=прод клиента X) and the owner's own sites,
// released without asking once the tests pass (OWNER_SITES=my-site.com, my-bot).
config.deployAskNote = env('DEPLOY_ASK_NOTE');
config.ownerSites = env('OWNER_SITES');
// Extra words that keep a question at the end of an answer (a person's name, say): KEEP_ASK_RE.
config.keepAsk = (() => { const v = env('KEEP_ASK_RE', ''); try { return v ? new RegExp(v, 'iu') : null; } catch { return null; } })();
// An answer that ends asking for a «да» the owner gave in advance goes on by itself (AUTO_CONTINUE=0: off).
config.autoContinue = env('AUTO_CONTINUE', '1') !== '0';
// Agents whose questions are real questions to the owner, never answered for him (Kai 6.12.2026: Глеб asks for the
// marketing goal and budget). Comma-separated project names.
config.autoContinueSkip = env('AUTO_CONTINUE_SKIP', 'Руководитель маркетинга,CRM-маркетинг,Привлечение').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
// The first answer waits this long while background work goes on (at least 3 s).
config.earlyAnswerMs = (() => { const v = Number(env('EARLY_ANSWER_SEC', '60')); return Math.max(3, Number.isFinite(v) ? v : 60) * 1000; })();
// Work log («что сделано»): its tail goes in front of requests; WORK_LOG_AUTO=0 stops filling it from run results.
config.workLog = { inject: flag('WORK_LOG_INJECT', true), auto: flag('WORK_LOG_AUTO', true), days: Number(env('WORK_LOG_DAYS', '7')) || 7, max: Number(env('WORK_LOG_MAX_CHARS', '1500')) || 1500 };
// The computer's bridges (local http MCP servers from mcp.json): checked only when a session needs the Mac;
// BRIDGE_SKIP_DOWN=0 still offers the ones that did not answer.
config.bridges = { skipDown: flag('BRIDGE_SKIP_DOWN', true) };
// claude.ai connectors or other MCP servers never to connect (exact names, comma separated),
// e.g. MCP_DENY=claude.ai Old connector
config.mcpDeny = env('MCP_DENY').split(',').map((s) => s.trim()).filter(Boolean);
// claude.ai connectors always on for these project ids (comma separated), not only when named.
config.connectorProjects = env('CONNECTOR_PROJECTS').split(',').map((s) => Number(s.trim())).filter(Boolean);
// Sends the mainframe does itself (mail «Отправить», inbox reply, post «Сейчас»): wait this many seconds
// with an «Отменить» button first (0: send at once). The same text to the same place goes once a day.
config.sendUndoSec = Math.max(0, Number(env('SEND_UNDO_SEC', '15')) || 0);
// Nightly memory cleanup («сон») in the default project: cron in the owner's time zone, MEMORY_SLEEP=0 off.
config.memorySleep = { on: flag('MEMORY_SLEEP', true), cron: env('MEMORY_SLEEP_CRON', '30 3 * * *'), keep: Number(env('MEMORY_BACKUP_KEEP', '14')) || 14 };
config.tg.url = env('TG_MCP_URL', `http://127.0.0.1:${config.tg.port}/mcp`);
config.tg.enabled = Boolean(config.tg.apiId && config.tg.apiHash && config.tg.session) || Boolean(env('TG_MCP_URL'));

// The server's own time zone (the installer sets it to the owner's): shift for "local" dates.
export const LOCAL_OFFSET = () => -new Date().getTimezoneOffset() * 60000;
