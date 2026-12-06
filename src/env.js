// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { registerEnvSecrets } from './secrets.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ENV_FILE = path.join(ROOT, '.env');

export function isHttpEndpoint(value) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch { return false; }
}

function assignment(key, value) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error('Недопустимое имя переменной .env');
  if (typeof value !== 'string' || /[\0\r\n]/.test(value)) throw new Error(`${key}: нужно однострочное значение .env`);
  // Keep simple values readable by the install scripts. For other values, let Node's dotenv
  // parser verify the representation; it does not support escaping a matching quote.
  const forms = /^[\w./:@,+%~=-]*$/.test(value) ? [value] : [`'${value}'`, `"${value}"`, '`' + value + '`', value];
  for (const form of forms) {
    const line = `${key}=${form}`;
    if (parseEnv(line)[key] === value) return line;
  }
  throw new Error(`${key}: значение нельзя безопасно записать в .env`);
}

function patchEnv(original, entries) {
  const pending = new Map(entries.map(([key, value]) => [key, assignment(key, value)]));
  const originalKeys = new Set(pending.keys());
  const lines = original.match(/[^\n]*\n|[^\n]+$/g) || [];
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const updated = [];
  for (let i = 0; i < lines.length; i++) {
    const start = i;
    const line = lines[i];
    // Skip comments and recognize optional export and whitespace. Existing quoted values may
    // span multiple lines; never mistake a line inside one for another assignment.
    const m = /^[ \t]*([^#=\r\n]+?)\s*=[ \t]*/.exec(line);
    if (!m) { updated.push(line); continue; }
    const key = m[1].trim().replace(/^export +/, '');
    const suffix = line.slice(m[0].length);
    let tail = suffix;
    const quote = suffix[0];
    if (quote === "'" || quote === '"' || quote === '`') {
      let found = suffix.indexOf(quote, 1);
      if (found >= 0) tail = suffix.slice(found + 1);
      else for (let j = i + 1; j < lines.length; j++) {
        found = lines[j].indexOf(quote);
        if (found >= 0) { i = j; tail = lines[j].slice(found + 1); break; }
      }
    }
    if (!originalKeys.has(key)) { updated.push(...lines.slice(start, i + 1)); continue; }
    const comment = tail.includes('#') ? tail.slice(tail.indexOf('#')).trimEnd() : '';
    if (pending.has(key)) updated.push(pending.get(key) + (comment ? ` ${comment}` : '') + newline);
    else if (comment) updated.push(comment + newline);
    pending.delete(key); // Drop active duplicates so both Node and simple single-line readers agree.
  }
  let text = updated.join('');
  if (pending.size) {
    if (text && !text.endsWith('\n')) text += newline;
    text += [...pending.values()].join(newline) + newline;
  }
  // The native parser is authoritative even for hand-edited files with unusual formatting.
  // Refuse a change rather than silently misreading any other setting.
  const expected = { ...parseEnv(original), ...Object.fromEntries(entries) };
  const actual = parseEnv(text);
  if (Object.keys(expected).length !== Object.keys(actual).length ||
      Object.entries(expected).some(([k, v]) => !Object.hasOwn(actual, k) || actual[k] !== v)) {
    throw new Error('Не удалось обновить .env без изменения остальных настроек; проверь формат файла');
  }
  return text;
}

// All app writes are synchronous: the read/modify/replace cannot interleave with another
// request in this process. Rename in the same directory gives readers either the old or new file.
export function writeEnv(pairs, { file = ENV_FILE, targetEnv = process.env } = {}) {
  const entries = Object.entries(pairs);
  if (!entries.length) return;
  let original = '';
  try {
    if (!fs.lstatSync(file).isFile()) throw new Error('.env должен быть обычным файлом, не ссылкой');
    original = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const text = patchEnv(original, entries);
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  let fd;
  let owned = false;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    owned = true;
    fs.fchmodSync(fd, 0o600);
    fs.writeFileSync(fd, text, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmp, file);
    owned = false;
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* preserve the original error */ } }
    if (owned) { try { fs.unlinkSync(tmp); } catch { /* preserve the original error */ } }
  }
  registerEnvSecrets(pairs);
  for (const [key, value] of entries) targetEnv[key] = value;
}
