// Kios: tab Beli (benih sesuai musim) dan Jual (hasil panen).
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { ITEMS } from '../data';
import { itemIcon } from '../art/generate';
import { buy, sellAt, shopStock } from '../systems/EconomySystem';
import { seasonName } from '../systems/TimeSystem';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { button, panel, text, type Button } from './widgets';

export class ShopPanel implements Modal {
  private container: Phaser.GameObjects.Container;
  private menu: ListMenu;
  private tab: 'buy' | 'sell' = 'buy';
  private goldText: Phaser.GameObjects.Text;
  private tabs: Button[] = [];
  private blocker: Phaser.GameObjects.Rectangle;

  constructor(
    scene: Phaser.Scene,
    A: Area,
    private onClose: () => void,
  ) {
    const { s } = A;
    const w = Math.min(A.w, 180 * s);
    const h = Math.min(A.h, 150 * s);
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.4).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    this.container.add(text(scene, x + 6 * s, y + 6 * s, `Kios Benih (${seasonName(ctx.state)})`, s, { color: '#f7c948' }));
    this.goldText = text(scene, x + w - 6 * s, y + 6 * s, '', s, { color: '#f7c948' }).setOrigin(1, 0);
    this.container.add(this.goldText);
    const tw = (w - 16 * s) / 2 - 2 * s;
    const ty = y + 18 * s;
    this.tabs = [
      button(scene, x + 6 * s, ty, tw, 13 * s, 'Beli', s, () => this.setTab('buy')),
      button(scene, x + 10 * s + tw, ty, tw, 13 * s, 'Jual', s, () => this.setTab('sell')),
    ];
    this.tabs.forEach((b) => this.container.add(b.container));
    const close = button(scene, x + w - 18 * s, y + h - 18 * s, 13 * s, 13 * s, 'X', s, () => this.onClose(), { color: 0x8c3430 });
    this.container.add(close.container);
    this.container.add(text(scene, x + 6 * s, y + h - 12 * s, 'Kiri/kanan: ganti tab', s, { size: 0.7, color: '#bfb3d6' }).setOrigin(0, 0.5));
    this.menu = new ListMenu(scene, x + 6 * s, ty + 17 * s, w - 12 * s, [], s, () => this.onClose());
    this.menu.container.setDepth(101);
    this.rebuild();
  }

  private setTab(t: 'buy' | 'sell'): void {
    this.tab = t;
    this.menu.index = 0;
    ctx.audio.play('click');
    this.rebuild();
  }

  private rebuild(): void {
    const st = ctx.state;
    this.goldText.setText(`${st.gold}G`);
    this.tabs[0].setColor(this.tab === 'buy' ? 0x4f8fd6 : 0x3a2e52);
    this.tabs[1].setColor(this.tab === 'sell' ? 0x4f8fd6 : 0x3a2e52);
    let items: ListItem[];
    if (this.tab === 'buy') {
      const stock = shopStock(st);
      items = stock.map((d) => ({
        label: d.name,
        right: `${d.buyPrice}G`,
        icon: itemIcon(d.id),
        enabled: st.gold >= d.buyPrice,
        onSelect: () => {
          const err = buy(st, d.id, 1);
          if (err) {
            ctx.audio.play('error');
            bus.emit(EV.TOAST, err);
          } else ctx.audio.play('coin');
          this.rebuild();
        },
      }));
      if (!items.length) items = [{ label: 'Tidak ada benih musim ini.', enabled: false, onSelect: () => {} }];
    } else {
      items = [];
      st.inventory.forEach((slot, i) => {
        if (!slot) return;
        const d = ITEMS[slot.id];
        if (d.sellPrice <= 0) return;
        items.push({
          label: `${d.name} x${slot.qty}`,
          right: `${d.sellPrice}G`,
          icon: itemIcon(d.id),
          onSelect: () => {
            const g = sellAt(st, i, 1);
            if (g > 0) ctx.audio.play('coin');
            this.rebuild();
          },
        });
      });
      if (!items.length) items = [{ label: 'Tidak ada yang bisa dijual.', enabled: false, onSelect: () => {} }];
    }
    this.menu.setItems(items.slice(0, 7));
  }

  update(): void {
    if (ctx.input.consume('left')) this.setTab('buy');
    if (ctx.input.consume('right')) this.setTab('sell');
    this.menu.update();
  }

  destroy(): void {
    this.menu.destroy();
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
