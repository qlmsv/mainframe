// Pult: расписание задач.
import { D, empName, projById } from '../data.js';
import { cronHuman, esc, txt, when } from '../format.js';
import { I } from '../icons.js';
import { emptyBox, need, stChip } from '../parts.js';

/* ================= Задачи ================= */
// What the AI does by itself and when. It sits next to who does it, in «Команда» (audit 4.12.2026).
export function schedPanel() {
  const sched = need(['tasks'], () => {
    const ts = [...(D.tasks || [])].sort((a, b) => (b.enabled - a.enabled) || ((a.next_run || 9e15) - (b.next_run || 9e15)));
    if (!ts.length) return emptyBox('clock', 'Расписание пустое', 'Попроси помощника в боте делать что-то по расписанию');
    return `<div class="scrollbox">${ts.map((t) => { const p = projById(t.project_id); const on = !!t.enabled; return `<div style="display:flex;align-items:center;gap:6px"><button class="lrow ci" type="button" data-calitem="ai:${esc(t.id)}" style="border-radius:12px;flex:1;min-width:0"><span class="p-ic" style="width:30px;height:30px">${I('clock', 14)}</span><span class="grow"><b>${txt(t.name)}</b><small>${txt(cronHuman(t.cron))}${p ? ` · ${esc(empName(p))}` : ''}</small></span>${on ? `<small style="white-space:nowrap;color:var(--ink-2)">${t.next_run ? when(t.next_run) : ''}</small>` : stChip('free', 'на паузе')}</button><button class="ps-pref" type="button" role="switch" aria-checked="${on}" aria-label="${on ? 'Выключить' : 'Включить'}: ${esc(t.name)}" data-sched-tog="${esc(t.id)}" data-on="${on ? '1' : '0'}" style="border:0;min-height:44px;padding:0 6px"><i aria-hidden="true"></i></button></div>`; }).join('')}</div>`;
  });
  return `<section class="panel gap"><div class="p-h"><span class="p-ic">${I('clock', 12)}</span><div><h2>Расписание</h2><div class="sub">Что сотрудники делают сами и когда</div></div><div class="right"><button class="pill-sm" type="button" data-sched-new>${I('plus', 12)}Задача по расписанию</button></div></div>${sched}</section>`;
}
