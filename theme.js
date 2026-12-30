// Світла чи темна тема: вибір людини, а якщо його немає — налаштування пристрою. Підключено в <head>, щоб сторінка не блимала.
if (window.self !== window.top) {
  document.documentElement.hidden = true;
  addEventListener('DOMContentLoaded', () => {
    const a = document.createElement('a'); a.href = 'https://sazexs888.github.io/prozorist/'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Відкрити «Індекс прозорості» на офіційній сторінці';
    document.body.replaceChildren(a); document.documentElement.hidden = false;
  });
}
(() => {
  const root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)');
  let saved = null; try { saved = localStorage.getItem('theme'); } catch { /* приватний режим */ }
  const apply = t => {
    root.dataset.theme = t;
    document.querySelector('.theme')?.setAttribute('aria-label', t === 'dark' ? 'Увімкнути світлу тему' : 'Увімкнути темну тему');
  };
  apply(saved || (dark.matches ? 'dark' : 'light'));
  dark.addEventListener('change', e => { if (!saved) apply(e.matches ? 'dark' : 'light'); });
  addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.theme);
    document.querySelector('.theme')?.addEventListener('click', () => {
      saved = root.dataset.theme === 'dark' ? 'light' : 'dark'; apply(saved);
      try { localStorage.setItem('theme', saved); } catch { /* не критично */ }
    });
  });
})();
