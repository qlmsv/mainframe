// Pult: Система.
import { D, running } from '../data.js';
import { esc, hm, isCmd, money, plural, txt, when } from '../format.js';
import { I } from '../icons.js';
import { btn, emptyBox, foldPanel, kc, kv, need, num, ph, skRows, tile } from '../parts.js';
import { S } from '../state.js';
import { appPanels, outboxPanel, sessionPanel } from './install.js';
import { chatOn } from './chat.js';

/* ================= Система ================= */
// Service states as words, never raw codes (not_configured, off…).
const ST_RU = { running:'работает', up:'работает', static:'работает', off:'выключен', down:'не работает', stopped:'остановлен', starting:'запускается', connecting:'подключается', error:'ошибка', not_configured:'не настроен', missing:'не настроен', unauthorized:'нет доступа', conflict:'запущен в другом месте' };
const stRu = (v) => ST_RU[v] || String(v || '').replace(/_/g, ' ');
export function lampsList(st) {
  const L = [];
  if (st.gpt?.webChat || st.gpt?.botChat) L.push([st.gpt.connected ? 'ok' : 'bad', 'GPT-чат', st.gpt.connected ? 'подключён' : 'нужно подключить']);
  const lim = st.claude?.limitUntil && st.claude.limitUntil > Date.now();
  L.push([st.authError ? 'bad' : lim || st.claude?.breaker ? 'wait' : 'ok', 'Claude (фоновые задачи)', st.authError ? 'нет доступа' : lim ? `лимит до ${hm(st.claude.limitUntil)}` : st.claude?.breaker ? 'пауза после ошибки' : txt(st.model?.name) || 'работает']);
  if (st.paused) L.push(['wait', 'Автоматика', 'на паузе']);
  L.push([st.telegram?.client === 'connected' ? 'ok' : st.telegram?.enabled ? 'bad' : 'free', 'Telegram', esc(st.telegram?.account || st.telegram?.client || 'выключен')]);
  L.push([st.bot?.status === 'running' ? 'ok' : 'bad', 'Бот', st.bot?.username ? `@${esc(st.bot.username)}` : esc(stRu(st.bot?.status))]);
  if (st.mail) {
    const at = (st.mail.times || []).join(' и ');
    const ok = ['running', 'scheduled'].includes(st.mail.status);
    L.push([st.mail.error ? 'bad' : ok ? 'ok' : 'free', 'Почта', st.mail.error ? 'ошибка' : ok ? [st.mail.lastCheck ? `проверена ${when(st.mail.lastCheck)}` : '', at ? `проверка в ${esc(at)}` : ''].filter(Boolean).join(', ') : esc(stRu(st.mail.status))]);
  }
  // Голос не опрашивается (он на Mac): статус по последней расшифровке.
  const VOICE = { running:['ok', 'работает'], unchecked:['free', 'включён, проверится на первом голосовом'], down:['bad', 'не ответил'], error:['bad', 'ошибка'] };
  if (st.voice) { const [c, t] = VOICE[st.voice.status] || ['free', 'выключен']; L.push([c, 'Голос', st.voice.checkedAt && st.voice.status !== 'running' ? `${t}, ${when(st.voice.checkedAt)}` : t]); }
  const BR = { apple:'Почта и календарь Apple', computer:'Управление Mac', chrome:'Браузер', jev:'Подбор инструментов', cua:'Управление экраном' };
  for (const [k, b] of Object.entries(st.bridges || {})) L.push([b.up ? 'ok' : 'bad', BR[k] || txt(k), b.up ? `на связи${b.checkedAt ? `, проверен ${when(b.checkedAt)}` : ''}` : `нет связи${b.downSince ? ` с ${when(b.downSince)}` : ''}`]);
  if (st.tunnel) L.push([['static', 'running', 'up'].includes(st.tunnel.status) ? 'ok' : 'wait', 'Пульт из интернета', ['static', 'running', 'up'].includes(st.tunnel.status) ? 'открывается' : esc(stRu(st.tunnel.status))]);
  return L;
}
// The owner needs one answer: does everything work, and if not, what broke.
export function sysSummary(L) {
  const bad = L.filter((x) => x[0] === 'bad'), warn = L.filter((x) => x[0] === 'wait');
  const names = (xs) => xs.map((x) => x[1]).join(', ');
  const why = (xs) => xs.map((x) => `${x[1]}: ${x[2]}`).join(' · ');
  const on = L.filter((x) => x[0] === 'ok').length;
  const [k, h, p] = bad.length ? ['bad', `Сломалось: ${names(bad)}`, why(bad)]
    : warn.length ? ['wait', `Работает, но: ${names(warn)}`, why(warn)]
      : ['ok', 'Всё работает', `${on} ${plural(on, 'подключение', 'подключения', 'подключений')} на связи`];
  return `<section class="panel sys-sum ${k}" role="status"><i aria-hidden="true"></i><div><h2>${esc(h)}</h2><p>${p}</p></div></section>`;
}
export const LOG_K = { system:'система', run:'сессия', tool:'инструмент', cron:'расписание', telegram:'Telegram', error:'ошибка', mail:'почта' };
// GPT по подписке ChatGPT (src/gpt.js): обложки к постам, проверка постов, второе мнение в чатах.
// Вход по одноразовому коду: ссылка и код прямо здесь, Кай вводит код на сайте OpenAI.
export function gptPanel(st) {
  const g = st?.gpt || {};
  const channels = [g.webChat && 'пульт', g.botChat && 'Telegram'].filter(Boolean).join(' и ');
  const scope = channels ? `<p class="muted">GPT отвечает в чате: ${channels}. Доступны память, вложения и личные задачи. Внешние инструменты и фоновые процессы пока используют Claude.</p>` : '';
  const body = g.connected
    ? `<p class="muted">Подключён${g.via === 'chatgpt' ? ' через подписку ChatGPT' : g.via === 'apikey' ? ' по API-ключу (платно по токенам)' : ''}. Также рисует обложки и проверяет посты перед одобрением.</p><div class="h-acts">${btn('Отключить', 'x', 'data-gpt-logout')}</div>`
    : g.login ? `<ol class="gpt-steps"><li>Открой <a class="lnk" href="${esc(g.login.url)}" target="_blank" rel="noopener">${esc(g.login.url.replace(/^https:\/\//, ''))}</a> и войди в свой ChatGPT</li><li>Введи код <b class="num gpt-code">${esc(g.login.code)}</b> (действует 15 минут)</li></ol><p class="muted">Если ChatGPT пишет, что вход по коду выключен: в ChatGPT Настройки → Безопасность включи вход по коду для Codex и нажми «Подключить» ещё раз.</p>`
      : `<p class="muted">Обложки к постам, проверка постов и второе мнение в чатах через твою подписку ChatGPT, без API-ключа.${g.error ? ` ${esc(g.error)}` : ''}</p><div class="h-acts">${btn('Подключить', 'link', 'data-gpt-login', true)}</div>`;
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('ai', 12)}</span><div><h2>GPT</h2><div class="sub">${g.connected ? 'Подключён' : g.login ? 'Ждёт кода' : 'Не подключён'}</div></div></div>${scope}${body}</section>`;
}
// Режим СДВГ (src/adhd.js, скилл i-have-adhd): ответы начинаются с действия, шаги нумерованы, без вступлений.
export function adhdPanel(st) {
  const a = st?.adhd;
  if (!a) return '';
  const sw = `<div class="ps-prefs"><button class="ps-pref" type="button" role="switch" aria-checked="${a.on}" data-adhd="${a.on ? '0' : '1'}"><span>Ответы под СДВГ</span><i aria-hidden="true"></i></button></div>`;
  const note = a.ready ? 'Некит и агенты начинают с действия, нумеруют шаги, пишут, что готово и что дальше. Без вступлений и прощаний. Посты и письма людям не меняются.' : 'Файл правил не найден на сервере, режим не работает.';
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('ai', 12)}</span><div><h2>Режим СДВГ</h2><div class="sub">${a.on && a.ready ? 'Включён' : 'Выключен'} · <a class="lnk" href="https://github.com/ayghri/i-have-adhd" target="_blank" rel="noopener">i-have-adhd</a></div></div></div>${sw}<p class="muted">${note}</p></section>`;
}
// Чат с командой: новый вид (views/chat.js, беседы слева) или старая панель; пока Кай не одобрил новый, можно вернуться.
export function chatPanel() {
  const on = chatOn();
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('chat', 12)}</span><div><h2>Чат с командой</h2><div class="sub">${on ? 'Новый вид: беседы слева, ответ печатается, шаги под ответом' : 'Старый вид: панель справа'}</div></div></div><div class="ps-prefs"><button class="ps-pref" type="button" role="switch" aria-checked="${on}" data-chat-mode="${on ? 'old' : 'new'}"><span>Современный вид чата</span><i aria-hidden="true"></i></button></div></section>`;
}
// Поздравления с днём рождения (src/birthdays.js): один экран, переключатель, режим, время, ближайшие 14 дней, исключения.
const BD_ST = { done:['ok', 'поздравили'], skipped:['gl', 'пропущено'], wait:['gl', 'ждёт'] };
export function birthdayPanel() {
  const b = D.birthdays;
  if (!b) return '';
  const sw = `<div class="ps-prefs"><button class="ps-pref" type="button" role="switch" aria-checked="${b.on}" data-bd-on="${b.on ? '0' : '1'}"><span>Поздравлять контакты</span><i aria-hidden="true"></i></button></div>`;
  const mode = `<div class="bd-set"><div class="seg" role="group" aria-label="Режим"><button type="button" data-bd-mode="approve" aria-pressed="${b.mode === 'approve'}">Текст мне на одобрение</button><button type="button" data-bd-mode="auto" aria-pressed="${b.mode === 'auto'}">Отправлять сам</button></div><label class="bd-time">Время<input class="inp" type="time" value="${esc(b.time)}" data-bd-time aria-label="Время отправки"></label></div>`;
  const up = (b.upcoming || []).map((x) => { const [c, t] = x.awaiting ? ['gl', 'ждёт одобрения'] : BD_ST[x.status] || BD_ST.wait; const d = x.days === 0 ? 'сегодня' : x.days === 1 ? 'завтра' : x.date; return `<div class="lrow"><span class="grow"><b>${esc(x.name)}</b><small>${esc(d)}${x.days > 1 ? ` · через ${x.days} ${plural(x.days, 'день', 'дня', 'дней')}` : ''}</small></span><span class="chip ${c}">${t}</span></div>`; }).join('');
  const upBox = up ? `<div class="scrollbox bd-up">${up}</div>` : `<p class="muted">${b.known ? 'В ближайшие 14 дней дней рождения нет.' : 'Даты ещё не собраны: они подтянутся утром после включения.'}</p>`;
  const ex = (b.exclude || []).map((x) => `<div class="lrow"><span class="grow"><b>${esc(x.name)}${x.username ? ` <small style="display:inline">@${esc(x.username)}</small>` : ''}</b><small>${esc(x.why)}</small></span>${x.own ? `<button class="btn sm" type="button" data-bd-unex="${x.id}" aria-label="Вернуть ${esc(x.name)}">${I('x', 14)}</button>` : ''}</div>`).join('');
  const exBox = `<details class="bd-ex"><summary>Не поздравлять · ${(b.exclude || []).length}</summary>${ex ? `<div class="scrollbox bd-up">${ex}</div>` : ''}<form class="addbar" data-form="bd-ex"><input class="inp" name="q" data-keep="bdq" placeholder="Имя или @ник" autocomplete="off" aria-label="Кого не поздравлять"><button class="btn sm" type="submit">Добавить</button></form></details>`;
  const sub = b.on ? `Включено · в ${esc(b.time)}` : 'Выключено';
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('users', 12)}</span><div><h2>Поздравления с днём рождения</h2><div class="sub">${sub}</div></div></div>${sw}${mode}${upBox}${exBox}</section>`;
}
export function renderSystem() {
  const st = D.state, u = st?.usage || {};
  const lamps = need(['state'], () => `<div class="lamps">${lampsList(st).map(([k, n, s]) => `<div class="lamp ${k}"><i aria-hidden="true"></i><span style="min-width:0"><b>${n}</b><small class="clamp1">${s}</small></span><span class="vh">${k === 'ok' ? 'в порядке' : k === 'bad' ? 'проблема' : 'внимание'}</span></div>`).join('')}</div>`, skRows(4, 48));
  const log = need(['log'], () => { const rows = (Array.isArray(D.log) ? D.log : []).filter((l) => l.kind !== 'tool' && !isCmd(l.message) && !/\bssh\b|\bscp\b|@[\w.-]+\.[a-z]{2,}/i.test(String(l.message || ''))).slice(0, 30); return rows.length ? `<div class="scrollbox">${rows.map((l) => `<div class="lrow"><small class="num" style="width:44px;flex:none">${hm(l.created_at)}</small><span class="chip gl" style="flex:none">${LOG_K[l.kind] || txt(l.kind)}</span><span class="grow"><b style="font-weight:500;white-space:normal" class="clamp2">${txt(l.message) || '…'}</b></span></div>`).join('')}</div>` : emptyBox('doc', 'Журнал пуст', 'Здесь будут события мейнфрейма'); }, skRows(8, 34));
  const action = st ? (st.paused ? btn('Включить', 'refresh', 'data-act="resume"', true) : `<button class="btn danger" type="button" data-act="stop-all">${I('stop', 15)}Остановить всё</button>`) : '';
  return `${ph('Система', st?.tunnel?.url ? `Мейнфрейм на ${esc(st.tunnel.url.replace(/^https?:\/\//, ''))}` : 'Мейнфрейм и подключения', action)}
  ${need(['state'], () => sysSummary(lampsList(st)), skRows(1, 76))}
  ${outboxPanel()}
  ${st && (st.gpt?.webChat || st.gpt?.botChat) && !st.gpt?.connected ? gptPanel(st) : ''}
  ${need(['state'], () => { const issues = lampsList(st).filter(([k]) => ['bad','wait'].includes(k)); return issues.length ? `<section class="panel"><h2>Нужна проверка</h2>${issues.map(([,name,status]) => `<p><b>${esc(name)}</b> · ${status}</p>`).join('')}</section>` : ''; }, '')}
  <details class="sys-more" ${S.ui.sysMore ? 'open' : ''}><summary>Настройки и подробности</summary>
  ${foldPanel(chatPanel())}${need(['state'], () => st && (st.gpt?.webChat || st.gpt?.botChat) && !st.gpt?.connected ? '' : foldPanel(gptPanel(st)), '')}${need(['state'], () => foldPanel(adhdPanel(st)), '')}${need(['birthdays'], () => foldPanel(birthdayPanel()), '')}${appPanels()}${sessionPanel()}
  <section class="tiles" data-n="3" style="--n:3">
    ${tile({ lab:'Задач ИИ сегодня', ic:'ai', icr:true, val: kv(['state'], () => num(u.runs)), cap: kc(['state'], () => `${running().length} работают сейчас`) })}
    ${tile({ lab:'Стоимость сегодня', ic:'coins', icr:true, val: kv(['state'], () => money(u.cost || 0, 'USD')), cap:'если бы платили за каждый запрос' })}
    ${tile({ lab:'Модель', ic:'settings', icr:true, val: kv(['state'], () => `<span style="font-size:16px">${txt(st.model?.name) || 'не указано'}</span>`), cap: kc(['state'], () => esc(st.model?.main || '')) })}
  </section>
  <div class="more-a">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('settings', 12)}</span><div><h2>Подключения</h2><div class="sub">Что работает прямо сейчас</div></div></div>${lamps}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('history', 12)}</span><div><h2>Журнал</h2><div class="sub">Последние 30 событий</div></div></div>${log}</section>
  </div></details>`;
}
