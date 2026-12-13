// HTTP API: model provider and connections (mode, bridge, mail, Google). Split out of web.js (6.12.2026).
import { isLocal } from '../web-auth.js';
import { config } from '../config.js';
import { modelState, saveModelSettings, testModel } from '../models.js';
import * as modes from '../modes.js';
import * as mailbox from '../mailbox.js';
import * as google from '../google.js';
import { route } from '../router.js';
import * as gpt from '../gpt.js';
import { setAdhd } from '../adhd.js';
import * as birthdays from '../birthdays.js';

// Model provider (src/models.js): the key is written to .env and never sent back.
route('GET', '/api/model', () => modelState());
route('POST', '/api/model', ({ body }) => saveModelSettings({ provider: body.provider, key: body.key, baseUrl: body.baseUrl, main: body.main, fast: body.fast }));
route('POST', '/api/model/test', ({ body }) => testModel({ provider: body.provider, key: body.key, baseUrl: body.baseUrl, main: body.main, fast: body.fast }));

// GPT по подписке ChatGPT (src/gpt.js): вход по одноразовому коду, выход, статус.
route('GET', '/api/gpt', () => gpt.refreshStatus());
route('POST', '/api/gpt/login', () => gpt.startLogin());
route('POST', '/api/gpt/logout', () => gpt.logout());

// Режим СДВГ (src/adhd.js): правила скилла i-have-adhd в ответах владельцу.
route('POST', '/api/adhd', ({ body }) => setAdhd(body.on === true));

// ---------- where it works, the computer bridge, mail and Google (any model) ----------
export const baseUrl = (req) => config.publicUrl || `${isLocal(req) ? 'http' : 'https'}://${req.headers.host}`;
export function connectState() {
  const m = mailbox.mailboxState();
  return { ...modes.modeState(), mail: m, mailPreset: mailbox.presetFor(m.address), google: google.googleState() };
}
// Opening the page is the only time the bridge ports are checked outside a session that needs the Mac.
export async function connectStateFresh() {
  await modes.checkBridge();
  return connectState();
}
export async function saveMail(body) {
  const t = await mailbox.testMailbox(body);
  if (!t.ok) throw new Error(`Почта не подключилась: ${t.error}`);
  mailbox.saveMailbox(body);
  return { ...connectState(), test: t };
}
route('GET', '/api/connect', () => connectStateFresh());
route('POST', '/api/connect/mode', ({ body }) => { modes.saveMode(body.mode); return connectState(); });
route('POST', '/api/connect/bridge', ({ req }) => modes.bridgeCommands(baseUrl(req)));
route('POST', '/api/connect/mail', ({ body }) => saveMail(body));
route('POST', '/api/connect/mail/preset', ({ body }) => ({ preset: mailbox.presetFor(body.address) }));
route('POST', '/api/connect/mail/forget', () => { mailbox.forgetMailbox(); return connectState(); });
route('POST', '/api/connect/google/client', ({ body }) => { google.saveGoogleClient(body); return connectState(); });
route('POST', '/api/connect/google/start', ({ body }) => google.googleStart(body));
route('POST', '/api/connect/google/finish', async ({ body }) => { await google.googleFinish(body); return connectState(); });
route('POST', '/api/connect/google/forget', () => { google.googleForget(); return connectState(); });

// Поздравления с днём рождения (src/birthdays.js): настройки, исключения, ближайшие даты.
route('GET', '/api/birthdays', () => birthdays.birthdaysState());
route('POST', '/api/birthdays', ({ body }) => { birthdays.saveSettings({ on: body.on, mode: body.mode, time: body.time }); return birthdays.birthdaysState(); });
route('POST', '/api/birthdays/exclude', ({ body }) => { birthdays.addExclusion(body.q); return birthdays.birthdaysState(); });
route('DELETE', '/api/birthdays/exclude/:id', ({ p }) => { birthdays.removeExclusion(p.id); return birthdays.birthdaysState(); });
