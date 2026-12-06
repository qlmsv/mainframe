// Pult: формы правки.
import { act, api, once } from '../api.js';
import { ASSISTANT_JOB, DEPT_NAMES } from '../base.js';
import { D, NEG, clients, empName, isArchived, isHidden, isNekit, isProject, kindOf, nekit, projectOf, stageOf, stages, teamEntry, teamMeta } from '../data.js';
import { backOrClose, openDrawer } from './drawers.js';
import { backBtn } from './items.js';
import { clean, dayWord, esc, isoDay, plural, toTs, txt } from '../format.js';
import { I } from '../icons.js';
import { S } from '../state.js';
import { postLabel } from '../views/crm.js';
import { DAY, dayStart, lostWhy } from '../views/deals.js';

/* ================= Edit: one form drawer for every thing Kai changes ================= */
// spec: { title, sub, chip, ic, g, fields:[{ k, label, type, value, options:[[v, label]], req, hint, ph }], save(vals),
//         ok, reload:[keys], del:{ label, ask, ok, run } }. Save and delete go through act(): toast, refetch.
export let EDIT = null;
export function openEdit(spec) { EDIT = spec; openDrawer({ type:'edit', focus:'[data-autofocus]' }); }
export function editDrawer() {
  const e = EDIT; if (!e) return '';
  const field = (x, i) => {
    const id = `ed-${x.k}`, v = x.value ?? '', af = i === 0 ? 'data-autofocus' : '';
    const ctl = x.type === 'textarea' ? `<textarea class="inp" id="${id}" name="${x.k}" rows="${x.rows || 4}" ${x.req ? 'required' : ''} placeholder="${esc(x.ph || '')}" ${af}>${esc(v)}</textarea>`
      : x.type === 'select' ? `<select class="inp" id="${id}" name="${x.k}" ${af}>${x.options.map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`
      : `<input class="inp" id="${id}" name="${x.k}" type="${x.type || 'text'}" value="${esc(v)}" ${x.req ? 'required' : ''} ${x.type === 'number' ? 'step="any" inputmode="decimal"' : ''} placeholder="${esc(x.ph || '')}" autocomplete="off" ${af}>`;
    return `<label class="fld" for="${id}">${esc(x.label)}${x.req ? ' *' : ''}${ctl}${x.hint ? `<small class="muted fld-h">${esc(x.hint)}</small>` : ''}</label>`;
  };
  return `<aside class="drawer g-${e.g || 'indigo'}" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I(e.ic || 'settings', 12)}${esc(e.chip || 'Изменить')}</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">${esc(e.title)}</h2>${e.sub ? `<p>${esc(e.sub)}</p>` : ''}</div>
    <div class="dr-body"><form class="form" data-form="edit" novalidate style="padding-top:14px">${e.fields.map(field).join('')}
      <p class="ed-err" id="edErr" role="alert"></p>
      <div class="dr-foot"><button class="btn pri" type="submit">${I('check', 15)}${esc(e.saveLabel || 'Сохранить')}</button><button class="btn" type="button" data-close>Отмена</button>${e.del ? `<button class="btn danger ed-del" type="button" data-edit-del>${I('x', 15)}${esc(e.del.label || 'Удалить')}</button>` : ''}</div>
    </form></div>
  </aside>`;
}
export const DEPT_OPTS = Object.entries(DEPT_NAMES);
export const KIND_OPTS = [['agent', 'Агент: работает в команде'], ['project', 'Проект: своя папка и история']];
// a project missing here would silently move to the first option on save.
export const projOpts = () => (D.projects || []).filter((p) => !isArchived(p)).map((p) => [String(p.id), isHidden(p) ? `${empName(p)} · фоновые задачи` : `${empName(p)}${isProject(p) ? ' · проект' : ''}`]);
// Agents and projects: name, role, what it answers for, department, kind; the description is what the AI reads.
export function openMemberEdit(p, kind = 'agent') {
  const isNew = !p, e = p ? teamEntry(p) || {} : {}, proj = p && isProject(p), k = p ? kindOf(p) : kind;
  const pr = proj ? projectOf(p) : null;
  const fields = k === 'project'
    ? [{ k:'nick', label:'Название', value: pr?.title || '', req:true }, { k:'job', label:'О чём проект', value: pr?.about || '', ph:'Одна строка: что это за работа' },
      { k:'cwd', label:'Папка проекта', value: p?.cwd || '', req:true, ph:'/Users/kulmashev/…', hint:'Полный путь. На Mac или на сервере, там ИИ и работает' }]
    : isNekit(p || {})
      ? [{ k:'nick', label:'Имя', value: empName(p), req:true }, { k:'role', label:'Должность', value: teamMeta(p).role || 'Главный помощник' }, { k:'job', label:'За что отвечает', value: teamMeta(p).job || ASSISTANT_JOB.split(': ')[1] }]
      : [{ k:'nick', label:'Имя', value: e.nick || p?.name || '', req:true, ph:'Имя сотрудника' },
        { k:'role', label:'Должность', value: e.role || '', ph:'Например: СММщик' }, { k:'job', label:'За что отвечает', value: e.job || '', ph:'Например: посты в Threads и LinkedIn' },
        { k:'place', label:'Отдел', type:'select', value: e.place || 'other', options: DEPT_OPTS }];
  fields.push({ k:'description', label: k === 'project' ? 'Что ИИ знает о проекте' : 'Что ИИ знает о своей работе', type:'textarea', value: p?.description || '', hint:'По этому тексту мейнфрейм решает, кому отдать задачу' });
  if (!isNew && !isNekit(p)) fields.push({ k:'kind', label:'Это', type:'select', value: k, options: KIND_OPTS });
  if (isNew && k === 'agent') fields.push({ k:'cwd', label:'Папка', value:'/Users/kulmashev/Assistant', hint:'Где сотрудник работает. Обычно общая папка' });
  openEdit({
    title: isNew ? (k === 'project' ? 'Новый проект' : 'Новый сотрудник') : `Изменить: ${empName(p)}`, chip: k === 'project' ? 'Проект' : 'Агент', ic: k === 'project' ? 'briefcase' : 'ai', g: k === 'project' ? 'teal' : 'indigo',
    fields, reload:['projects', 'team'], ok: isNew ? (k === 'project' ? 'Проект создан' : 'Агент добавлен') : 'Сохранено',
    async save(v) {
      let id = p?.id;
      if (isNew) id = (await api('/api/projects', { method:'POST', body:{ name: v.nick, cwd: v.cwd, description: v.description } })).id;
      else {
        const patch = {};
        if (v.description !== (p.description || '')) patch.description = v.description;
        if (v.cwd !== undefined && v.cwd !== p.cwd) patch.cwd = v.cwd;
        if (Object.keys(patch).length) await api(`/api/projects/${id}`, { method:'PATCH', body: patch });
      }
      const body = { nick: v.nick, role: v.role ?? '', job: v.job ?? '' };
      if (!isNekit(p || {})) Object.assign(body, { place: v.place || (k === 'project' ? '' : 'other'), kind: v.kind || k });
      await api(`/api/team/${id}`, { method:'POST', body });
    },
    del: isNew || isNekit(p) ? null : { label:'В архив', ask:`Убрать «${empName(p)}» в архив? История и чат сохранятся, вернуть можно из архива внизу списка.`, ok:'Убрано в архив', run: () => api(`/api/team/${p.id}`, { method:'POST', body:{ archived:true } }) },
  });
}
// CRM stages: name, kind, place on the board; the stages the automation writes can only be renamed.
export const STAGE_KINDS = [['open', 'В работе'], ['won', 'Оплачено'], ['lost', 'Не сложилось']];
export function openStageEdit(id) {
  const st = stages(), s = id ? st.find((x) => x.id === id) : null;
  if (id && !s) return;
  const i = s ? st.indexOf(s) : st.filter((x) => x.kind === 'open').length;
  const prev = s ? st[i - 1] : st.filter((x) => x.kind === 'open').pop();
  const deals = s ? clients().filter((c) => c.stage === s.id).length : 0;
  const fields = [{ k:'name', label:'Название', value: s?.name || '', req:true, ph:'Например: Встреча проведена' }];
  if (!s?.system) fields.push({ k:'kind', label:'Тип', type:'select', value: s?.kind || 'open', options: STAGE_KINDS, hint:'«Не сложилось» собирается в одну колонку справа' });
  fields.push({ k:'after', label:'Место', type:'select', value: prev?.id || '', options: [['', 'В самом начале'], ...st.filter((x) => x.id !== s?.id).map((x) => [x.id, `После «${x.name}»`])] });
  openEdit({
    title: s ? `Этап «${s.name}»` : 'Новый этап', sub: s ? `${deals} ${plural(deals, 'сделка', 'сделки', 'сделок')}${s.system ? ' · этим этапом пользуется автоматика: переименовать можно, удалить нельзя' : ''}` : 'Колонка на доске воронки',
    chip:'Этап', ic:'layers', g:'indigo', fields, reload:['crm'], ok: s ? 'Этап сохранён' : 'Этап добавлен',
    async save(v) {
      if (!s) return api('/api/crm/stages', { method:'POST', body:{ name: v.name, kind: v.kind || 'open', after: v.after || '' } });
      const body = { name: v.name };
      if (v.kind && v.kind !== s.kind) body.kind = v.kind;
      if ((v.after || '') !== (prev?.id || '')) body.after = v.after || '';
      return api(`/api/crm/stages/${encodeURIComponent(s.id)}`, { method:'PATCH', body });
    },
    del: s && !s.system ? { label:'Удалить этап', ask: deals ? `Удалить этап «${s.name}»? ${deals} ${plural(deals, 'сделка перейдёт', 'сделки перейдут', 'сделок перейдут')} в «${stageOf('new').name}».` : `Удалить этап «${s.name}»?`, ok:'Этап удалён', run: () => api(`/api/crm/stages/${encodeURIComponent(s.id)}?to=new`, { method:'DELETE' }) } : null,
  });
}
// Every stage in one list: the closed ones are not columns of their own on the board.
export function stagesDrawer() {
  const st = stages();
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('layers', 12)}Воронка</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">Этапы воронки</h2><p>Нажми на этап, чтобы переименовать, сдвинуть или удалить</p>
      <div class="acts"><button class="btn pri" type="button" data-stage-add>${I('plus', 15)}Новый этап</button></div></div>
    <div class="dr-body"><section class="dr-s">${STAGE_KINDS.map(([k, name]) => { const l = st.filter((x) => x.kind === k); return l.length ? `<h3>${name}</h3><div class="mlist">${l.map((x) => { const n = clients().filter((c) => c.stage === x.id).length; return `<button class="lrow ci" type="button" data-stage-edit="${esc(x.id)}" style="border-radius:12px"><span class="st-dot" style="--c:${x.c}"></span><span class="grow"><b>${esc(x.name)}</b><small>${n} ${plural(n, 'сделка', 'сделки', 'сделок')}${x.system ? ' · нужен автоматике' : ''}</small></span>${I('chevR', 15)}</button>`; }).join('')}</div>` : ''; }).join('')}</section></div>
  </aside>`;
}
// Published posts, newest first (and the deal's own post, whatever its state), for «С какого поста».
export function postOpts(cur) {
  const list = (D.crmPosts?.posts || []).slice(0, 80), own = clients().find((c) => Number(c.post_id) === Number(cur))?.post;
  if (own && !list.some((p) => p.id === own.id)) list.push(own);
  return [['', 'Не с поста или не знаю'], ...list.map((p) => [String(p.id), postLabel(p)]), ...(cur && !own && !list.some((p) => Number(p.id) === Number(cur)) ? [[String(cur), `Пост №${cur}`]] : [])];
}
export function openDealEdit(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return;
  const d = c.next_at ? isoDay(toTs(c.next_at)) : '';
  openEdit({
    title: `Сделка: ${clean(c.name)}`, chip:'Сделка', ic:'deals', g:'indigo', reload:['crm'], ok:'Сделка сохранена',
    fields: [{ k:'name', label:'Имя или название', value: c.name, req:true }, { k:'company', label:'Компания', value: c.company || '' }, { k:'contact', label:'Контакт', value: c.contact || '', ph:'@telegram или телефон' },
      { k:'amount', label:'Сумма', type:'number', value: c.amount ?? '' }, { k:'currency', label:'Валюта', type:'select', value: c.currency || 'RUB', options: ['RUB', 'USD', 'EUR', 'KZT', 'VND', 'USDT'].map((x) => [x, x]) },
      { k:'source', label:'Источник', value: c.source || '' }, { k:'next_step', label:'Следующий шаг', value: c.next_step || '' }, { k:'next_at', label:'Когда', type:'date', value: d },
      { k:'post_id', label:'С какого поста', type:'select', value: c.post_id ? String(c.post_id) : '', options: postOpts(c.post_id), hint:'Ставится сам, если человек пришёл по ссылке из поста' }],
    save: (v) => api(`/api/crm/${c.id}`, { method:'POST', body:{ ...v, amount: v.amount === '' ? null : v.amount, next_at: v.next_at || null, post_id: v.post_id || null } }),
    del: { label:'Удалить сделку', ask:`Удалить сделку «${clean(c.name)}» вместе с заметками? Это не отменить.`, ok:'Сделка удалена', run: () => api(`/api/crm/${c.id}`, { method:'DELETE' }) },
  });
}
export function whyOpts() {
  const ids = stages().map((s) => s.id), base = [['expensive', 'Дорого'], ['lost', 'Не сейчас'], ['lost', 'Пропал, не отвечает'], ['unfit', 'Не наш клиент'], ['wrongnum', 'Неправильный номер'], ['dup', 'Дубль']];
  const known = new Set(base.map(([k]) => k));
  return [...base.filter(([k]) => k === 'lost' || ids.includes(k)), ...base.filter(([k]) => k === 'unfit' && !ids.includes(k)).map(([, t]) => ['lost', t]), ...stages().filter((s) => NEG.includes(s.id) && !known.has(s.id)).map((s) => [s.id, s.name])];
}
export function whyDrawer(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return '';
  const cur = NEG.includes(c.stage) ? lostWhy(c) : '';
  return `<aside class="drawer g-crimson" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="r1l">${backBtn()}<span class="chip">${I('x', 12)}Не сложилось</span></span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div>
      <h2 id="dr-t">Почему не сложилось: ${txt(clean(c.name))}?</h2><p>Причина попадёт в «Откуда платят». Так видно, что менять: цену, рекламу или скорость ответа</p></div>
    <div class="dr-body"><section class="dr-s"><div class="why-g" role="group" aria-label="Причина">${whyOpts().map(([st, t]) => `<button class="why" type="button" data-why="${esc(st)}" data-why-t="${esc(t)}" data-id="${esc(c.id)}" aria-pressed="${cur.toLowerCase() === t.toLowerCase()}">${esc(t)}</button>`).join('')}</div></section>
      <section class="dr-s"><h3>Своя причина</h3><form class="form" data-form="why" data-id="${esc(c.id)}"><label class="vh" for="whyTxt">Своя причина</label><input class="inp" id="whyTxt" name="text" maxlength="200" placeholder="Например: выбрал другого" required><div><button class="btn pri sm" type="submit">${I('check', 14)}Сохранить</button></div></form></section></div>
  </aside>`;
}
export async function setWhy(id, stage, t) {
  const sel = `[data-why][data-id="${CSS.escape(String(id))}"]`;
  return once(sel, async () => {
    const ok = await act(() => api(`/api/crm/${id}`, { method:'POST', body:{ stage, ...(stage === 'lost' ? { note:`Причина отказа: ${t}` } : {}) } }), `Не сложилось: ${t.toLowerCase()}`, ['crm']);
    if (ok && S.drawer?.type === 'why') backOrClose();
  });
}
// Only the next step and its day: the quick form from «Кому написать сегодня» and the deal card.
export function openStepEdit(id) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c) return;
  const at = toTs(c.next_at), d = at && at >= dayStart() ? isoDay(at) : isoDay(Date.now() + DAY);
  openEdit({
    title: `Следующий шаг: ${clean(c.name)}`, sub: c.next_at ? `Сейчас: ${clean(c.next_step) || 'шаг'}, ${dayWord(c.next_at)}` : 'Что сделать и когда. В этот день сделка появится в «Кому написать сегодня»',
    chip:'Сделка', ic:'calendar', g:'indigo', reload:['crm'], ok:'Шаг сохранён',
    fields: [{ k:'next_step', label:'Что сделать', value: c.next_step || '', req:true, ph:'Например: написать в Telegram, отправить ссылку на оплату' }, { k:'next_at', label:'Когда', type:'date', value: d, req:true }],
    save: (v) => api(`/api/crm/${c.id}`, { method:'POST', body:{ next_step: v.next_step, next_at: v.next_at || null } }),
  });
}
export function openSchedEdit(id) {
  const t = id ? (D.tasks || []).find((x) => String(x.id) === String(id)) : null;
  if (id && !t) return;
  openEdit({
    title: t ? 'Задача по расписанию' : 'Новая задача по расписанию', sub: t ? clean(t.name) : 'ИИ будет делать её сам в указанное время', chip:'Расписание', ic:'clock', g:'purple', reload:['tasks'], ok: t ? 'Расписание сохранено' : 'Задача поставлена',
    fields: [{ k:'name', label:'Название', value: t?.name || '', req:true }, { k:'project_id', label:'Кто делает', type:'select', value: String(t?.project_id || nekit()?.id || ''), options: projOpts() },
      { k:'cron', label:'Когда', value: t?.cron || '0 9 * * *', req:true, hint:'«0 9 * * *» каждый день в 9:00 · «0 10 * * 1» по понедельникам в 10:00 · «30 18 * * 1-5» в будни в 18:30' },
      { k:'prompt', label:'Что сделать', type:'textarea', rows:6, value: t?.prompt || '', req:true, ph:'Задание целиком, как ты написал бы его в чат' },
      { k:'enabled', label:'Состояние', type:'select', value: t ? (t.enabled ? '1' : '0') : '1', options: [['1', 'Включена'], ['0', 'Выключена']] }],
    async save(v) {
      await api('/api/tasks/validate', { method:'POST', body:{ cron: v.cron } });
      const body = { name: v.name, cron: v.cron, prompt: v.prompt, project_id: Number(v.project_id) || null, enabled: v.enabled === '1' ? 1 : 0 };
      return t ? api(`/api/tasks/${t.id}`, { method:'PATCH', body }) : api('/api/tasks', { method:'POST', body });
    },
    del: t ? { label:'Удалить задачу', ask:`Удалить задачу по расписанию «${clean(t.name)}»?`, ok:'Задача удалена', run: () => api(`/api/tasks/${t.id}`, { method:'DELETE' }) } : null,
  });
}
export function newDealDrawer(pre = {}) {
  const st = stages();
  return `<aside class="drawer g-indigo" role="dialog" aria-modal="true" aria-labelledby="dr-t">
    <div class="dr-hero"><div class="r1"><span class="chip">${I('deals', 12)}Сделки</span><button class="ibtn sm" type="button" data-close aria-label="Закрыть">${I('x', 16)}</button></div><h2 id="dr-t">Новая сделка</h2><p>Обязательно только имя. Остальное можно дописать потом.</p></div>
    <div class="dr-body"><form class="form" data-form="deal" style="padding-top:14px">
      <label class="fld">Имя или название*<input class="inp" name="name" required maxlength="200" data-keep="nd-name" data-autofocus autocomplete="off" value="${esc(pre.name || '')}"></label>
      <div class="two"><label class="fld">Компания<input class="inp" name="company" maxlength="200" data-keep="nd-company"></label><label class="fld">Контакт<input class="inp" name="contact" maxlength="200" placeholder="@telegram или телефон" data-keep="nd-contact" value="${esc(pre.contact || '')}"></label></div>
      <div class="two"><label class="fld">Этап<select class="inp" name="stage">${st.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><label class="fld">Источник<input class="inp" name="source" list="srcs" maxlength="100" data-keep="nd-source" value="${esc(pre.source || '')}"><datalist id="srcs"><option>Telegram</option><option>Instagram</option><option>Сайт</option><option>Реклама</option><option>Рекомендация</option></datalist></label></div>
      <div class="two"><label class="fld">Сумма<input class="inp" name="amount" type="number" min="0" step="any" inputmode="decimal" data-keep="nd-amount"></label><label class="fld">Валюта<select class="inp" name="currency">${['RUB', 'USD', 'EUR', 'VND', 'USDT'].map((c) => `<option>${c}</option>`).join('')}</select></label></div>
      <label class="fld">Следующий шаг<input class="inp" name="next_step" maxlength="300" placeholder="Например: созвон, отправить КП" data-keep="nd-next"></label>
      <label class="fld">Когда<input class="inp" name="next_at" type="date" data-keep="nd-at"></label>
      <div class="dr-foot"><button class="btn pri" type="submit">${I('plus', 15)}Добавить сделку</button><button class="btn" type="button" data-close>Отмена</button></div>
    </form></div>
  </aside>`;
}
