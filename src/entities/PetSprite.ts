// Hewan peliharaan yang mengikuti pemiliknya (pemain sendiri & pemain lain). Hanya hiasan: tanpa fisika.
import Phaser from 'phaser';
import { DEPTH } from '../config';
import { PETS } from '../data';

export class PetSprite {
  private img: Phaser.GameObjects.Image;
  private kind: string | null = null;
  private code = '';
  private t = 0;
  x = 0;
  y = 0;

  constructor(scene: Phaser.Scene) {
    this.img = scene.add.image(0, 0, 'atlas', 'pet_kucing_0').setOrigin(0.5, 1).setVisible(false);
  }

  get active(): boolean {
    return !!this.kind;
  }

  /** code = 'jenis:warna' atau '' kalau tidak punya. */
  set(code: string | null | undefined): void {
    const c = code ?? '';
    if (c === this.code) return;
    this.code = c;
    const [kind, color] = c.split(':');
    this.kind = kind || null;
    this.img.setVisible(!!this.kind);
    if (!this.kind) return;
    const hex = PETS.colors[Number(color) || 0]?.hex ?? '#ffffff';
    this.img.setTint(parseInt(hex.slice(1), 16));
    this.x = 0;
    this.y = 0;
  }

  update(ox: number, oy: number, facing: string, dt: number, visible = true): void {
    if (!this.kind) return;
    // titik di belakang pemilik
    const back = 14;
    const tx = ox + (facing === 'left' ? back : facing === 'right' ? -back : 8);
    const ty = oy + (facing === 'up' ? back - 2 : facing === 'down' ? -6 : 2);
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (!this.x || d > 90) {
      this.x = tx;
      this.y = ty;
    } else if (d > 2) {
      const sp = Math.min(d, (40 + d * 3) * (dt / 1000));
      this.x += (dx / d) * sp;
      this.y += (dy / d) * sp;
      this.t += dt;
      if (Math.abs(dx) > 1) this.img.setFlipX(dx < 0);
    }
    const moving = d > 2;
    this.img
      .setFrame(`pet_${this.kind}_${moving && Math.floor(this.t / 160) % 2 ? 1 : 0}`)
      .setPosition(Math.round(this.x), Math.round(this.y))
      .setDepth(DEPTH.WORLD + this.y)
      .setVisible(visible);
  }

  destroy(): void {
    this.img.destroy();
  }
}
