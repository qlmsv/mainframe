// День отдела маркетинга (Kai 7.12.2026): задачи по расписанию на сегодня по порядку и что с каждой
// случилось. Только чистые функции без импорта остального пульта: модуль проверяется тестами в Node.

// Поле cron: «*», число, список «1,3» и диапазоны «1-5». Шаги «*/N» не разбираем: такие задачи не про день.
function field(f, v) {
  if (f === '*') return true;
  return String(f).split(',').some((p) => { const r = p.match(/^(\d+)-(\d+)$/); return r ? v >= Number(r[1]) && v <= Number(r[2]) : /^\d+$/.test(p) && Number(p) === v; });
}
// Время запусков задачи в этот день, в мс. Для «каждый час» и «каждые N минут» ничего: их не перечисляют.
export function slotsOn(cron, day) {
  const p = String(cron || '').trim().split(/\s+/);
  if (p.length !== 5) return [];
  const [m, h, dom, mon, dow] = p;
  if (!/^\d+$/.test(m) || !/^[\d,]+$/.test(h)) return [];
  const d = new Date(day); d.setHours(0, 0, 0, 0);
  const wd = d.getDay();
  if (!field(dom, d.getDate()) || !field(mon, d.getMonth() + 1) || !(field(dow, wd) || (wd === 0 && field(dow, 7)))) return [];
  return h.split(',').map(Number).map((hh) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, Number(m)).getTime());
}

export const DAY_ST = { done:['ok', 'сделано'], error:['bad', 'сбой'], stopped:['bad', 'прервано'], running:['wait', 'идёт'], missed:['bad', 'не запускалось'], later:['free', 'впереди'] };

// Строки дня: { id, name, at, project_id, st }. Запуск засчитывается слоту, если начался не раньше чем за
// 5 минут до него: планировщик стартует по времени, а ручной запуск раньше слота его не закрывает.
// Итог последнего запуска известен только для последнего прошедшего слота, более ранние с запуском после
// них считаем сделанными: следующий запуск без сбоя значит, что конвейер шёл.
export function dayRows(tasks, now = Date.now()) {
  const out = [];
  for (const t of tasks || []) {
    if (!t.enabled) continue;
    const slots = slotsOn(t.cron, now), past = slots.filter((s) => s <= now), lastPast = past[past.length - 1];
    for (const s of slots) {
      let st = 'later';
      if (s <= now) {
        const ran = t.last_run_at && t.last_run_at >= s - 5 * 60000;
        st = !ran ? (now - s < 10 * 60000 ? 'running' : 'missed') : s === lastPast ? (DAY_ST[t.last_status] ? t.last_status : 'done') : 'done';
      }
      out.push({ id: t.id, name: t.name, at: s, project_id: t.project_id, st });
    }
  }
  return out.sort((a, b) => a.at - b.at || String(a.name).localeCompare(String(b.name)));
}
