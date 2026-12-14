// Pult: обработчики событий.
import { AuthError, act, api, inflight, load, once } from './api.js';
import { D, asked, clients, empName, stageOf } from './data.js';
import { backOrClose, closeDrawer, openDrawer, renderDrawer } from './drawers/drawers.js';
import { EDIT, openDealEdit, openMemberEdit, openSchedEdit, openStageEdit, openStepEdit, setWhy } from './drawers/edit.js';
import { ask, loadPast, openRecall, runRecall } from './drawers/items.js';
import { loadEarlierTimeline, loadTimeline, openProject } from './drawers/project.js';
import { $, clean } from './format.js';
import { go, openNotif } from './notify.js';
import { renderPendingReplies, routeSnapshots, hintsOn, render, setRoute } from './render.js';
import { EP, S } from './state.js';
import { closeMenu, openMenu, search, setEye, setTheme, toast } from './ui.js';
import { sendLater, undoLater } from './undo.js';
import { openMsg, readAll, refreshMsg, waWatch, zlWatch } from './views/inbox.js';
import { PWA, dashboardUrl, installApp, pushOff, pushOn, pushPref, pushStatus } from './views/install.js';
import { openDecision } from './views/chat.js';
import { mktStaff } from './views/marketing.js';

async function sendReply(id, text, done) {
  return act(() => api(`/api/inbox/${encodeURIComponent(id)}/reply`, { method:'POST', body:{ text } }), '', ['pendingReplies','inboxAll'], (result) => {
    if (result.queued) {
      const { id:sendId, dueAt } = result.queued;
      const pending = S.data.pendingReplies ||= [];
      if (!pending.some((r) => r.id === sendId)) pending.push({id:sendId, due_at:dueAt, item_id:id, name:D.inboxAll?.find((i) => String(i.id) === String(id))?.name});
      renderPendingReplies();
      setTimeout(() => load(['pendingReplies','inboxAll']).then(() => render({calm:true})), Math.max(0, dueAt - Date.now()) + 500);
    } else toast('Ответ отправлен');
    done?.();
  });
}

/* ================= Events ================= */
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!t.closest('.search')) $('#sres').classList.remove('on');
  const mb = t.closest('[data-menu]'); if (mb) { e.preventDefault(); const from = mb.dataset.menu, was = S.menu; closeMenu(); if (was !== from) openMenu(from); return; }
  if (S.menu && !t.closest('#menu')) closeMenu();
  const ths = t.closest('[data-theme-set]'); if (ths) { setTheme(ths.dataset.themeSet); return; }
  const toggle = t.closest('[data-decisions]');
  if (toggle) {
    S.ui.allDecisions = !S.ui.allDecisions;
    const list = $('#decision-list');
    list.classList.toggle('expanded', S.ui.allDecisions);
    toggle.setAttribute('aria-expanded', String(S.ui.allDecisions));
    toggle.textContent = S.ui.allDecisions ? 'Свернуть' : 'Все ' + list.children.length;
    if (!S.ui.allDecisions) toggle.scrollIntoView({block:'nearest'});
    return;
  }
  const cancel = t.closest('[data-cancel-reply]');
  if (cancel) {
    const id = Number(cancel.dataset.cancelReply);
    return once(`[data-cancel-reply="${id}"]`, async () => {
      await act(() => api(`/api/outbox/replies/${id}/cancel`, { method:'POST', body:{} }), 'Отправка отменена');
      await load(['pendingReplies','inboxAll']);
      render({calm:true}); renderDrawer();
    });
  }
  if (t.closest('[data-undo]')) return undoLater();
  // Мои задачи: галочка (и обратно) и удаление, список сразу перерисовывается без задачи.
  const tdn = t.closest('[data-todo-done]'); if (tdn) { const id = tdn.dataset.todoDone, done = tdn.dataset.to === '1'; return once(`[data-todo-done="${CSS.escape(id)}"]`, () => act(() => api(`/api/todos/${id}`, { method:'PATCH', body:{ done } }), '', ['todos'])); }
  const tdx = t.closest('[data-todo-del]'); if (tdx) { const id = tdx.dataset.todoDel; return once(`[data-todo-del="${CSS.escape(id)}"]`, () => act(() => api(`/api/todos/${id}`, { method:'DELETE' }), 'Задача удалена', ['todos'])); }
  const mpo = t.closest('[data-mkt-post]'); if (mpo) { await act(() => api(`/api/mkt/posts/${mpo.dataset.mktPost}`, { method:'PATCH', body:{ status: mpo.dataset.to } }), mpo.dataset.to === 'одобрен' ? 'Одобрено' : 'Отклонено', ['mkt']); return; }
  const mrv = t.closest('[data-mkt-review]'); if (mrv) { await act(() => api(`/api/mkt/posts/${mrv.dataset.mktReview}/review`, { method:'POST', body:{} }), 'GPT проверяет текст', ['mkt']); return; }
  const muc = t.closest('[data-mkt-uncover]'); if (muc) { await act(() => api(`/api/mkt/posts/${muc.dataset.mktUncover}/cover`, { method:'DELETE' }), 'Обложка убрана', ['mkt']); return; }
  if (t.closest('[data-gpt-login]')) { await act(() => api('/api/gpt/login', { method:'POST', body:{} }), '', ['state']); return; }
  const adhd = t.closest('[data-adhd]'); if (adhd) { const on = adhd.dataset.adhd === '1'; await act(() => api('/api/adhd', { method:'POST', body:{ on } }), on ? 'Режим СДВГ включён' : 'Режим СДВГ выключен', ['state']); return; }
  // Поздравления с днём рождения: переключатель, режим, возврат из исключений.
  const bdo = t.closest('[data-bd-on]'); if (bdo) { const on = bdo.dataset.bdOn === '1'; await act(() => api('/api/birthdays', { method:'POST', body:{ on } }), on ? 'Поздравления включены' : 'Поздравления выключены', ['birthdays']); return; }
  const bdm = t.closest('[data-bd-mode]'); if (bdm) { await act(() => api('/api/birthdays', { method:'POST', body:{ mode: bdm.dataset.bdMode } }), '', ['birthdays']); return; }
  const bdu = t.closest('[data-bd-unex]'); if (bdu) { await act(() => api(`/api/birthdays/exclude/${bdu.dataset.bdUnex}`, { method:'DELETE' }), 'Вернул в список', ['birthdays']); return; }
  if (t.closest('[data-gpt-logout]')) { await act(() => api('/api/gpt/logout', { method:'POST', body:{} }), 'GPT отключён', ['state']); return; }
  // Банк идей (7.12.2026): пост конкурента в банк, идея в пост для сети или в сценарий (пишет агент контента).
  const mtk = t.closest('[data-mkt-take]'); if (mtk) { await act(() => api(`/api/mkt/top/${mtk.dataset.mktTake}/idea`, { method:'POST', body:{} }), 'В банке идей', ['mkt']); return; }
  const mtp = t.closest('[data-mkt-topost]'); if (mtp) { await act(() => api(`/api/mkt/video/${mtp.dataset.mktTopost}/post`, { method:'POST', body:{ network: mtp.dataset.net } }), 'Агент пишет пост, он встанет на одобрение', ['mkt']); return; }
  const mts = t.closest('[data-mkt-toscript]'); if (mts) { await act(() => api(`/api/mkt/video/${mts.dataset.mktToscript}/script`, { method:'POST', body:{} }), 'Агент пишет сценарий, он появится в «Шортс и рилсы»', ['mkt']); return; }
  const mvd = t.closest('[data-mkt-vid]'); if (mvd) { await act(() => api(`/api/mkt/video/${mvd.dataset.mktVid}`, { method:'PATCH', body:{ status: mvd.dataset.to } }), '', ['mkt']); return; }
  const mkv = t.closest('[data-mkt-mv]'); if (mkv) { await act(() => api(`/api/mkt/tasks/${mkv.dataset.mktMv}`, { method:'PATCH', body:{ status: mkv.dataset.to } }), '', ['mkt']); return; }
  const pr2 = t.closest('[data-post-raw]'); if (pr2) { S.ui.postRaw = Number(pr2.dataset.postRaw) || pr2.dataset.postRaw; return renderDrawer(); }
  if (t.closest('[data-skip]')) { $('#page').focus(); return; }
  if (t.closest('[data-close]')) return closeDrawer();
  if (t.closest('[data-back]')) return backOrClose();
  if (t.closest('#eye')) { setEye(!S.money); toast(S.money ? 'Суммы показаны' : 'Суммы скрыты'); return; }
  // The bell and the «Ждёт тебя» tile open the first decision in full.
  if (t.closest('#bell')) { e.preventDefault(); openNotif(); return; }
  // Edit everything: agents, projects, stages, deals, todos, schedule, posts, notes.
  const me = t.closest('[data-member-edit]'); if (me) { const p = (D.projects || []).find((x) => String(x.id) === me.dataset.memberEdit); if (p) openMemberEdit(p); return; }
  const mn = t.closest('[data-member-new]'); if (mn) { openMemberEdit(null, mn.dataset.memberNew); return; }
  const mr = t.closest('[data-member-restore]'); if (mr) { await act(() => api(`/api/team/${mr.dataset.memberRestore}`, { method:'POST', body:{ archived:false } }), 'Вернул из архива', ['projects', 'team']); return; }
  const mp = t.closest('[data-member-purge]'); if (mp) { const p = (D.projects || []).find((x) => String(x.id) === mp.dataset.memberPurge); if (p && await ask(`Удалить «${empName(p)}» навсегда? Вся история запусков и чат удалятся, это не отменить.`)) await act(() => api(`/api/projects/${p.id}`, { method:'DELETE' }), 'Удалено', ['projects', 'team']); return; }
  const se = t.closest('[data-stage-edit]'); if (se) { openStageEdit(se.dataset.stageEdit); return; }
  if (t.closest('[data-stage-add]')) { openStageEdit(null); return; }
  if (t.closest('[data-stage-list]')) { openDrawer({ type:'stages' }); return; }
  const de = t.closest('[data-deal-edit]'); if (de) { if (!D.crmPosts) await load(['crmPosts']).catch(() => {}); openDealEdit(de.dataset.dealEdit); return; }
  const sp = t.closest('[data-step]'); if (sp) { openStepEdit(sp.dataset.step); return; }
  const wo = t.closest('[data-why-open]'); if (wo) { openDrawer({ type:'why', id: wo.dataset.whyOpen, back: S.drawer }); return; }
  const wy = t.closest('[data-why]'); if (wy) { setWhy(wy.dataset.id, wy.dataset.why, wy.dataset.whyT); return; }
  const st2 = t.closest('[data-sched-tog]'); if (st2) { const on = st2.dataset.on !== '1'; await act(() => api(`/api/tasks/${st2.dataset.schedTog}`, { method:'PATCH', body:{ enabled: on ? 1 : 0 } }), on ? 'Задача включена' : 'Задача на паузе', ['tasks']); return; }
  const sc = t.closest('[data-sched-edit]'); if (sc) { openSchedEdit(sc.dataset.schedEdit); return; }
  if (t.closest('[data-sched-new]')) { if (!D.projects) await load(['projects']); openSchedEdit(null); return; }
  const sr = t.closest('[data-sched-run]'); if (sr) { await act(() => api(`/api/tasks/${sr.dataset.schedRun}/run`, { method:'POST' }), 'Запустил, итог придёт в чат', ['tasks']); return; }
  const outRec = t.closest('[data-out-reconcile]');
  if (outRec) {
    const delivered = outRec.dataset.outReconcile === 'yes';
    if (!await ask(delivered ? 'Подтвердить, что отправка есть в исходящих?' : 'Подтвердить, что отправки нет? Сейчас ничего не отправится.')) return;
    await act(() => api('/api/outbox/' + encodeURIComponent(outRec.dataset.id) + '/reconcile', {method:'POST',body:{delivered}}), 'Статус обновлён', ['outbox']); return;
  }
  const recSend = t.closest('[data-reconcile]');
  if (recSend) {
    const delivered = recSend.dataset.reconcile === 'yes';
    if (!await ask(delivered ? 'Подтвердить: ответ уже есть в исходной переписке?' : 'Подтвердить: в исходной переписке ответа нет? Сейчас ничего не отправится.')) return;
    await act(() => api('/api/inbox/' + encodeURIComponent(recSend.dataset.id) + '/reconcile', {method:'POST',body:{delivered}}), 'Статус обновлён', ['inboxAll']); return;
  }
  const mrw = t.closest('[data-memory-review]');
  if (mrw) {
    const approve = mrw.dataset.memoryReview === 'approve', n = D.memory?.pending?.find((x) => (x.file || x.name) === mrw.dataset.id);
    if (!n || !await ask(approve ? 'Принять «' + clean(n.title || n.name) + '»?\n' + clean(n.body, true) + (n.replaces?.length ? '\n\nЗаменит: ' + n.replaces.join(', ') : '') : 'Отклонить это предложение?')) return;
    await act(() => api('/api/memory/pending/' + encodeURIComponent(mrw.dataset.id) + (approve ? '/approve' : ''), {method:approve ? 'POST' : 'DELETE'}), approve ? 'Принято' : 'Отклонено', ['memory', 'home']); return;
  }
  const nd = t.closest('[data-note-del]'); if (nd) { const name = nd.dataset.noteDel; if (await ask('Удалить эту заметку из памяти? ИИ перестанет её помнить.')) { const ok = await act(() => api(`/api/memory/${encodeURIComponent(name)}`, { method:'DELETE' }), 'Заметка удалена', ['memory']); if (ok) closeDrawer(); } return; }
  if (t.closest('[data-edit-del]') && EDIT?.del) { const d0 = EDIT.del, keys = EDIT.reload || []; if (await ask(d0.ask)) { const ok = await act(d0.run, d0.ok || 'Удалено', keys); if (ok) closeDrawer(); } return; }
  const nfg = t.closest('[data-nfgo]'); if (nfg) { go(nfg.dataset.nfgo); return; }
  if (t.closest('[data-hint]')) { S.ui.hintsBy = { ...S.ui.hintsBy, [S.route]: !hintsOn() }; return render({ calm:true }); }
  if (t.closest('[data-route-back]')) { if (routeSnapshots.size) history.back(); else go(S.route); return; }
  const nav = t.closest('[data-nav]'); if (nav) { e.preventDefault(); $('#sres').classList.remove('on'); return go(nav.dataset.nav); }
  const retry = t.closest('[data-retry]'); if (retry) { const keys = retry.dataset.retry.split(',').filter((k) => EP[k]); keys.forEach((k) => { delete S.err[k]; }); render({ calm:true }); await load(keys); return render({ calm:true }); }
  const tlr = t.closest('[data-tl]'); if (tlr) { delete S.tlErr[tlr.dataset.tl]; renderDrawer(); return loadTimeline(Number(tlr.dataset.tl)); }
  const rq = t.closest('[data-recall-q]'); if (rq) { const q = $('#q').value.trim(); $('#sres').classList.remove('on'); go('memory'); if (q) runRecall(q); return; }
  if (t.closest('[data-zl]')) { openDrawer({ type:'zl' }); await load(['zalo']); renderDrawer(); if (['qr', 'connecting'].includes(D.zalo?.state)) zlWatch(); return; }
  if (t.closest('[data-zl-link]')) { const ok = await act(() => api('/api/zalo/link', { method:'POST', body:{} }), null, ['zalo']); if (ok) { renderDrawer(); zlWatch(); } return; }
  if (t.closest('[data-zl-unlink]')) { if (await ask('Отвязать Zalo? Новые сообщения перестанут приходить во «Входящие».')) await act(() => api('/api/zalo/unlink', { method:'POST', body:{} }), 'Zalo отвязан', ['zalo'], () => renderDrawer()); return; }
  if (t.closest('[data-wa]')) { openDrawer({ type:'wa' }); await load(['wa']); renderDrawer(); if (['qr', 'connecting'].includes(D.wa?.state)) waWatch(); return; }
  if (t.closest('[data-wa-link]')) { const ok = await act(() => api('/api/whatsapp/link', { method:'POST', body:{} }), null, ['wa']); if (ok) { renderDrawer(); waWatch(); } return; }
  if (t.closest('[data-wa-unlink]')) { if (await ask('Отвязать WhatsApp? Новые сообщения перестанут приходить во «Входящие».')) await act(() => api('/api/whatsapp/unlink', { method:'POST', body:{} }), 'WhatsApp отвязан', ['wa'], () => renderDrawer()); return; }
  const linkDeal = t.closest('[data-inb-deal]'); if (linkDeal) return openDrawer({ type:'deal', id:linkDeal.dataset.inbDeal, originMsg:linkDeal.dataset.msg, back:S.drawer?.type === 'msg' ? { ...S.drawer } : null });
  if (t.closest('[data-crm-clear]')) { S.ui.crmFilter = null; history.replaceState(history.state, '', '#crm'); S.address = 'crm'; return render({ calm:true }); }
  const fk = t.closest('[data-fin-kind]'); if (fk) { S.ui.finKind = fk.dataset.finKind; return render({ calm:true }); }
  const ib = t.closest('[data-inb]'); if (ib) return openMsg(ib.dataset.inb);
  if (t.closest('[data-inbclose]')) { S.ui.inb.sel = null; return render({ calm:true }); }
  if (t.closest('[data-inbread]')) { await act(readAll, 'Всё прочитано', ['inboxAll']); return; }
  const isd = t.closest('[data-inbsend]'); if (isd) {
    const id = isd.dataset.inbsend, url = `/api/inbox/${encodeURIComponent(id)}`;
    return once(`[data-inbsend="${CSS.escape(id)}"]`, async () => {
      const i = await act(() => api(url));
      if (typeof i?.draft !== 'string' || !i.draft.trim() || !['new', 'routed', 'error'].includes(i.status)) return;
      const draft = i.draft.trim(), prompt = `Отправить ${clean(i.name) || 'собеседнику'}:\n\n${draft}`;
      // A long native Telegram confirmation may not display; review it in the editor instead.
      if (prompt.length > 240) return openMsg(id);
      if (await ask(prompt)) {
        await sendReply(id, draft);
      }
    });
  }
  const isk = t.closest('[data-inbskip]'); if (isk) {
    const ids = isk.dataset.inbskip.split(',').filter(Boolean);
    await act(async () => { for (const id of ids) await api(`/api/inbox/${id}/ignore`, { method:'POST' }); }, ids.length > 1 ? `Пропустил ${ids.length}` : 'Пропустил', ['inboxAll']);
    return;
  }
  const ibc = t.closest('[data-inbch]'); if (ibc) { S.ui.inb.ch = ibc.dataset.inbch; return render({ calm:true }); }
  const ibs = t.closest('[data-inbst]'); if (ibs) { S.ui.inb.st = ibs.dataset.inbst; return render({ calm:true }); }
  if (t.closest('[data-ign]')) { openDrawer({ type:'ign' }); await load(['chats']); renderDrawer(); return; }
  const igt = t.closest('[data-ignt]'); if (igt) { const on = igt.dataset.on === '1'; await act(() => api('/api/chats/ignore', { method:'POST', body:{ chat_id: igt.dataset.ignt, on } }), on ? 'Чат игнорируется' : 'Чат снова приходит', ['chats', 'inboxAll']); return; }
  const igc = t.closest('[data-ignchat]'); if (igc) { if (await ask('Игнорировать этот чат? Его сообщения перестанут приходить. Вернуть можно во «Входящих» → «Игнорируемые чаты».')) { const ok = await act(() => api('/api/chats/ignore', { method:'POST', body:{ chat_id: igc.dataset.ignchat, on:true } }), 'Чат игнорируется', ['inboxAll', 'chats']); if (ok) closeDrawer(); } return; }
  if (t.closest('[data-inbpromo]')) { S.ui.inb.promo = !S.ui.inb.promo; return render({ calm:true }); }
  const sg = t.closest('[data-suggest]'); if (sg) {
    const id = sg.dataset.suggest; S.past[`draft${id}`] = { busy:true }; refreshMsg();
    try { const r = await api(`/api/inbox/${id}/suggest`, { method:'POST', body:{} }); S.past[`draft${id}`] = { text: String(r?.text || r?.draft || r?.reply || '') }; }
    catch (e) { S.past[`draft${id}`] = {}; if (!(e instanceof AuthError)) toast(e.message, true); }
    const ta = $(`#rpm${CSS.escape(id)}`); if (ta) ta.value = S.past[`draft${id}`].text || ta.value;
    return refreshMsg();
  }
  const ao = t.closest('[data-askopen]'); if (ao) return openDecision(ao.dataset.askopen);
  const ch = t.closest('[data-choice]'); if (ch) {
    const a = asked().find((x) => String(x.id) === ch.dataset.ask); if (!a) return;
    const choice = a.choices[Number(ch.dataset.choice)];
    // The answer leaves after 5 seconds; «Отменить» brings the question back untouched.
    return sendLater(a, choice);
  }
  const stop = t.closest('[data-stop]'); if (stop) { const id = stop.dataset.stop; return once(`[data-stop="${CSS.escape(id)}"]`, () => act(() => api(`/api/runs/${id}/stop`, { method:'POST' }), 'Остановил', ['state', 'home', 'projects'])); }
  const ex = t.closest('[data-expand]'); if (ex) { S.expanded.add(ex.dataset.expand); document.getElementById(ex.dataset.expand)?.classList.remove('cut'); ex.remove(); return; }
  const ss = t.closest('[data-stage-set]'); if (ss) return changeStage(ss.dataset.id, ss.dataset.stageSet);
  const tf = t.closest('[data-task-for]'); if (tf) return openProject(tf.dataset.taskFor, '#pmsg');
  const ci = t.closest('[data-calitem]'); if (ci) {
    const v = ci.dataset.calitem, k = v.slice(0, v.indexOf(':')), id = v.slice(v.indexOf(':') + 1);
    const back = S.drawer?.type === 'day' ? { type:'day', id:S.drawer.id, scope:S.drawer.scope } : null;
    const d = k === 'deal' || k === 'post' ? { type:k, id } : { type:'item', kind:k, id };
    return openDrawer({ ...d, back });
  }
  const pr = t.closest('[data-proj]'); if (pr) { $('#sres').classList.remove('on'); return openProject(pr.dataset.proj); }
  const dl = t.closest('[data-deal]'); if (dl) { $('#sres').classList.remove('on'); return openDrawer({ type:'deal', id: dl.dataset.deal }); }
  const a = t.closest('[data-act]');
  if (a) {
    const k = a.dataset.act;
    if (k === 'meet-close') return once(`[data-act="meet-close"]`, () => act(() => api(`/api/meetings/${a.dataset.id}/close`, { method:'POST' }), 'Ведущий подводит итог', ['meet']));
    // Конвейер на Главной: пауза и запуск, этап сейчас, ответ по рекламе.
    if (k === 'pipe-on') return once('[data-act="pipe-on"]', () => act(() => api('/api/pipeline', { method:'PUT', body:{ on: a.dataset.on === '1' } }), a.dataset.on === '1' ? 'Конвейер запущен' : 'Конвейер на паузе', ['pipeline']));
    if (k === 'pipe-run') return once(`[data-act="pipe-run"][data-stage="${a.dataset.stage}"]`, () => act(() => api(`/api/pipeline/${a.dataset.stage}/run`, { method:'POST' }), 'Агент взялся за этап', ['pipeline']));
    if (k === 'pipe-camp') return once(`[data-act="pipe-camp"][data-id="${a.dataset.id}"]`, () => act(() => api(`/api/mkt/campaigns/${a.dataset.id}`, { method:'PATCH', body:{ status: a.dataset.to } }), { одобрена:'Одобрено', отказ:'Отклонено', идёт:'Отмечено: запущена', стоп:'Остановлено' }[a.dataset.to] || 'Готово', ['pipeline']));
    if (k === 'meet') { openDrawer({ type:'meet', place: a.dataset.place || '', stick:true }); if (!S.data.meet) { await load(['meet']); renderDrawer(); } return; }
    if (k === 'new-deal') { if (!D.crm) await load(['crm']); return openDrawer({ type:'new' }); }
    if (k === 'focus-msg') return $('#pmsg')?.focus();
    if (k === 'more-ops') { S.ui.ops += 40; return render({ calm:true }); }
    if (k === 'more-notes') { S.ui.notes += 30; return render({ calm:true }); }
    if (k === 'recall-clear') { S.recall = null; return render({ calm:true }); }
    if (k === 'recall-again' && S.recall) return runRecall(S.recall.q);
    if (k === 'stop-all') { if (await ask('Остановить все сессии и поставить автоматику на паузу?')) await once('[data-act="stop-all"]', () => act(() => api('/api/stop-all', { method:'POST' }), 'Всё остановлено', ['state', 'home', 'projects'])); return; }
    if (k === 'resume') return once('[data-act="resume"]', () => act(() => api('/api/resume', { method:'POST' }), 'Автоматика включена', ['state']));
    if (k === 'install') return installApp();
    if (k === 'push-on') return pushOn();
    if (k === 'push-off') return pushOff();
    if (k === 'push-reload') { PWA.err = ''; render({ calm:true }); return pushStatus(); }
    if (k === 'push-test') return once('[data-act="push-test"]', () => act(() => api('/api/push/test', { method:'POST' }), 'Отправил, уведомление придёт через пару секунд'));
    if (k === 'copy-url') { const url = dashboardUrl().href; try { await navigator.clipboard.writeText(url); toast('Адрес скопирован'); } catch { toast(url); } return; }
  }
  const pf = t.closest('[data-pref]'); if (pf) return pushPref(pf.dataset.pref);
  const seEnd = t.closest('[data-session-end]');
  if (seEnd && await ask(seEnd.dataset.current === 'true' ? 'Выйти из пульта на этом устройстве?' : 'Завершить вход в пульт на этом устройстве?')) {
    await act(() => api('/api/sessions/' + encodeURIComponent(seEnd.dataset.sessionEnd), {method:'DELETE'}), 'Сессия завершена', ['sessions']); return;
  }
  const prm = t.closest('[data-push-rm]'); if (prm) { const id = prm.dataset.pushRm; await once(`[data-push-rm="${CSS.escape(id)}"]`, () => act(() => api('/api/push/remove', { method:'POST', body:{ id } }), 'Устройство убрано')); return pushStatus(); }
  // Неделя постов: клетка задаёт день и сеть, шапка дня показывает все сети, строка сети её одну.
  const mkd = t.closest('[data-mkday]'); if (mkd) { S.ui.mkday = mkd.dataset.mkday; S.ui.mknet = mkd.dataset.mknet || 'all'; return render({ calm:true }); }
  const mkn = t.closest('[data-mknet]'); if (mkn) { S.ui.mknet = mkn.dataset.mknet; return render({ calm:true }); }
  const mt = t.closest('[data-mtype]'); if (mt) { S.ui.mtype = mt.dataset.mtype; return render({ calm:true }); }
  const nt = t.closest('[data-note]'); if (nt) return openDrawer({ type:'note', id: nt.dataset.note });
  const rc = t.closest('[data-recall]'); if (rc) return openRecall(rc.dataset.recall);
  const ig = t.closest('[data-ignore]'); if (ig) { const id = ig.dataset.ignore; return once(`[data-ignore="${CSS.escape(id)}"]`, () => act(() => api(`/api/inbox/${id}/ignore`, { method:'POST' }), 'Пропустил', ['inboxAll'], () => { if (String(S.ui.inb.sel) !== String(id)) S.gone.add(`i${id}`); render({ calm:true }); })); }
  const pb = t.closest('[data-publish]'); if (pb) {
    const id = pb.dataset.publish, sel = `[data-publish="${CSS.escape(id)}"]`;
    if (inflight.has(sel) || !(await ask('Опубликовать этот пост сейчас?'))) return;
    return once(sel, () => act(() => api(`/api/content/posts/${id}/publish`, { method:'POST' }), 'Отправил в публикацию', ['content']));
  }
  const tlEarlier = t.closest('[data-tl-earlier]'); if (tlEarlier) return loadEarlierTimeline(Number(tlEarlier.dataset.tlEarlier));
  const pm = t.closest('[data-past]'); if (pm) return loadPast(Number(pm.dataset.past));
  const dv = t.closest('[data-dview]'); if (dv) { S.ui.dview = dv.dataset.dview; return render({ calm:true }); }
});
// Optimistic: the card moves at once and goes back if the server says no. One move per deal at a time.
export function changeStage(id, stage) {
  const c = clients().find((x) => String(x.id) === String(id)); if (!c || c.stage === stage) return null;
  // A refusal (the «Не сложилось» column or «Отказ») first asks why; the reason is the stage or a note.
  if (stage === 'lost') { openDrawer({ type:'why', id: c.id, back: S.drawer?.type === 'deal' ? S.drawer : null }); return null; }
  return once(`[data-stage-set][data-id="${CSS.escape(String(id))}"]`, async () => {
    const prev = c.stage; c.stage = stage; render({ calm:true }); renderDrawer();
    const ok = await act(() => api(`/api/crm/${id}`, { method:'POST', body:{ stage } }), `Перенёс в «${stageOf(stage).name}»`);
    if (!ok) { c.stage = prev; render({ calm:true }); renderDrawer(); }
  });
}
document.addEventListener('input', (e) => {
  if (e.target.matches?.('[data-mess-q]')) { S.ui.messQ = e.target.value; if (S.drawer?.type === 'mess') renderDrawer(); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f).entries());
  const kind = f.dataset.form, id = f.dataset.id || '';
  const str = (v) => String(v || '').trim();
  if (kind === 'recall') { const q = str(fd.q); if (q) runRecall(q); return; }
  if (kind === 'edit' && EDIT) {
    const err = f.querySelector('#edErr'), miss = EDIT.fields.find((x) => x.req && !str(fd[x.k]));
    if (miss) { err.textContent = `Заполни поле «${miss.label}»`; f.querySelector(`[name="${miss.k}"]`)?.focus(); return; }
    err.textContent = '';
    const vals = Object.fromEntries(EDIT.fields.map((x) => [x.k, x.type === 'textarea' ? String(fd[x.k] ?? '') : str(fd[x.k])]));
    const spec = EDIT, ok = await once('form[data-form="edit"] [type="submit"]', () => act(() => spec.save(vals), spec.ok || 'Сохранено', spec.reload || []));
    if (ok && EDIT === spec) closeDrawer();
    return;
  }
  // The form can be re-rendered while the request runs: clear the live inputs by their data-keep names.
  const keepNames = [...f.querySelectorAll('[data-keep]')].map((el) => el.dataset.keep);
  const clear = () => keepNames.forEach((k) => document.querySelectorAll(`[data-keep="${CSS.escape(k)}"]`).forEach((el) => { el.value = ''; }));
  const sel = `form[data-form="${kind}"]${id ? `[data-id="${CSS.escape(id)}"]` : ''} [type="submit"]`;
  await once(sel, async () => {
    if (kind === 'bd-ex') {
      const q = str(fd.q); if (!q) return;
      await act(() => api('/api/birthdays/exclude', { method:'POST', body:{ q } }), 'Не будем поздравлять', ['birthdays'], clear);
    } else if (kind === 'todo') {
      const title = str(fd.title); if (!title) return;
      await act(() => api('/api/todos', { method:'POST', body:{ title } }), '', ['todos'], clear);
    } else if (kind === 'meet-say') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/meetings/${id}/say`, { method:'POST', body:{ text } }), '', ['meet'], clear);
    } else if (kind === 'meet') {
      await act(() => api('/api/meetings', { method:'POST', body:{ extra: str(fd.extra), place: id } }), 'Собрание началось', ['meet'], clear);
    } else if (kind === 'mkt-add') {
      const title = str(fd.title); if (!title) return;
      const owner = str(fd.owner), dept = id === 'head' ? ((mktStaff().find(([n]) => n === owner) || [])[1] || 'head') : id;
      await act(() => api('/api/mkt/tasks', { method:'POST', body:{ dept, title, owner } }), 'Задача добавлена', ['mkt'], clear);
    } else if (kind === 'mkt-plan') {
      const all = new FormData(f), n = (v) => (str(v) === '' ? undefined : Number(v));
      const body = { period: str(fd.period), currency: str(fd.currency), targets: { spend: n(fd.spend), qualified: n(fd.qualified), revenue: n(fd.revenue) },
        allSources: Boolean(fd.allSources), sources: all.getAll('sources'), qualifiedStages: all.getAll('qualifiedStages'), expensesComplete: Boolean(fd.expensesComplete) };
      await act(() => api('/api/mkt/plan', { method:'PUT', body }), 'План сохранён', ['state', 'mkt']);
    } else if (kind === 'mkt-post-edit') {
      const text = str(fd.text), approve = e.submitter?.value === 'одобрен'; if (!text) return;
      await act(() => api(`/api/mkt/posts/${id}`, { method:'PATCH', body:{ text, ...(approve ? { status:'одобрен' } : {}) } }), approve ? 'Сохранено и одобрено' : 'Текст сохранён', ['mkt']);
    } else if (kind === 'mkt-idea') {
      const title = str(fd.title); if (!title) return;
      await act(() => api('/api/mkt/video', { method:'POST', body:{ title, hook: str(fd.hook) } }), 'Идея в банке', ['mkt'], clear);
    } else if (kind === 'mkt-cover') {
      await act(() => api(`/api/mkt/posts/${id}/cover`, { method:'POST', body:{ prompt: str(fd.prompt) } }), 'GPT рисует обложку', ['mkt']);
    } else if (kind === 'mkt-post-stats') {
      const n = (v) => (str(v) === '' ? undefined : Number(v));
      await act(() => api(`/api/mkt/posts/${id}`, { method:'PATCH', body:{ status:'вышел', url: str(fd.url) || undefined, views: n(fd.views), reactions: n(fd.reactions), leads: n(fd.leads) } }), 'Пост отмечен вышедшим', ['mkt']);
    } else if (kind === 'ask') {
      const prompt = str(fd.prompt), a = asked().find((x) => String(x.id) === String(id)); if (!prompt || !a) return;
      clear(); sendLater(a, prompt);
    } else if (kind === 'msg' && e.submitter?.value === 'gpt') {
      // «Спросить GPT»: пустое поле значит «что думаешь о последнем ответе».
      await act(() => api(`/api/projects/${id}/gpt`, { method:'POST', body:{ prompt: str(fd.prompt) } }), 'Спросил GPT', [], () => { clear(); loadTimeline(Number(id)); });
    } else if (kind === 'msg') {
      const prompt = str(fd.prompt); if (!prompt) return;
      await act(() => api(`/api/projects/${id}/message`, { method:'POST', body:{ prompt } }), 'Отправил', [], () => { clear(); loadTimeline(Number(id)); });
    } else if (kind === 'reply') {
      const text = str(fd.text); if (!text) return;
      await sendReply(id, text, () => { clear(); if (S.drawer?.type === 'msg') closeDrawer(); render({ calm:true }); });
    } else if (kind === 'why') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/crm/${id}`, { method:'POST', body:{ stage:'lost', note:`Причина отказа: ${text}` } }), 'Причина сохранена', ['crm'], () => { clear(); if (S.drawer?.type === 'why') backOrClose(); });
    } else if (kind === 'note') {
      const text = str(fd.text); if (!text) return;
      await act(() => api(`/api/crm/${id}/note`, { method:'POST', body:{ text } }), 'Заметка сохранена', ['crm'], clear);
    } else if (kind === 'sched') {
      const at = fd.at ? new Date(fd.at).getTime() : NaN;
      if (!(at > Date.now() + 60000)) { toast('Выбери время в будущем', true); return; }
      await act(() => api(`/api/content/posts/${id}/schedule`, { method:'POST', body:{ at } }), `В плане на ${new Date(at).toLocaleString('ru', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' })}`, ['content']);
    } else if (kind === 'deal') {
      const amount = fd.amount === '' || fd.amount == null ? null : Number(fd.amount);
      const body = { name: str(fd.name), company: str(fd.company), contact: str(fd.contact), stage: fd.stage, amount: Number.isFinite(amount) ? amount : null, currency: fd.currency || 'RUB', source: str(fd.source), next_step: str(fd.next_step), next_at: fd.next_at ? Date.parse(`${fd.next_at}T10:00`) : null };
      if (!body.name) return;
      await act(() => api('/api/crm', { method:'POST', body }), 'Сделка добавлена', ['crm'], () => { clear(); closeDrawer(); });
    }
  });
});
document.addEventListener('keydown', (e) => {
  // Chat boxes send on Enter; Shift+Enter is a new line. Not while an input method is composing a word.
  if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.isComposing && e.keyCode !== 229 && e.target.matches?.('textarea')) {
    const f = e.target.closest('form[data-form]');
    if (f && ['msg', 'ask', 'reply', 'meet-say'].includes(f.dataset.form)) {
      e.preventDefault();
      if (e.target.value.trim()) f.requestSubmit();
      return;
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') { if (S.menu) { closeMenu(true); return; } backOrClose(); $('#sres').classList.remove('on'); }
  // Arrow keys move through the open menu.
  if (S.menu && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    const bs = [...document.querySelectorAll('#menu button')], i = bs.indexOf(document.activeElement);
    e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus();
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-deal][tabindex], [role="button"][data-deal]') && !e.target.matches('button')) { e.preventDefault(); openDrawer({ type:'deal', id: e.target.dataset.deal }); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('article[data-proj]')) { e.preventDefault(); openProject(e.target.dataset.proj); }
  if (e.key === 'Tab') {
    const dr = $('.drawer'); if (!dr) return;
    const f = [...dr.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => x.getClientRects().length); if (!f.length) return;
    // Focus that slipped out of the open drawer (a re-render, a click on the scrim) is pulled back in.
    if (!dr.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); return; }
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
});
// Drag a deal card onto another stage column (desktop); on the phone the drawer's stage buttons do it.
document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.dc[data-deal]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.deal); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); });
document.addEventListener('dragend', (e) => { e.target.closest?.('.dc')?.classList.remove('dragging'); document.querySelectorAll('.col.over').forEach((x) => x.classList.remove('over')); });
document.addEventListener('dragover', (e) => { const col = e.target.closest?.('.col[data-stage]'); if (!col) return; e.preventDefault(); document.querySelectorAll('.col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
document.addEventListener('drop', (e) => { const col = e.target.closest?.('.col[data-stage]'); if (!col) return; e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); if (id) changeStage(id, col.dataset.stage); });
// On the phone the field is narrow: a short placeholder instead of «Поиск по г…» (audit 4.12.2026).
{ const mq = matchMedia('(max-width:760px)'), ph = () => { $('#q').placeholder = mq.matches ? 'Поиск' : 'Поиск по пульту'; }; ph(); mq.addEventListener('change', ph); addEventListener('resize', ph, { passive:true }); }
$('#q').addEventListener('input', (e) => search(e.target.value));
document.addEventListener('change', (e) => { const t = e.target.closest?.('[data-bd-time]'); if (t && t.value) act(() => api('/api/birthdays', { method:'POST', body:{ time: t.value } }), 'Время сохранено', ['birthdays']); });
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('sys-more')) S.ui.sysMore = e.target.open; }, true);
$('#q').addEventListener('focus', () => { const miss = ['crm', 'projects'].filter((k) => !S.data[k]); if (miss.length) load(miss).then(() => search($('#q').value)); });
window.addEventListener('hashchange', () => setRoute(location.hash.slice(1) || 'home', true));

/* Grain over the background so it reads as a photo */
(function noise() {
  const c = $('#noise'), s = 180; c.width = s; c.height = s;
  const x = c.getContext('2d'), d = x.createImageData(s, s);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  c.style.width = '100%'; c.style.height = '100%';
  c.style.background = `url(${c.toDataURL()})`; c.width = 1; c.height = 1;
})();
