// Pult: UI state and data endpoints.

/* ================= State ================= */
export const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
export const S = {
  route:'home', data:{}, err:{}, busy:{}, optionalMissing:new Set(), money: LS.get('mf_money') === '1',
  ui:{ dview:'board', ops:40, mtype:'all', notes:30,
    inb:{ ch:'all', st:'all', promo:false } },
  recall:null, past:{}, photos:{}, drawer:null, tl:{}, tlErr:{}, expanded:new Set(), gone:new Set(), authShown:false, menu:null,
};
export const EP = { outbox:'/api/outbox/uncertain', sessions:'/api/sessions', home:'/api/home', state:'/api/state', crm:'/api/crm', finance:'/api/finance', worklog:'/api/worklog', projects:'/api/projects', tasks:'/api/tasks', trading:'/api/trading', memory:'/api/memory', inbox:'/api/inbox', inboxAll:'/api/inbox?filter=all&limit=300&lite=1', wa:'/api/whatsapp/status', web:'/api/webchats/status', team:'/api/team', notif:'/api/push/feed', zalo:'/api/zalo/status', contacts:'/api/contacts', chats:'/api/chats', log:'/api/log', agenda:'/api/agenda', crmPosts:'/api/crm/posts', mkt:'/api/mkt', school:'/api/school', meet:'/api/meetings', social:'/api/social', reminders:'/api/reminders', pipeline:'/api/pipeline' };
// Every employees row needs the projects and the open questions (for «ждёт тебя»).
export const TEAMK = ['projects', 'home', 'team'];
export const OPTIONAL_FEATURES = { agenda:'agenda', reminders:'agenda', mkt:'marketing', social:'marketing', trading:'trading',
  crm:'crm', crmPosts:'crm', wa:'whatsapp', zalo:'zalo', web:'webchats' };
// Live events → the data they make stale.
export const EV_KEYS = { outbox:['outbox'], run:['home', 'state', 'projects', 'worklog', 'meet', 'pipeline'], project:['projects', 'team'], crm:['crm', 'pipeline'], inbox:['home', 'inbox', 'inboxAll'], whatsapp:['wa'], zalo:['zalo'], notif:['notif'], finance:['finance', 'mkt'], task:['tasks'], kv:['state'], telegram:['state'], tunnel:['state'], mail:['state'], memory:['memory'], contact:['contacts'], log:['log'], trading:['trading'], agenda:['agenda', 'reminders'], calendar:['agenda'], event:['agenda'], mkt:['mkt', 'pipeline'], gpt:['state'], meeting:['meet'], pipeline:['pipeline'] };
