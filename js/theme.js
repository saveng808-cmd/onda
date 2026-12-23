// Pone el color elegido antes de pintar, para que no haya destellos.
(function () {
  window.applyAccent = function (name) {
    if (!name) {
      try { name = JSON.parse(localStorage.getItem('onda.settings') || '{}').accent; } catch (e) { /* sin ajustes */ }
    }
    document.documentElement.dataset.accent = name || 'coral';
  };
  window.applyAccent();
})();
