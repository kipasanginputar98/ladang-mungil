// Panel daftar sederhana: judul, teks info, menu berhalaman. Dipakai panel kendaraan & pos.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { panel, text } from './widgets';

export abstract class MenuPanel implements Modal {
  protected container: Phaser.GameObjects.Container;
  protected menu: ListMenu;
  private blocker: Phaser.GameObjects.Rectangle;
  private title: Phaser.GameObjects.Text;
  private info: Phaser.GameObjects.Text;
  private rows: number;
  private pageNo = 0;
  protected busy = false;

  constructor(
    protected scene: Phaser.Scene,
    A: Area,
    protected onClose: () => void,
  ) {
    const { s } = A;
    const w = Math.min(A.w, 190 * s);
    const h = Math.min(A.h, 170 * s);
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.45).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    this.title = text(scene, x + 6 * s, y + 6 * s, '', s, { color: '#f7c948' });
    this.info = text(scene, x + 6 * s, y + 17 * s, '', s, { size: 0.7, color: '#bfe0ff', wrap: w - 12 * s });
    this.container.add([this.title, this.info]);
    const my = y + 36 * s;
    this.rows = Math.max(3, Math.floor((y + h - 4 * s - my) / (14 * s)));
    this.menu = new ListMenu(scene, x + 6 * s, my, w - 12 * s, [], s, () => this.back());
    this.menu.container.setDepth(101);
  }

  protected abstract titleText(): string;
  protected abstract infoText(): string;
  protected abstract items(): ListItem[];
  /** Kembali satu langkah; default: tutup. */
  protected back(): void {
    this.onClose();
  }

  protected rebuild(resetPage = false): void {
    if (resetPage) {
      this.pageNo = 0;
      this.menu.index = 0;
    }
    this.title.setText(this.titleText());
    this.info.setText(this.infoText());
    let items = this.items();
    if (items.length > this.rows) {
      const per = this.rows - 1;
      const pages = Math.ceil(items.length / per);
      this.pageNo %= pages;
      items = items.slice(this.pageNo * per, this.pageNo * per + per).concat({
        label: `Halaman ${this.pageNo + 1}/${pages} ›`,
        onSelect: () => {
          this.pageNo++;
          this.menu.index = 0;
          this.rebuild();
        },
      });
    }
    this.menu.setItems(items);
  }

  /** Jalankan perubahan: offline langsung, online lewat server. */
  protected async op(type: string, payload: Record<string, unknown>, local: () => string | null, ok?: string): Promise<Record<string, unknown> | null> {
    if (this.busy) return null;
    let err: string | null;
    let res: Record<string, unknown> = {};
    if (ctx.net) {
      this.busy = true;
      res = await ctx.net.request(type, payload);
      this.busy = false;
      err = (res.err as string | null) ?? null;
    } else err = local();
    if (err) {
      ctx.audio.play('error');
      bus.emit(EV.TOAST, err);
      this.rebuild();
      return null;
    }
    ctx.audio.play('coin');
    if (ok) bus.emit(EV.TOAST, ok);
    bus.emit(EV.INVENTORY_CHANGED);
    bus.emit(EV.STATE_CHANGED);
    this.rebuild();
    return res;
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
