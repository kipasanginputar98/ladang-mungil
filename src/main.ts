import Phaser from 'phaser';
import './style.css';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { FarmScene } from './scenes/FarmScene';
import { UIScene } from './scenes/UIScene';
import { ctx } from './core/ctx';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1d2b2a',
  pixelArt: true, // filter nearest-neighbour: pixel art tetap tajam
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  physics: { default: 'arcade', arcade: { debug: false } },
  input: { activePointers: 3 }, // joystick + tombol aksi bersamaan
  scene: [BootScene, MenuScene, FarmScene, UIScene],
});

// Untuk debug di console browser.
(window as unknown as { game: Phaser.Game; ctx: typeof ctx }).game = game;
(window as unknown as { ctx: typeof ctx }).ctx = ctx;
