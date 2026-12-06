// Pult: ответы с отменой.
import { act, api, headers } from './api.js';
import { closeDrawer } from './drawers/drawers.js';
import { $, clean, esc } from './format.js';
import { render } from './render.js';
import { S } from './state.js';
import { toast } from './ui.js';

/* ================= Answers with undo ================= */
export let later = null;
export function sendLater(a, prompt) {
  if (later) flushLater();
  S.gone.add(`a${a.id}`); S.ui.hero = 0;
  if (S.drawer?.type === 'ask') closeDrawer();
  render({ calm:true });
  const bar = $('#undo');
  bar.innerHTML = `<span>Отправлю: «${esc(clean(prompt).slice(0, 40))}»</span><button type="button" data-undo>Отменить</button>`;
  bar.classList.add('on');
  later = { a, prompt, timer: setTimeout(flushLater, 5000) };
}
export async function flushLater() {
  const l = later; if (!l) return;
  later = null; clearTimeout(l.timer); $('#undo').classList.remove('on');
  const ok = await act(() => api(`/api/projects/${l.a.project_id}/message`, { method:'POST', body:{ prompt: l.prompt } }), 'Отправил');
  if (!ok) { S.gone.delete(`a${l.a.id}`); render({ calm:true }); }
}
export function undoLater() {
  const l = later; if (!l) return;
  later = null; clearTimeout(l.timer); $('#undo').classList.remove('on');
  S.gone.delete(`a${l.a.id}`); render({ calm:true }); toast('Не отправил');
}
// Leaving the page sends what is waiting, so an answer is never lost silently.
addEventListener('pagehide', () => { if (later) { const l = later; later = null; fetch(`/api/projects/${l.a.project_id}/message`, { method:'POST', headers: headers(true), body: JSON.stringify({ prompt: l.prompt }), credentials:'same-origin', keepalive:true }); } });
