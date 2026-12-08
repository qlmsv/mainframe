// @ts-check
// Режим СДВГ (Kai 8.12.2026): правила скилла i-have-adhd (vendor/i-have-adhd/SKILL.md, MIT) идут
// в системный промпт каждой сессии с владельцем. Ответ начинается с действия, шаги нумерованы,
// без вступлений и прощаний. Включается и выключается в пульте (Система); по умолчанию включён.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { kvGet, kvSet } from './db.js';

const SKILL = path.join(ROOT, 'vendor', 'i-have-adhd', 'SKILL.md');

/** Тело SKILL.md без YAML-шапки; пустая строка, если файла нет. */
export function skillBody(file = SKILL) {
  try {
    return fs.readFileSync(file, 'utf8')
      .replace(/^---[^\S\r\n]*\r?\n[\s\S]*?\r?\n---[^\S\r\n]*(?:\r?\n|$)/, '')
      .trim();
  } catch {
    return '';
  }
}

const BODY = skillBody();

export const adhdOn = () => kvGet('adhd_mode', true) !== false;

export function adhdState() {
  return { on: adhdOn(), ready: Boolean(BODY) };
}

/** @param {boolean} on */
export function setAdhd(on) {
  kvSet('adhd_mode', Boolean(on));
  return adhdState();
}

/** Добавка к системному промпту или '' (режим выключен или файла нет). */
export function adhdPrompt() {
  if (!BODY || !adhdOn()) return '';
  return `Режим СДВГ включён владельцем в пульте. Ответы владельцу строй по правилам скилла i-have-adhd ниже. Пиши по-русски; общие правила мейнфрейма выше (формат Telegram, кнопки, когда спрашивать «да») важнее этого скилла, форма ответа остаётся по скиллу. Тексты для других людей (посты, письма, сообщения клиентам) пишутся по своим правилам, не по этому скиллу. «Выключи режим СДВГ» или «stop adhd mode» от владельца выключает его до конца разговора; насовсем он выключается в пульте, раздел Система.\n\n${BODY}`;
}
