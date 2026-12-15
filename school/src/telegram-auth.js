// Mini App sign-in: Telegram passes initData to the page, the page sends it back with each API
// call, and the server checks its hash with the bot token.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
import crypto from 'node:crypto';

/**
 * @param {string} initData raw query string from Telegram.WebApp.initData
 * @param {string} botToken
 * @param {{ maxAgeSec?: number, now?: number }} [options]
 * @returns {{ id: number, username?: string, first_name?: string } | null}
 */
export function verifyInitData(initData, botToken, { maxAgeSec = 7 * 24 * 3600, now = Date.now() } = {}) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return null;
  params.delete('hash');
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = crypto.createHmac('sha256', secret).update(check).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null;

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || now / 1000 - authDate > maxAgeSec) return null;
  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!user || !Number.isSafeInteger(user.id)) return null;
    return { id: user.id, username: user.username, first_name: user.first_name };
  } catch {
    return null;
  }
}

/** Test helper and reference: builds initData the way Telegram does. */
export function signInitData(fields, botToken) {
  const params = new URLSearchParams(fields);
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}
