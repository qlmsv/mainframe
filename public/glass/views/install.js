// Pult: установка приложения и уведомления.
import { AuthError, act, api } from '../api.js';
import { inTG } from '../base.js';
import { D } from '../data.js';
import { dayWord, esc, txt, when } from '../format.js';
import { I } from '../icons.js';
import { go } from '../notify.js';
import { btn, errBox, need, skRows } from '../parts.js';
import { render } from '../render.js';
import { S } from '../state.js';
import { toast } from '../ui.js';

/* ================= Приложение и уведомления ================= */
// The pult installs as an app on the PC and the phone and rings with web push. What is possible
// depends on the browser: Chrome and Edge offer an install prompt, Safari installs from its menu,
// and an iPhone shows notifications only for a pult added to the Home Screen.
export const PWA = { prompt:null, st:null, err:'', busy:false };
export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isSafari = () => /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
export const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export function deviceName() {
  const u = navigator.userAgent;
  const d = /iPhone/.test(u) ? 'iPhone' : isIOS() ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Компьютер';
  return `${d}${standalone() ? ', приложение' : ', браузер'}`;
}
export let swReg = null;
export async function swReady() {
  if (!('serviceWorker' in navigator) || inTG) return null;
  if (!swReg) swReg = await navigator.serviceWorker.register('/sw.js', { scope:'/' });
  return swReg;
}
export const b64u = (s) => Uint8Array.from(atob(`${s}${'='.repeat((4 - s.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export async function pushSub() { try { const r = await swReady(); return r ? await r.pushManager.getSubscription() : null; } catch { return null; } }
export async function pushStatus() {
  if (inTG || !pushOk()) return;
  try {
    const sub = await pushSub();
    PWA.st = { ...(await api(`/api/push/status?endpoint=${encodeURIComponent(sub?.endpoint || '')}`)), local: Boolean(sub) };
    PWA.err = '';
  } catch (e) { if (!(e instanceof AuthError)) PWA.err = e.message; }
  if (S.route === 'system') render({ calm:true });
}
// Called straight from the click: Safari allows the permission prompt only inside a user gesture.
export async function pushOn() {
  if (PWA.busy) return;
  if (Notification.permission === 'denied') { toast('Уведомления запрещены в настройках браузера для этого сайта', true); return; }
  PWA.busy = true; render({ calm:true });
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Без разрешения уведомления не придут', true); return; }
    const key = PWA.st?.key || (await api('/api/push/status')).key;
    const reg = await swReady();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: b64u(key) });
    await api('/api/push/subscribe', { method:'POST', body:{ sub: sub.toJSON(), device: deviceName(), prefs: PWA.st?.prefs } });
    toast('Уведомления включены');
  } catch (e) { if (!(e instanceof AuthError)) toast(e.message && /[а-яё]/i.test(e.message) ? e.message : 'Не получилось включить уведомления', true); }
  finally { PWA.busy = false; await pushStatus(); }
}
export async function pushOff() {
  const sub = await pushSub();
  await act(async () => { if (sub) { await api('/api/push/unsubscribe', { method:'POST', body:{ endpoint: sub.endpoint } }); await sub.unsubscribe().catch(() => {}); } }, 'Уведомления на этом устройстве выключены');
  await pushStatus();
}
export async function pushPref(k) {
  const sub = await pushSub(); if (!sub || !PWA.st) return;
  const prefs = { ...PWA.st.prefs, [k]: !PWA.st.prefs[k] };
  PWA.st.prefs = prefs; render({ calm:true });
  await act(() => api('/api/push/subscribe', { method:'POST', body:{ sub: sub.toJSON(), device: deviceName(), prefs } }), prefs[k] ? 'Включено' : 'Выключено');
}
export async function installApp() {
  const p = PWA.prompt; if (!p) return;
  PWA.prompt = null;
  try { p.prompt(); const r = await p.userChoice; if (r?.outcome !== 'accepted') toast('Установку можно сделать позже'); } catch { toast('Не получилось открыть установку', true); }
  render({ calm:true });
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); PWA.prompt = e; if (S.route === 'system') render({ calm:true }); });
window.addEventListener('appinstalled', () => { PWA.prompt = null; toast('Пульт установлен'); if (S.route === 'system') render({ calm:true }); });
// A tap on a notification while the pult is open moves this window to the right place.
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.nav) { window.focus(); go(e.data.nav); } });

export const step = (n, html) => `<li class="ps-step"><span class="ps-n num">${n}</span><span>${html}</span></li>`;
export const okLine = (ic, b, s) => `<div class="ps-ok"><span class="p-ic">${I(ic, 14)}</span><span><b>${b}</b><small>${s}</small></span></div>`;
export function dashboardUrl() {
  const fallback = new URL('/app', location.origin);
  try {
    const url = new URL(D.state?.publicUrl || fallback.href, location.origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return fallback;
    url.search = ''; url.hash = '';
    return url;
  } catch { return fallback; }
}
export function installBlock() {
  if (inTG) return `<p class="ps-p">Внутри Telegram пульт не ставится. Открой его в Chrome, Edge или Safari по адресу <b>${esc(dashboardUrl().host)}</b>, там будет кнопка установки.</p>${btn('Скопировать адрес', 'link', 'data-act="copy-url"', true)}`;
  if (standalone()) return okLine('check', 'Пульт установлен на это устройство', 'Открывай его с иконки, как обычную программу');
  if (PWA.prompt) return `<p class="ps-p">Пульт откроется в своём окне со своей иконкой, без вкладок браузера. На компьютере он будет в Dock или в меню Пуск, на телефоне на главном экране.</p>${btn('Установить пульт', 'download', 'data-act="install"', true)}`;
  if (isIOS()) return `<ol class="ps-steps">${step(1, `Нажми «Поделиться» ${I('up', 14)} в Safari`)}${step(2, 'Выбери «На экран Домой» и нажми «Добавить»')}${step(3, 'Открой пульт с иконки и войди через Telegram. Это отдельное окно, поэтому вход нужен ещё раз')}</ol>`;
  if (isSafari()) return `<ol class="ps-steps">${step(1, 'В Safari открой меню «Файл»')}${step(2, 'Выбери «Добавить в Dock»')}${step(3, 'Открой пульт из Dock и войди через Telegram')}</ol>`;
  return `<ol class="ps-steps">${step(1, `В адресной строке справа нажми значок установки ${I('download', 14)}`)}${step(2, 'Или открой меню браузера ⋮ и выбери «Установить пульт» («Приложения» в Edge)')}${step(3, 'Пульт откроется в своём окне, вход сохранится')}</ol>`;
}
export function pushBlock() {
  if (inTG) return '<p class="ps-p">В Telegram уведомления от помощника уже приходят. Пуш-уведомления пульта работают в установленном приложении.</p>';
  if (!pushOk()) {
    if (isIOS() && !standalone()) return '<p class="ps-p">На iPhone уведомления приходят только в установленный пульт. Поставь его на экран Домой по шагам слева, открой с иконки и включи уведомления там.</p>';
    return '<p class="ps-p">Этот браузер не умеет пуш-уведомления. Подойдут Chrome, Edge или Safari.</p>';
  }
  if (PWA.err) return errBox([], PWA.err).replace(/<button[\s\S]*<\/button>/, btn('Повторить', 'refresh', 'data-act="push-reload"', false, true));
  if (!PWA.st) return skRows(3, 40);
  if (Notification.permission === 'denied') return '<p class="ps-p">Уведомления для этого сайта запрещены в настройках браузера. Разреши их там (значок замка рядом с адресом), потом вернись сюда.</p>';
  const on = PWA.st.on && PWA.st.local;
  if (!on) return `<p class="ps-p">Пульт будет присылать то, что важно прямо сейчас: вопросы от ИИ, итоги задач, срочные сообщения и заявки. Нажатие на уведомление открывает нужный раздел.</p>${btn(PWA.busy ? 'Включаю…' : 'Включить уведомления', 'bell', `data-act="push-on" ${PWA.busy ? 'disabled' : ''}`, true)}${devList()}`;
  const kinds = Object.entries(PWA.st.kinds || {});
  return `<div class="ps-prefs" role="group" aria-label="Что присылать">${kinds.map(([k, t]) => `<button class="ps-pref" type="button" role="switch" aria-checked="${Boolean(PWA.st.prefs[k])}" data-pref="${esc(k)}"><span>${esc(t)}</span><i aria-hidden="true"></i></button>`).join('')}</div>
    <div class="ps-acts">${btn('Прислать проверочное', 'send', 'data-act="push-test"', true, true)}${btn('Выключить здесь', 'x', 'data-act="push-off"', false, true)}</div>
    ${devList()}
    <small class="ps-foot">Если пишешь помощнику в Telegram, его ответ приходит туда, а не сюда.</small>`;
}
// Every device that gets notifications, so an old phone or browser can be removed from here.
export function devList() {
  const list = PWA.st?.list || [];
  if (!list.length) return '';
  return `<div class="ps-devs"><div class="ps-dh">Устройства с уведомлениями</div>${list.map((d) => `<div class="lrow"><span class="p-ic" style="width:28px;height:28px">${I(/iPhone|Android|iPad/.test(d.device) ? 'phone' : 'grid', 13)}</span><span class="grow"><b>${txt(d.device)}${d.me ? ' · это устройство' : ''}</b><small>с ${dayWord(d.at)}</small></span>${d.me ? '' : `<button class="btn sm" type="button" data-push-rm="${esc(d.id)}">Убрать</button>`}</div>`).join('')}</div>`;
}
// Install and notifications live in «Система» since 5.12.2026 (the separate menu item is gone).
export function outboxPanel() {
  return need(['outbox'], () => (Array.isArray(D.outbox) && D.outbox.length) ?
    `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('send',12)}</span><div><h2>Доставка не подтверждена</h2><div class="sub">Сверь с исходящими. Кнопки меняют только статус.</div></div></div>${D.outbox.map((x) => `<div class="lrow"><span class="grow"><b>${txt(x.target || x.channel)}</b><small>${esc(when(x.created_at))}</small></span><button class="btn sm" type="button" data-out-reconcile="yes" data-id="${esc(x.id)}">Ушло</button><button class="btn sm" type="button" data-out-reconcile="no" data-id="${esc(x.id)}">Не ушло</button></div>`).join('')}</section>` : '', '');
}
export function sessionPanel() {
  const bd = need(['sessions'], () => {
    const rows = D.sessions?.sessions || [];
    return rows.length ? rows.map((x) => `<div class="lrow"><span class="p-ic" aria-hidden="true">${I('settings',14)}</span><span class="grow"><b>${txt(x.device)}${x.current ? ' · это устройство' : ''}</b><small>Действует до ${esc(dayWord(x.expires_at))}</small></span><button class="btn sm" type="button" data-session-end="${esc(x.id)}" data-current="${Boolean(x.current)}">${x.current ? 'Выйти' : 'Отозвать'}</button></div>`).join('') : '<p class="muted">Нет активных входов через браузер. Вход через Telegram отображается отдельно от браузерных сеансов.</p>';
  }, skRows(2, 40));
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('settings',12)}</span><div><h2>Входы в пульт</h2><div class="sub">Сессии браузеров можно отзывать по одной</div></div></div>${bd}</section>`;
}
export function appPanels() {
  return `<div class="ps-grid gap">
    <section class="panel"><div class="p-h"><span class="p-ic">${I('download', 12)}</span><div><h2>Установить пульт</h2><div class="sub">${inTG ? 'Открыт внутри Telegram' : standalone() ? 'Уже стоит' : 'На это устройство'}</div></div></div>${installBlock()}</section>
    <section class="panel"><div class="p-h"><span class="p-ic">${I('bell', 12)}</span><div><h2>Уведомления</h2><div class="sub">${PWA.st?.on && PWA.st?.local ? 'Включены на этом устройстве' : 'Пуш на этот экран'}</div></div></div>${pushBlock()}</section>
  </div>`;
}
