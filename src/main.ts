import Phaser from 'phaser';
import { bus } from './core/events';
import './style.css';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { FarmScene } from './scenes/FarmScene';
import { UIScene } from './scenes/UIScene';
import { ctx } from './core/ctx';
import { applySize, cssSize, startQualityMonitor, targetDpr, toggleFps } from './ui/display';

const dpr = targetDpr();
const css = cssSize();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1d2b2a',
  pixelArt: true, // filter nearest-neighbour: pixel art tetap tajam
  roundPixels: true,
  scale: {
    // Ukuran dikelola sendiri (ui/display.ts): canvas = pixel perangkat, CSS = ukuran layar.
    mode: Phaser.Scale.NONE,
    width: Math.round(css.w * dpr),
    height: Math.round(css.h * dpr),
    zoom: 1 / dpr,
  },
  // fixedStep: false = physics memakai delta time asli, jadi tetap halus di layar 90/120 Hz.
  physics: { default: 'arcade', arcade: { debug: false, fixedStep: false } },
  input: { activePointers: 3 }, // joystick + tombol aksi bersamaan
  fps: { target: 60, smoothStep: true },
  scene: [BootScene, MenuScene, FarmScene, UIScene],
});

const resize = () => applySize(game);
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => window.setTimeout(resize, 150));
window.visualViewport?.addEventListener('resize', resize);
game.events.once(Phaser.Core.Events.READY, () => {
  applySize(game);
  startQualityMonitor(game, () => {});
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'F3') {
    e.preventDefault();
    toggleFps(game);
  }
});

// Untuk debug di console browser.
(window as unknown as { game: Phaser.Game; ctx: typeof ctx }).game = game;
(window as unknown as { ctx: typeof ctx }).ctx = ctx;
(window as unknown as { bus: typeof bus }).bus = bus;
