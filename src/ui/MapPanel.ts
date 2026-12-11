// Peta dunia: posisi kamu & teman, kebun tiap pemain, rumah, kios, papan, gua tambang, pos perjalanan.
// Gambar peta dibuat sekali dari map.json (2 px per petak) lalu diskalakan; penanda digambar ulang 4x per detik.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { MAP, PROGRESS, REGIONS } from '../data';
import { ownedPosts } from '../systems/VehicleSystem';
import { myRegionId, ownerName } from '../systems/RegionSystem';
import type { Area, Modal } from './Modal';
import { button, panel, text } from './widgets';

const PX = 2;
const COLORS: Record<string, string> = {
  '.': '#5d9e45',
  ',': '#66a84c',
  '"': '#4f8f3c',
  '=': '#c9a56a',
  D: '#8a5a36',
  '~': '#4a90d8',
  W: '#2a5ea8',
  ':': '#e6d49a',
  b: '#a8743e',
  '-': '#6b4a2a',
  '|': '#6b4a2a',
  T: '#2c5e2e',
  c: '#76727e',
  R: '#45424e',
};

export interface MapMarker {
  name: string;
  x: number; // piksel dunia
  y: number;
  me?: boolean;
}

function ensureTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('worldmap')) return;
  const tex = scene.textures.createCanvas('worldmap', MAP.width * PX, MAP.height * PX);
  if (!tex) return;
  const c = tex.getContext();
  MAP.ground.forEach((row, y) =>
    row.split('').forEach((ch, x) => {
      c.fillStyle = COLORS[ch] ?? '#5d9e45';
      c.fillRect(x * PX, y * PX, PX, PX);
    }),
  );
  const rect = (r: { x: number; y: number; w: number; h: number }, col: string) => {
    c.fillStyle = col;
    c.fillRect(r.x * PX, r.y * PX, r.w * PX, r.h * PX);
  };
  for (const r of REGIONS) {
    rect(r.house, '#b8583a');
    rect({ x: r.house.x, y: r.house.y, w: r.house.w, h: 1 }, '#d8784a');
    if (r.pen.barn) rect(r.pen.barn, '#9a3a2a');
  }
  rect(MAP.objects.shop, '#e2483b');
  tex.refresh();
}

export class MapPanel implements Modal {
  private container: Phaser.GameObjects.Container;
  private blocker: Phaser.GameObjects.Rectangle;
  private dots: Phaser.GameObjects.Graphics;
  private names: Phaser.GameObjects.Text[] = [];
  private ox: number;
  private oy: number;
  private k: number;
  private timer = 0;
  private s: number;

  constructor(
    private scene: Phaser.Scene,
    A: Area,
    private onClose: () => void,
    private markers: () => MapMarker[],
  ) {
    const { s } = A;
    this.s = s;
    ensureTexture(scene);
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.5).setOrigin(0).setDepth(90).setInteractive();
    this.blocker.on('pointerup', () => this.onClose());
    this.container = scene.add.container(0, 0).setDepth(100);
    const head = 14 * s;
    const foot = 12 * s;
    const pad = 5 * s;
    // skala peta: muat di area (tinggi dikurangi judul & keterangan)
    const mw = MAP.width * PX;
    const mh = MAP.height * PX;
    this.k = Math.min((A.w - pad * 2) / mw, (A.h - head - foot - pad * 2) / mh);
    const w = Math.max(mw * this.k + pad * 2, Math.min(A.w, 150 * s));
    const h = mh * this.k + head + foot + pad * 2;
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    const bg = panel(scene, x, y, w, h, s).setInteractive(new Phaser.Geom.Rectangle(x, y, w, h), Phaser.Geom.Rectangle.Contains);
    this.container.add(bg);
    this.container.add(text(scene, x + 6 * s, y + 5 * s, 'Peta', s, { color: '#f7c948' }));
    const close = button(scene, x + w - 15 * s, y + 3 * s, 12 * s, 11 * s, 'X', s, () => this.onClose(), { color: 0x8c3430 });
    this.container.add(close.container);
    this.ox = x + (w - mw * this.k) / 2;
    this.oy = y + head + pad;
    this.container.add(scene.add.image(this.ox, this.oy, 'worldmap').setOrigin(0).setScale(this.k));

    const st = ctx.state;
    const mine = myRegionId(st);
    const g = scene.add.graphics();
    this.container.add(g);
    const T = PX * this.k; // piksel layar per petak
    const at = (tx: number, ty: number) => [this.ox + tx * T, this.oy + ty * T] as const;
    const small = (str: string, tx: number, ty: number, color = '#ffffff') => {
      const [px, py] = at(tx, ty);
      this.container.add(text(scene, px, py, str, s, { size: 0.55, color }).setOrigin(0.5));
    };
    // kebun: milikku kuning, milik orang lain putih tipis
    for (const r of REGIONS) {
      const own = r.id === mine;
      const [fx, fy] = at(r.field.x, r.field.y);
      g.lineStyle(Math.max(1, s * (own ? 0.9 : 0.5)), own ? 0xf7c948 : 0xffffff, own ? 1 : 0.5).strokeRect(fx, fy, r.field.w * T, r.field.h * T);
      const who = own ? 'Kebunmu' : ctx.net ? ownerName(st, r.id) : null;
      if (who) small(who, r.field.x + r.field.w / 2, r.field.y + r.field.h / 2, own ? '#f7c948' : '#ffffff');
    }
    // tempat penting
    const shop = MAP.objects.shop;
    small('Kios', shop.x + shop.w / 2, shop.y - 1, '#ffe0a0');
    const b = PROGRESS.quests.board;
    g.fillStyle(0xf2e6c9, 1).fillRect(...at(b.x, b.y), T, T);
    small('Papan', b.x, b.y - 1.5, '#f2e6c9');
    const cave = MAP.objects.cave;
    small('Gua tambang', cave.x + cave.w / 2, cave.y + cave.h / 2, '#e0e0ea');
    for (const wz of MAP.objects.water) {
      if (wz.id === 'sungai') continue;
      const r = wz.rects[0];
      small(wz.name, r.x + Math.min(r.w, 30) / 2, r.y + Math.min(r.h, 4) / 2, '#d8ecff');
    }
    // pos perjalanan: hijau = sudah dibeli
    const own = new Set(ownedPosts(st));
    for (const p of MAP.objects.posts) {
      g.fillStyle(0x120c1a, 1).fillRect(...at(p.x - 0.4, p.y - 0.4), T * 1.8, T * 1.8);
      g.fillStyle(own.has(p.id) ? 0x5fd35f : 0x9a9aa6, 1).fillRect(...at(p.x - 0.1, p.y - 0.1), T * 1.2, T * 1.2);
    }
    this.dots = scene.add.graphics();
    this.container.add(this.dots);
    this.container.add(
      text(scene, x + 6 * s, y + h - foot + 2 * s, ctx.net ? '● kamu  ● pemain lain  ■ pos (hijau = milikmu)' : '● kamu  ▢ kebunmu  ■ pos (hijau = milikmu)', s, { size: 0.6, color: '#bfb3d6' }),
    );
    this.drawDots();
  }

  private drawDots(): void {
    const s = this.s;
    const T = PX * this.k;
    this.dots.clear();
    this.names.forEach((t) => t.destroy());
    this.names = [];
    const list = this.markers();
    // pemain lain dulu, kamu paling atas
    for (const m of [...list.filter((x) => !x.me), ...list.filter((x) => x.me)]) {
      const px = this.ox + (m.x / 16) * T;
      const py = this.oy + (m.y / 16) * T;
      const r = Math.max(2.5 * s, T * 1.3);
      this.dots.fillStyle(0x120c1a, 1).fillCircle(px, py, r + Math.max(1, s * 0.6));
      this.dots.fillStyle(m.me ? 0xf7c948 : 0x5fb8ff, 1).fillCircle(px, py, r);
      if (!m.me) {
        const t = text(this.scene, px, py - r - 1, m.name, s, { size: 0.55, color: '#bfe6ff' }).setOrigin(0.5, 1).setDepth(101);
        this.names.push(t);
      }
    }
  }

  update(): void {
    const inp = ctx.input;
    if (inp.consume('menu') || inp.consume('map') || inp.consume('bag')) return this.onClose();
    this.timer += this.scene.game.loop.delta;
    if (this.timer >= 250) {
      this.timer = 0;
      this.drawDots();
    }
  }

  destroy(): void {
    this.names.forEach((t) => t.destroy());
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
