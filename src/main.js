// App bootstrap: load model, build portraits, wire UI actions, run the frame loop.

import { World } from './world.js';
import { loadRaccoons, makePortraits } from './raccoons.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { audio } from './audio.js';
import { loadProgress, saveProgress } from './data.js';

async function boot() {
  const canvas = document.getElementById('scene');
  const progress = loadProgress();
  audio.muted = progress.muted;

  const label = document.getElementById('loading-label');
  const setLoad = (pct, text) => {
    document.getElementById('loading-bar').style.width = `${Math.round(pct * 100)}%`;
    if (text && label) label.textContent = text;
  };

  const world = new World(canvas);

  // Load fonts + raccoon model in parallel; theme signs use the display font.
  const fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready.catch(() => {}) : Promise.resolve();
  setLoad(0.08, 'Waking the raccoons…');
  await loadRaccoons((p) => setLoad(0.08 + p * 0.62, 'Waking the raccoons…'));
  await fontsReady;
  setLoad(0.74, 'Fitting tiny hats…');
  await new Promise((r) => setTimeout(r, 30));
  const portraits = makePortraits();
  setLoad(0.94, 'Polishing trash can lids…');
  await new Promise((r) => setTimeout(r, 30));

  const ui = new UI({ portraits, progress });
  const game = new Game({ world, ui, progress, portraits });
  window.__trashTabs = { game, world, ui, audio, progress };

  // ---------------- UI actions ----------------
  const toggleSound = () => {
    audio.unlock();
    progress.muted = !progress.muted;
    audio.setMuted(progress.muted);
    saveProgress(progress);
    ui.setMuted(progress.muted);
    if (!progress.muted) audio.play('click');
    if (game.phase === 'battle') {
      ui.setControls({ phase: 'battle', speed: game.battleSpeed, muted: progress.muted, paused: game.paused });
    }
  };

  const goMenu = () => {
    game.leave();
    game.showMenuScene();
    ui.showMenu();
  };
  const goCampaign = () => {
    game.leave();
    ui.showCampaign();
  };

  ui.on('menu-campaign', () => ui.showCampaign());
  ui.on('menu-sandbox', () => game.startSandbox());
  ui.on('menu-help', () => ui.showHelp());
  ui.on('menu-sound', toggleSound);
  ui.on('sound', toggleSound);
  ui.on('campaign-back', () => ui.showMenu());
  ui.on('campaign-select', (id) => game.startStage(id));
  ui.on('card-select', (type) => game.selectCard(type));
  ui.on('start-battle', () => game.startBattle());
  ui.on('autofill', () => game.autoFill());
  ui.on('clear', () => game.clearPlacements());
  ui.on('sell-selected', () => game.sellSelected());
  ui.on('cancel-selected', () => game.cancelSelection());
  ui.on('pause', () => game.togglePause());
  ui.on('speed', () => game.toggleSpeed());
  ui.on('leave', () => game.openLeaveModal());
  ui.on('resume', () => game.resumeFromModal());
  ui.on('close-modal', () => {
    if (game.phase === 'battle' && game.paused) game.resumeFromModal();
    else ui.closeModal();
  });
  ui.on('retry', () => { ui.closeModal(); game.retryBattle(); });
  ui.on('edit-army', () => { ui.closeModal(); game.editArmy(); });
  ui.on('next-stage', () => game.nextStage());
  ui.on('result-campaign', goCampaign);
  ui.on('quit-campaign', goCampaign);
  ui.on('quit-menu', goMenu);

  // Keyboard
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const modalOpen = !ui.el.modalRoot.classList.contains('hidden');
    if (modalOpen) {
      if (ui.modalDismissible) game.resumeFromModal();
      return;
    }
    if (game.phase === 'placement') {
      if (game.selectedCard || game.movingUnit) game.cancelSelection();
      else game.openLeaveModal();
    } else if (game.phase === 'battle') {
      game.togglePause();
    }
  });

  // Audio context may only start after a user gesture.
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true, capture: true });

  // ---------------- Boot into menu ----------------
  setLoad(1, 'Ready to rumble!');
  game.showMenuScene();
  await new Promise((r) => setTimeout(r, 180));
  ui.showMenu();

  // Frame loop
  let last = performance.now();
  let time = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    time += dt;
    world.cameraRig.update(dt, time);
    game.update(dt, time);
    world.update(dt, time);
    world.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__trashTabs.ready = true;
}

boot().catch((err) => {
  console.error(err);
  const label = document.getElementById('loading-label');
  if (label) label.textContent = 'Could not load the game. Check the console for details.';
  window.__trashTabsError = String(err && err.stack || err);
});
