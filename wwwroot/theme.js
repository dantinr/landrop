'use strict';

(() => {
  const storageKey = 'landrop-theme';
  const themeColors = { pop: '#fffaf0', hacker: '#0a130e' };
  const root = document.documentElement;
  const defaultTheme = root.dataset.theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const colorScheme = document.querySelector('meta[name="color-scheme"]');

  function applyTheme(preference) {
    const theme = Object.hasOwn(themeColors, preference) ? preference : defaultTheme;
    root.dataset.theme = theme;
    themeColor.content = themeColors[theme];
    colorScheme.content = theme === 'hacker' ? 'dark' : 'light';
  }

  try { applyTheme(localStorage.getItem(storageKey)); } catch {}

  document.addEventListener('DOMContentLoaded', () => {
    const trigger = document.querySelector('#choose-theme');
    const dialog = document.querySelector('#theme-dialog');
    const options = dialog.querySelectorAll('[data-theme-choice]');

    function updateOptions() {
      for (const option of options) {
        option.setAttribute('aria-pressed', String(option.dataset.themeChoice === root.dataset.theme));
      }
    }

    updateOptions();
    trigger.addEventListener('click', () => {
      dialog.showModal();
      dialog.querySelector('[aria-pressed="true"]').focus();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    for (const option of options) {
      option.addEventListener('click', () => {
        const theme = option.dataset.themeChoice;
        applyTheme(theme);
        updateOptions();
        try { localStorage.setItem(storageKey, theme); } catch {}
        dialog.close();
      });
    }
    window.addEventListener('storage', (event) => {
      if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return;
      applyTheme(event.newValue);
      updateOptions();
    });
  }, { once: true });
})();
