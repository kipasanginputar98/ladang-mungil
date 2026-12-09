// Menu jeda: lanjut, simpan, suara, keluar.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { saveGame } from '../systems/SaveSystem';
import { fpsVisible, toggleFps } from './display';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { panel, text } from './widgets';

export class PauseMenu implements Modal {
  private container: Phaser.GameObjects.Container;
  private menu: ListMenu;
  private blocker: Phaser.GameObjects.Rectangle;

  constructor(scene: Phaser.Scene, A: Area, private onClose: () => void) {
    const { s } = A;
    const w = Math.min(A.w, 130 * s);
    const h = 5 * 14 * s + 26 * s;
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.5).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    this.container.add(text(scene, x + w / 2, y + 7 * s, 'Jeda', s, { color: '#f7c948' }).setOrigin(0.5, 0));
    const items = (): ListItem[] => [
      { label: 'Lanjut main', onSelect: () => this.onClose() },
      ctx.net
        ? { label: `Room: ${ctx.net.code}`, right: ctx.net.isPrivate ? 'privat' : 'publik', onSelect: () => bus.emit(EV.TOAST, `Bagikan kode ${ctx.net?.code} ke teman supaya bisa bergabung.`) }
        : {
            label: 'Simpan sekarang',
            onSelect: () => {
              bus.emit(EV.TOAST, saveGame(ctx.slot, ctx.state) ? 'Tersimpan.' : 'Gagal menyimpan.');
            },
          },
      {
        label: `Suara: ${ctx.audio.muted ? 'Mati' : 'Nyala'}`,
        onSelect: () => {
          ctx.audio.setMuted(!ctx.audio.muted);
          this.menu.setItems(items());
        },
      },
      {
        label: `Tampilkan FPS: ${fpsVisible() ? 'Ya' : 'Tidak'}`,
        onSelect: () => {
          toggleFps(scene.game);
          this.menu.setItems(items());
        },
      },
      { label: ctx.net ? 'Keluar dari room' : 'Simpan & ke menu', onSelect: () => bus.emit(EV.QUIT_TO_MENU) },
    ];
    this.menu = new ListMenu(scene, x + 4 * s, y + 20 * s, w - 8 * s, items(), s, () => this.onClose());
    this.menu.container.setDepth(101);
  }

  update(): void {
    this.menu.update();
  }

  destroy(): void {
    this.menu.destroy();
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
