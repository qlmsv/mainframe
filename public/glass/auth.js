// Pult: вход.
import { headers } from './api.js';
import { closeDrawer } from './drawers/drawers.js';
import { $ } from './format.js';
import { I } from './icons.js';
import { S } from './state.js';

/* ================= Sign-in ================= */
export function showLogin() {
  if (S.authShown) return; S.authShown = true;
  closeDrawer();
  $('#scroll').style.visibility = 'hidden'; $('#tabbar').style.visibility = 'hidden'; const rl = $('#rail'); if (rl) rl.style.visibility = 'hidden';
  $('#loginHost').innerHTML = `<div class="login"><div class="login-card" role="dialog" aria-labelledby="lg-t">
    <div class="logo" aria-hidden="true">${I('ai', 26)}</div>
    <h1 id="lg-t">Вход в пульт</h1>
    <p>Нажми кнопку, и помощник спросит тебя в Telegram, пустить ли этот браузер</p>
    <button class="btn pri" type="button" id="loginBtn">${I('send', 16)}Войти через Telegram</button>
    <div class="stat" id="loginStat" role="status" aria-live="polite"></div>
  </div></div>`;
  $('#loginBtn').addEventListener('click', login);
  $('#loginBtn').focus();
}
export let pollTimer = null;
export async function login() {
  const b = $('#loginBtn'), st = $('#loginStat');
  b.disabled = true; st.textContent = 'Отправляю запрос…';
  clearTimeout(pollTimer);
  try {
    const r = await fetch('/api/login-request', { method:'POST', headers: headers(true), body:'{}', credentials:'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) throw new Error(j.error || 'Не получилось отправить запрос');
    st.textContent = 'Открой Telegram и подтверди вход';
    const until = Date.now() + 10 * 60000;
    const poll = async () => {
      if (Date.now() > until) { st.textContent = 'Время вышло, нажми ещё раз'; b.disabled = false; return; }
      try {
        const p = await (await fetch(`/api/login-poll?id=${encodeURIComponent(j.id)}`, { headers: headers(), credentials:'same-origin' })).json();
        if (p.ok) { location.replace('/'); return; }
        if (p.expired) { st.textContent = 'Время вышло, нажми ещё раз'; b.disabled = false; return; }
      } catch { /* try again */ }
      pollTimer = setTimeout(poll, 2000);
    };
    pollTimer = setTimeout(poll, 2000);
  } catch (e) { st.textContent = e.message; b.disabled = false; }
}
