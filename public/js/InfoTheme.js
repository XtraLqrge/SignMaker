(() => {
  const root = document.documentElement;
  const themeKey = 'signMaker.interfaceThemeMode';
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  let themeMode = 'dark';
  let themeButton;

  function applyTheme() {
    const light = themeMode === 'system' ? !systemTheme.matches : themeMode === 'light';
    root.dataset.theme = light ? 'light' : 'dark';
    if (!themeButton) return;

    const label = light ? 'Switch to dark theme' : 'Switch to light theme';
    themeButton.title = label;
    themeButton.setAttribute('aria-label', label);
    themeButton.querySelector('.sun').toggleAttribute('hidden', light);
    themeButton.querySelector('.moon').toggleAttribute('hidden', !light);
  }

  function syncTheme() {
    try { themeMode = localStorage.getItem(themeKey) || 'dark'; } catch {}
    applyTheme();
  }

  syncTheme();
  systemTheme.addEventListener('change', applyTheme);
  window.addEventListener('storage', event => {
    if (event.key === themeKey || event.key === null) syncTheme();
  });
  window.addEventListener('pageshow', syncTheme);
  document.addEventListener('DOMContentLoaded', () => {
    themeButton = document.getElementById('theme-button');
    if (!themeButton) return;
    themeButton.addEventListener('click', () => {
      themeMode = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(themeKey, themeMode); } catch {}
      applyTheme();
    });
    applyTheme();
  });
})();
