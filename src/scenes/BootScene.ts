// Boot: generate tekstur & animasi, pasang input global, lalu ke menu.
import Phaser from 'phaser';
import { createAnimations, generateTextures } from '../art/generate';
import { ctx } from '../core/ctx';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);
    createAnimations(this);

    ctx.input.bindKeyboard(window);
    // reset "baru ditekan" setiap akhir frame
    this.game.events.on(Phaser.Core.Events.POST_STEP, () => ctx.input.endFrame());
    // audio hanya boleh mulai setelah gesture pengguna
    const unlock = () => ctx.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchend', unlock);

    this.scene.start('Menu');
  }
}
