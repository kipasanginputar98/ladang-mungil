// Tas: semua slot (baris pertama = hotbar). Tap dua slot untuk menukar.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { ITEMS } from '../data';
import { itemIcon } from '../art/generate';
import { HOTBAR, select, swap } from '../systems/InventorySystem';
import type { Area, Modal } from './Modal';
import { button, panel, text } from './widgets';

export class BagPanel implements Modal {
  private container: Phaser.GameObjects.Container;
  private frames: Phaser.GameObjects.Image[] = [];
  private icons: Phaser.GameObjects.Image[] = [];
  private qtys: Phaser.GameObjects.Text[] = [];
  private info: Phaser.GameObjects.Text;
  private cursor = 0;
  private picked = -1;
  private blocker: Phaser.GameObjects.Rectangle;
  private cols = HOTBAR;

  constructor(
    scene: Phaser.Scene,
    A: Area,
    private onClose: () => void,
  ) {
    const { s } = A;
    const n = ctx.state.inventory.length;
    const rows = Math.ceil(n / this.cols);
    const cell = 21 * s;
    const gridW = this.cols * cell - s;
    const sw = scene.scale.width;
    const w = Math.min(sw - 4, gridW + 12 * s);
    const h = 20 * s + rows * cell + 6 * s + 28 * s;
    const x = (sw - w) / 2;
    const y = A.y + Math.max(0, (A.h - h) / 2);
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.4).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    this.container.add(text(scene, x + 6 * s, y + 6 * s, 'Tas', s, { color: '#f7c948' }));
    this.container.add(text(scene, x + w - 22 * s, y + 7 * s, 'Tap 2 slot = tukar', s, { size: 0.7, color: '#bfb3d6' }).setOrigin(1, 0));
    const gx = x + (w - gridW) / 2;
    const gy = y + 20 * s;
    for (let i = 0; i < n; i++) {
      const cx = gx + (i % this.cols) * cell;
      const cy = gy + Math.floor(i / this.cols) * cell + (i >= HOTBAR ? 3 * s : 0);
      const f = scene.add.image(cx, cy, 'atlas', 'slot').setOrigin(0).setScale(s).setInteractive({ useHandCursor: true });
      f.on('pointerup', () => {
        this.cursor = i;
        this.pick();
      });
      const ic = scene.add.image(cx + 10 * s, cy + 10 * s, 'atlas', 'icon_hoe').setScale(s);
      const q = text(scene, cx + 19 * s, cy + 19 * s, '', s, { size: 0.8 }).setOrigin(1, 1);
      this.frames.push(f);
      this.icons.push(ic);
      this.qtys.push(q);
      this.container.add([f, ic, q]);
    }
    this.info = text(scene, x + 6 * s, gy + rows * cell + 6 * s, '', s, { wrap: w - 12 * s, size: 0.85, bold: false });
    this.container.add(this.info);
    const close = button(scene, x + w - 18 * s, y + 4 * s, 13 * s, 13 * s, 'X', s, () => this.onClose(), { color: 0x8c3430 });
    this.container.add(close.container);
    this.cursor = ctx.state.selected;
    this.refresh();
  }

  private pick(): void {
    const st = ctx.state;
    ctx.audio.play('click');
    if (this.picked === -1) {
      if (st.inventory[this.cursor]) this.picked = this.cursor;
      if (this.cursor < HOTBAR) select(st, this.cursor);
    } else {
      if (this.picked !== this.cursor) {
        swap(st, this.picked, this.cursor);
        ctx.net?.send('inv', { op: 'swap', a: this.picked, b: this.cursor });
      }
      this.picked = -1;
    }
    this.refresh();
  }

  private refresh(): void {
    const st = ctx.state;
    st.inventory.forEach((slot, i) => {
      const sel = i === this.cursor || i === this.picked;
      this.frames[i].setFrame(sel ? 'slot_sel' : 'slot').setAlpha(i === this.picked ? 0.7 : 1);
      if (slot) {
        this.icons[i].setFrame(itemIcon(slot.id)).setVisible(true);
        this.qtys[i].setText(slot.qty > 1 ? String(slot.qty) : '');
      } else {
        this.icons[i].setVisible(false);
        this.qtys[i].setText('');
      }
    });
    const cur = st.inventory[this.cursor];
    const d = cur ? ITEMS[cur.id] : null;
    let info = d ? `${d.name}: ${d.desc}` : '(kosong)';
    if (d?.id === 'can') info += ` Air: ${st.water}/${d.capacity}`;
    if (this.picked !== -1) info = 'Pilih slot tujuan untuk menukar.';
    this.info.setText(info);
  }

  update(): void {
    const inp = ctx.input;
    const n = ctx.state.inventory.length;
    let moved = false;
    if (inp.consume('left')) (this.cursor = (this.cursor - 1 + n) % n), (moved = true);
    if (inp.consume('right')) (this.cursor = (this.cursor + 1) % n), (moved = true);
    if (inp.consume('up')) (this.cursor = (this.cursor - this.cols + n) % n), (moved = true);
    if (inp.consume('down')) (this.cursor = (this.cursor + this.cols) % n), (moved = true);
    if (moved) {
      ctx.audio.play('click');
      this.refresh();
    }
    if (inp.consume('action')) this.pick();
    if (inp.consume('bag') || inp.consume('menu')) this.onClose();
  }

  destroy(): void {
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
