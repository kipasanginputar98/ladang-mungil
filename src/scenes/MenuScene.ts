// Menu utama: pilih slot save (lanjut / baru / hapus).
import Phaser from 'phaser';
import { GAME_TITLE, SAVE_SLOTS, TILE } from '../config';
import { ctx } from '../core/ctx';
import { newGameState } from '../core/state';
import { SEASONS } from '../data';
import { deleteGame, lastSlot, listSlots, loadGame, saveGame } from '../systems/SaveSystem';
import { ListMenu, type ListItem } from '../ui/ListMenu';
import { isTouchDevice, uiScale, worldZoom } from '../ui/layout';
import { panel, text } from '../ui/widgets';

export class MenuScene extends Phaser.Scene {
  private menu?: ListMenu;
  private confirmDelete = -1;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  private build(): void {
    this.children.removeAll(true);
    this.menu = undefined;
    const w = this.scale.width;
    const h = this.scale.height;
    const s = uiScale(w, h, isTouchDevice());
    const z = worldZoom(w, h);

    // latar: rumput + beberapa tanaman
    this.add.tileSprite(0, 0, Math.ceil(w / z), Math.ceil(h / z), 'grass').setOrigin(0).setScale(z);
    const crops = ['crop_lobak_4', 'crop_tomat_4', 'crop_jagung_4', 'crop_tomat_3', 'crop_lobak_2'];
    for (let i = 0; i < 14; i++) {
      const x = ((i * 97) % Math.max(1, Math.floor(w / z / TILE))) * TILE + 8;
      const y = ((i * 53) % Math.max(1, Math.floor(h / z / TILE))) * TILE + 16;
      this.add.image(x * z, y * z, 'atlas', crops[i % crops.length]).setOrigin(0.5, 1).setScale(z).setAlpha(0.7);
    }
    this.add.rectangle(0, 0, w, h, 0x120c1a, 0.45).setOrigin(0);

    const title = text(this, w / 2, h * 0.16, GAME_TITLE, s, { size: 2.4, color: '#f7c948' }).setOrigin(0.5);
    this.tweens.add({ targets: title, y: title.y - s * 2, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    text(this, w / 2, h * 0.16 + 20 * s, 'Game bertani kecil', s, { color: '#cfe8c0' }).setOrigin(0.5);

    const slots = listSlots();
    const items: ListItem[] = [];
    for (let i = 0; i < SAVE_SLOTS; i++) {
      const env = slots[i];
      if (env) {
        const m = env.meta;
        items.push({
          label: `Slot ${i + 1}: ${SEASONS[m.season].name} H${m.day}`,
          right: `${m.gold}G`,
          onSelect: () => this.startGame(i, false),
        });
      } else {
        items.push({ label: `Slot ${i + 1}: Mulai baru`, onSelect: () => this.startGame(i, true) });
      }
    }
    const used = slots.map((e, i) => (e ? i : -1)).filter((i) => i >= 0);
    for (const i of used) {
      const confirming = this.confirmDelete === i;
      items.push({
        label: confirming ? `Yakin hapus slot ${i + 1}?` : `Hapus slot ${i + 1}`,
        right: confirming ? 'YA' : '',
        onSelect: () => {
          if (this.confirmDelete === i) {
            deleteGame(i);
            this.confirmDelete = -1;
          } else this.confirmDelete = i;
          this.build();
        },
      });
    }

    const pw = Math.min(w - 16, 170 * s);
    const ph = items.length * 14 * s + 10 * s;
    const px = (w - pw) / 2;
    const py = Math.max(h * 0.3, h / 2 - ph / 2);
    panel(this, px, py, pw, ph, s);
    this.menu = new ListMenu(this, px + 4 * s, py + 5 * s, pw - 8 * s, items, s);
    this.menu.index = Math.min(lastSlot(), items.length - 1);
    this.menu.setItems(items);

    const hint = isTouchDevice()
      ? 'Joystick kiri untuk jalan, tombol A untuk aksi'
      : 'WASD/panah: jalan  Spasi/klik: aksi  1-9: item  I: tas  Esc: menu';
    text(this, w / 2, h - 10 * s, hint, s, { size: 0.8, color: '#cfe8c0', wrap: w - 20, align: 'center' }).setOrigin(0.5, 1);
  }

  private startGame(slot: number, fresh: boolean): void {
    ctx.slot = slot;
    if (fresh) {
      ctx.state = newGameState();
      saveGame(slot, ctx.state);
    } else {
      const env = loadGame(slot);
      ctx.state = env ? env.state : newGameState();
    }
    ctx.modal = null;
    ctx.time.reset();
    this.cameras.main.fadeOut(250, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('Farm');
    });
  }

  update(): void {
    this.menu?.update();
  }
}
