// Hotbar 9 slot. Tap/klik untuk memilih item.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { itemIcon } from '../art/generate';
import { HOTBAR, select } from '../systems/InventorySystem';
import { ITEMS } from '../data';
import { text } from './widgets';

export class Hotbar {
  readonly container: Phaser.GameObjects.Container;
  private frames: Phaser.GameObjects.Image[] = [];
  private icons: Phaser.GameObjects.Image[] = [];
  private qtys: Phaser.GameObjects.Text[] = [];
  private waterBar: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  static width = (s: number) => HOTBAR * 20 * s + (HOTBAR - 1) * s;
  static height = (s: number) => 20 * s;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private s: number,
  ) {
    this.container = scene.add.container(x, y);
    for (let i = 0; i < HOTBAR; i++) {
      const sx = i * 21 * s;
      const f = scene.add.image(sx, 0, 'atlas', 'slot').setOrigin(0).setScale(s);
      f.setInteractive({ useHandCursor: true });
      f.on('pointerdown', () => {
        select(ctx.state, i);
        ctx.audio.play('click');
      });
      const ic = scene.add.image(sx + 10 * s, 10 * s, 'atlas', 'icon_hoe').setScale(s).setVisible(false);
      const q = text(scene, sx + 19 * s, 19 * s, '', s, { size: 0.8 }).setOrigin(1, 1);
      const num = text(scene, sx + 2 * s, 1 * s, String(i + 1), s, { size: 0.6, color: '#bfb3d6' });
      this.frames.push(f);
      this.icons.push(ic);
      this.qtys.push(q);
      this.container.add([f, ic, q, num]);
    }
    this.waterBar = scene.add.graphics();
    this.container.add(this.waterBar);
    this.label = text(scene, Hotbar.width(s) / 2, -3 * s, '', s, { size: 0.9 }).setOrigin(0.5, 1);
    this.container.add(this.label);
    this.refresh();
  }

  refresh(): void {
    const st = ctx.state;
    const s = this.s;
    this.waterBar.clear();
    for (let i = 0; i < HOTBAR; i++) {
      const slot = st.inventory[i];
      this.frames[i].setFrame(i === st.selected ? 'slot_sel' : 'slot');
      if (slot) {
        this.icons[i].setFrame(itemIcon(slot.id)).setVisible(true);
        this.qtys[i].setText(slot.qty > 1 ? String(slot.qty) : '');
        if (slot.id === 'can') {
          const cap = ITEMS.can.capacity ?? 20;
          const sx = i * 21 * s;
          this.waterBar.fillStyle(0x120c1a, 1).fillRect(sx + 3 * s, 16 * s, 14 * s, 2 * s);
          this.waterBar.fillStyle(0x74b3e8, 1).fillRect(sx + 3 * s, 16 * s, Math.round((14 * s * st.water) / cap), 2 * s);
        }
      } else {
        this.icons[i].setVisible(false);
        this.qtys[i].setText('');
      }
    }
    const sel = st.inventory[st.selected];
    this.label.setText(sel ? ITEMS[sel.id].name : '');
  }
}
