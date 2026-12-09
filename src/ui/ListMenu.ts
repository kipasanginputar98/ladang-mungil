// Daftar pilihan yang bisa dipakai dengan keyboard (atas/bawah + aksi) maupun tap/klik.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { text } from './widgets';

export interface ListItem {
  label: string;
  right?: string;
  icon?: string;
  enabled?: boolean;
  onSelect: () => void;
}

export class ListMenu {
  readonly container: Phaser.GameObjects.Container;
  private rows: { bg: Phaser.GameObjects.Rectangle; item: ListItem }[] = [];
  index = 0;
  readonly rowH: number;

  constructor(
    private scene: Phaser.Scene,
    x: number,
    y: number,
    private w: number,
    private items: ListItem[],
    private s: number,
    private onCancel?: () => void,
  ) {
    this.rowH = 13 * s;
    this.container = scene.add.container(x, y);
    this.build();
  }

  get height(): number {
    return this.items.length * (this.rowH + this.s);
  }

  setItems(items: ListItem[]): void {
    this.items = items;
    this.index = Math.min(this.index, Math.max(0, items.length - 1));
    this.container.removeAll(true);
    this.rows = [];
    this.build();
  }

  private build(): void {
    const s = this.s;
    this.items.forEach((item, i) => {
      const y = i * (this.rowH + s);
      const bg = this.scene.add.rectangle(0, y, this.w, this.rowH, 0xffffff, 0).setOrigin(0);
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerdown', () => {
        this.index = i;
        this.refresh();
      });
      bg.on('pointerup', () => this.activate(i));
      this.container.add(bg);
      let tx = 3 * s;
      if (item.icon) {
        const box = 16 * Math.max(1, s * 0.6);
        const ic = this.scene.add.image(3 * s + box / 2, y + this.rowH / 2, 'atlas', item.icon);
        // ikon lebar (mis. sapi) dikecilkan supaya muat di kotak yang sama
        ic.setScale(box / Math.max(16, ic.width, ic.height));
        this.container.add(ic);
        tx += box + 2 * s;
      }
      const alpha = item.enabled === false ? 0.45 : 1;
      this.container.add(text(this.scene, tx, y + this.rowH / 2, item.label, s).setOrigin(0, 0.5).setAlpha(alpha));
      if (item.right)
        this.container.add(
          text(this.scene, this.w - 3 * s, y + this.rowH / 2, item.right, s, { color: '#f7c948' })
            .setOrigin(1, 0.5)
            .setAlpha(alpha),
        );
      this.rows.push({ bg, item });
    });
    this.refresh();
  }

  private refresh(): void {
    this.rows.forEach((r, i) => r.bg.setFillStyle(0xffffff, i === this.index ? 0.16 : 0));
  }

  private activate(i: number): void {
    const item = this.items[i];
    if (!item) return;
    if (item.enabled === false) {
      ctx.audio.play('error');
      return;
    }
    ctx.audio.play('click');
    item.onSelect();
  }

  /** Dipanggil tiap frame selama menu aktif. */
  update(): void {
    const inp = ctx.input;
    if (this.items.length === 0) return;
    if (inp.consume('up')) {
      this.index = (this.index - 1 + this.items.length) % this.items.length;
      this.refresh();
      ctx.audio.play('click');
    }
    if (inp.consume('down')) {
      this.index = (this.index + 1) % this.items.length;
      this.refresh();
      ctx.audio.play('click');
    }
    if (inp.consume('action')) this.activate(this.index);
    if (this.onCancel && (inp.consume('menu') || inp.consume('bag'))) this.onCancel();
  }

  destroy(): void {
    this.container.destroy(true);
  }
}
