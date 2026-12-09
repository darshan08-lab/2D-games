import { Game } from './core/Game.js';

function registerServiceWorker() {
  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:')
  ) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal if browser blocks service worker registration
    });
  }
}

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const container = document.getElementById('game-container');

  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Missing #game-canvas element.');
  }

  const game = new Game({ canvas, container });
  game.start();

  // Expose read-only runtime handle for debugging and smoke verification
  window.__STORM_SHELTER__ = game;
  registerServiceWorker();

  window.addEventListener(
    'beforeunload',
    () => {
      game.destroy();
    },
    { once: true }
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
