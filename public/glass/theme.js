// Тема пульта: ставится до отрисовки, чтобы не мигал стандартный вид. Выбор в меню профиля (ui.js).
(() => {
  try {
    const t = localStorage.getItem('pult-theme');
    if (t && t !== 'base') document.documentElement.dataset.theme = t;
  } catch { /* приватный режим */ }
})();
