// Pult: кнопка Некита и всплывающие подсказки.
import { openChats } from './drawers/project.js';
import { $ } from './format.js';

/* ================= Team chats on every screen ================= */
export function nekitFab() {
  const b = $('#nkFab'); if (!b) return;
  b.innerHTML = `<span class="nk-ava" aria-hidden="true"><mf-spark size="30"></mf-spark></span><span class="nk-l">Чаты</span><i class="nk-dot" aria-hidden="true"></i>`;
  b.setAttribute('aria-label', 'Чаты с командой');
  b.addEventListener('click', () => openChats());
}
// The floating tooltip for charts: hover on a computer, a tap on a phone.
export const ftip = document.createElement('div');
ftip.className = 'ftip'; ftip.setAttribute('role', 'tooltip');
document.body.appendChild(ftip);
export let ftipT = null;
export function showTip(el) {
  ftip.textContent = el.dataset.tip;
  ftip.classList.add('on');
  const r = el.getBoundingClientRect(), w = ftip.offsetWidth, h = ftip.offsetHeight;
  ftip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  ftip.style.top = `${Math.max(8, r.top - h - 8)}px`;
}
document.addEventListener('pointerover', (e) => { const t = e.target.closest?.('[data-tip]'); if (t && e.pointerType === 'mouse') showTip(t); });
document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && e.target.closest?.('[data-tip]') && !e.relatedTarget?.closest?.('[data-tip]')) ftip.classList.remove('on'); });
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t || e.pointerType === 'mouse') { if (e.pointerType !== 'mouse') ftip.classList.remove('on'); return; }
  showTip(t); clearTimeout(ftipT); ftipT = setTimeout(() => ftip.classList.remove('on'), 2500);
});
addEventListener('scroll', () => ftip.classList.remove('on'), true);
