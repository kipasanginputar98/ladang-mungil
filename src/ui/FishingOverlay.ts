// Tampilan minigame memancing (layar UI). Simulasinya di systems/FishMinigame (dijalankan FarmScene).
// Tahan Spasi/klik/sentuh di mana saja (atau tombol aksi di HP) untuk menaikkan bilah.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import type { Minigame } from '../systems/FishMinigame';
import { panel, text } from './widgets';
import { isTouchDevice } from './layout';

export class FishingOverlay {
  private container: Phaser.GameObjects.Container;
  private g: Phaser.GameObjects.Graphics;
  private zone: Phaser.GameObjects.Zone;
  private fish: Phaser.GameObjects.Image;
  private x: number;
  private y: number;
  private trackH: number;
  private release = () => ctx.input.release('action', 'ptr');

  constructor(
    scene: Phaser.Scene,
    private game: Minigame,
    private s: number,
  ) {
    const w = scene.scale.width;
    const h = scene.scale.height;
    const pw = 34 * s;
    const portrait = h > w;
    // HP tegak: di atas tengah layar supaya joystick & tombol aksi tetap bebas
    const ph = portrait ? Math.min(h * 0.4, 130 * s) : Math.min(h - 60 * s, 130 * s);
    this.x = Math.max(6 * s, Math.min(w - pw - 6 * s, w / 2 + 24 * s));
    this.y = portrait ? Math.max(h * 0.16, 50 * s) : (h - ph) / 2;
    this.trackH = ph - 22 * s;
    // area tahan: seluruh layar (di bawah tombol sentuh)
    this.zone = scene.add.zone(0, 0, w, h).setOrigin(0).setDepth(80).setInteractive();
    const press = () => ctx.input.press('action', 'ptr');
    this.zone.on('pointerdown', press);
    this.zone.on('pointerup', this.release);
    this.zone.on('pointerout', this.release);
    scene.input.on('pointerup', this.release);
    this.container = scene.add.container(0, 0).setDepth(85);
    this.container.add(panel(scene, this.x, this.y, pw, ph, s, 0.92));
    this.g = scene.add.graphics();
    this.container.add(this.g);
    this.fish = scene.add.image(0, 0, 'atlas', 'icon_fish_mujair').setScale(s * 0.8);
    this.container.add(this.fish);
    const hint = ctx.input.touchMode || isTouchDevice() ? 'Tahan layar' : 'Tahan Spasi/klik';
    this.container.add(text(scene, this.x + pw / 2, this.y + ph - 6 * s, hint, s, { size: 0.6, color: '#bfb3d6', align: 'center' }).setOrigin(0.5));
    this.draw();
  }

  update(): void {
    this.draw();
  }

  private draw(): void {
    const s = this.s;
    const gm = this.game;
    const tx = this.x + 5 * s;
    const ty = this.y + 5 * s;
    const tw = 14 * s;
    const th = this.trackH;
    const g = this.g.clear();
    g.fillStyle(0x1d3a5c, 1).fillRect(tx, ty, tw, th);
    // bilah tangkap (bawah = 0)
    const barH = gm.info.bar * th;
    const barY = ty + th - gm.barPos * th - barH;
    const inside = gm.fishPos >= gm.barPos && gm.fishPos <= gm.barPos + gm.info.bar;
    g.fillStyle(inside ? 0x7be36a : 0x4fae52, 0.9).fillRect(tx + s, barY, tw - 2 * s, barH);
    g.fillStyle(0xffffff, 0.3).fillRect(tx + s, barY, tw - 2 * s, s);
    // ikan
    this.fish.setPosition(tx + tw / 2, ty + th - gm.fishPos * th);
    // progres
    const px = tx + tw + 4 * s;
    g.fillStyle(0x120c1a, 1).fillRect(px, ty, 5 * s, th);
    const ph = th * gm.progress;
    const col = gm.progress > 0.66 ? 0x7be36a : gm.progress > 0.33 ? 0xf2b134 : 0xe2483b;
    g.fillStyle(col, 1).fillRect(px + s, ty + th - ph, 3 * s, ph);
  }

  destroy(scene: Phaser.Scene): void {
    this.release();
    scene.input.off('pointerup', this.release);
    this.zone.destroy();
    this.container.destroy(true);
  }
}
