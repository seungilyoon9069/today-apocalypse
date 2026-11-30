/* =========================================================
   DIMENSION CLASH — boot
   ========================================================= */
(function () {
  'use strict';

  function start() {
    try {
      DC.load();
    } catch (e) {
      console.error('save load failed', e);
      DC.load();
    }
    DCAudio.setEnabled(DC.state.settings.sfx, DC.state.settings.bgm);
    DCUI.init();
    DCUI.nav('lobby');

    window.addEventListener('resize', () => {
      const b = window.__dcBattle;
      if (b && b.arena) b.arena.resize();
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        const b = window.__dcBattle;
        if (b && b.arena) b.arena.resize();
      }, 250);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && window.__dcBattle && !window.__dcBattle.over) {
        window.__dcBattle.paused = true;
      }
    });

    // retry an image once if the CDN hiccups (e.g. a 503 during a fresh deploy)
    document.addEventListener('error', (e) => {
      const im = e.target;
      if (!im || im.tagName !== 'IMG' || im.dataset.retry) return;
      im.dataset.retry = '1';
      const src = im.getAttribute('src');
      if (!src) return;
      setTimeout(() => {
        im.src = src + (src.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now();
      }, 700);
    }, true);

    // preload key art so the first battle has no pop-in
    ['hero_street', 'hero_bloodblade', 'hero_arcane', 'hero_paladin', 'hero_pearl', 'hero_tide', 'boss_ruin'].forEach((a) => {
      const i = new Image(); i.src = 'assets/' + a + '.webp';
    });

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
