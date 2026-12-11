// Gambar kendaraan di bawah pemain (dipakai pemain sendiri & pemain lain).
// Dua lapis: rangka (warna asli) + cat putih yang diwarnai dengan tint sesuai pilihan pemain.
import Phaser from 'phaser';
import { DEPTH } from '../config';
import { VEHICLES } from '../data';

export class VehicleSprite {
  private base: Phaser.GameObjects.Image;
  private paint: Phaser.GameObjects.Image;
  private id: string | null = null;

  constructor(scene: Phaser.Scene) {
    this.base = scene.add.image(0, 0, 'atlas', 'veh_sepeda_h').setOrigin(0.5, 1).setVisible(false);
    this.paint = scene.add.image(0, 0, 'atlas', 'veh_sepeda_h_paint').setOrigin(0.5, 1).setVisible(false);
  }

  get active(): string | null {
    return this.id;
  }

  /** code = 'id:warna' atau '' / null untuk jalan kaki. */
  set(code: string | null): void {
    const [id, c] = (code ?? '').split(':');
    this.id = id || null;
    if (!this.id) {
      this.base.setVisible(false);
      this.paint.setVisible(false);
      return;
    }
    const hex = VEHICLES.colors[Number(c) || 0]?.hex ?? '#ffffff';
    this.paint.setTint(parseInt(hex.slice(1), 16));
  }

  update(x: number, y: number, facing: string, depthY: number, visible = true): void {
    if (!this.id) return;
    const side = facing === 'left' || facing === 'right';
    const k = side ? 'h' : 'v';
    const boat = this.id === 'perahu';
    this.base.setFrame(`veh_${this.id}_${k}`);
    this.paint.setFrame(`veh_${this.id}_${k}_paint`);
    const flip = facing === 'left';
    // perahu & gerobak sedikit di bawah kaki; kuda/sepeda tepat di kaki
    const oy = boat ? 4 : 1;
    // perahu menutupi kaki (pemain duduk di dalamnya); menghadap atas: kendaraan di depan pemain
    const front = boat || facing === 'up';
    const d = DEPTH.WORLD + depthY + (front ? 1 : -1);
    for (const im of [this.base, this.paint]) im.setPosition(Math.round(x), Math.round(y + oy)).setFlipX(flip).setDepth(d).setVisible(visible);
  }

  destroy(): void {
    this.base.destroy();
    this.paint.destroy();
  }
}
