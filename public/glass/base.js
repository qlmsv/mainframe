// Pult: Telegram Mini App and shared constants.

export const ASSISTANT_JOB = 'Главный помощник: задачи из бота, расписание и память';
export const DEPT_NAMES = { marketing:'Маркетинг', crm:'Продажи', finance:'Деньги', other:'Аналитика и другое' };

/* ================= Telegram ================= */
export const tg = window.Telegram?.WebApp;
export const inTG = Boolean(tg?.initData);
if (inTG) {
  try { tg.ready(); tg.expand(); } catch { /* old client */ }
  // Keep Telegram's own chrome as dark as the glass, and stop a downward swipe inside a scrolled
  // drawer from collapsing the whole Mini App (Bot API 7.7+; older clients just skip it).
  try { tg.setHeaderColor?.('#3a2f28'); tg.setBackgroundColor?.('#3a2f28'); tg.disableVerticalSwipes?.(); } catch { /* old client */ }
}
