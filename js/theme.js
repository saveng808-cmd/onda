// Se ejecuta antes de pintar para que no se vea un destello con otro tema.
(function () {
  var theme = 'auto';
  try { theme = JSON.parse(localStorage.getItem('onda.settings') || '{}').theme || 'auto'; } catch (e) { /* sin ajustes */ }
  var dark = matchMedia('(prefers-color-scheme: dark)');
  window.applyTheme = function (name) {
    theme = name || theme;
    document.documentElement.dataset.theme = theme === 'auto' ? (dark.matches ? 'noche' : 'aluminio') : theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || meta.content;
  };
  window.applyTheme();
  dark.addEventListener('change', function () { window.applyTheme(); });
  addEventListener('DOMContentLoaded', function () { window.applyTheme(); });
})();
