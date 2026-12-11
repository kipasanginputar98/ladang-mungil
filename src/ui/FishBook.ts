// Buku koleksi ikan: ikan yang sudah tertangkap (jumlah, ukuran terbesar) dan petunjuk untuk yang belum.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { FISH, FISHING, SEASONS } from '../data';
import { rodOf, baitDef, bobberDef, ZONE_NAME } from '../systems/FishingSystem';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { panel, text } from './widgets';

const TIME_NAME: Record<string, string> = { pagi: 'pagi', siang: 'siang', sore: 'sore', malam: 'malam' };

export class FishBook implements Modal {
  private container: Phaser.GameObjects.Container;
  private menu: ListMenu;
  private blocker: Phaser.GameObjects.Rectangle;
  private info: Phaser.GameObjects.Text;
  private page = 0;

  constructor(scene: Phaser.Scene, A: Area, private onClose: () => void) {
    const { s } = A;
    const w = Math.min(A.w, 190 * s);
    const h = Math.min(A.h, 170 * s);
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.45).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    const st = ctx.state;
    const book = st.fishing?.book ?? {};
    const caught = FISH.filter((f) => book[f.id]?.n).length;
    this.container.add(text(scene, x + 6 * s, y + 6 * s, `Buku Ikan ${caught}/${FISH.length}`, s, { color: '#f7c948' }));
    const fsh = st.fishing;
    const tackle = [rodOf(st).name, baitDef(fsh?.bait)?.name, bobberDef(fsh?.bobber)?.name].filter(Boolean).join(' · ');
    this.info = text(scene, x + 6 * s, y + 17 * s, tackle, s, { size: 0.7, color: '#bfe0ff', wrap: w - 12 * s });
    this.container.add(this.info);
    this.menu = new ListMenu(scene, x + 6 * s, y + 29 * s, w - 12 * s, [], s, () => this.onClose());
    this.menu.container.setDepth(101);
    this.rebuild();
  }

  private rebuild(): void {
    const book = ctx.state.fishing?.book ?? {};
    const items: ListItem[] = FISH.map((f) => {
      const e = book[f.id];
      const where = f.habitat.map((z) => ZONE_NAME[z]).join('/');
      const when = [
        f.seasons ? f.seasons.map((x) => SEASONS.find((y) => y.id === x)?.name).join('/') : '',
        f.time ? f.time.map((t) => TIME_NAME[t]).join('/') : '',
        f.weather ? f.weather.join('/') : '',
      ]
        .filter(Boolean)
        .join(', ');
      if (!e?.n) return { label: `??? (${where})`, right: FISHING.rarityName[f.rarity], icon: 'icon_fish_mujair', enabled: false, onSelect: () => {} };
      return {
        label: `${f.name} x${e.n}`,
        right: `${e.max} cm`,
        icon: `icon_fish_${f.id}`,
        onSelect: () => this.info.setText(`${f.name}: ${FISHING.rarityName[f.rarity]}, ${where}${when ? `, ${when}` : ''}. ${f.price}G. Terbesar ${e.max} cm.`),
      };
    });
    const per = 6;
    const pages = Math.ceil(items.length / per);
    let shown = items.slice(this.page * per, this.page * per + per);
    shown = shown.concat({
      label: `Halaman ${this.page + 1}/${pages} ›`,
      onSelect: () => {
        this.page = (this.page + 1) % pages;
        this.menu.index = 0;
        this.rebuild();
      },
    });
    this.menu.setItems(shown);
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
