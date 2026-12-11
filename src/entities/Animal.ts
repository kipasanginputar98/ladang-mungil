import Phaser from 'phaser';
import { DEPTH, TILE } from '../config';
import { ANIMAL_BY_ID, type MapDef } from '../data';
import type { AnimalState } from '../core/state';

type Roam = MapDef['objects']['pen']['roam'];

/** Hewan ternak: berkeliaran acak di dalam area kandang (tanpa physics, murah untuk HP). */
export class Animal extends Phaser.GameObjects.Sprite {
  private target = { x: 0, y: 0 };
  private waitUntil = 0;
  private bubble: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;
  private speed: number;
  /** Kavling pemilik hewan ini. */
  region = 'main';

  constructor(
    scene: Phaser.Scene,
    public data_: AnimalState,
    private roam: Roam,
  ) {
    const def = ANIMAL_BY_ID[data_.kind];
    super(scene, 0, 0, 'atlas', `animal_${data_.kind}_0`);
    this.speed = def?.speed ?? 12;
    this.setOrigin(0.5, 1);
    const p = this.randomPoint();
    this.setPosition(p.x, p.y);
    this.target = p;
    scene.add.existing(this);
    this.shadow = scene.add.image(this.x, this.y, 'atlas', 'shadow').setOrigin(0.5, 0.75);
    this.bubble = scene.add.image(this.x, this.y, 'atlas', `icon_${def.product.id}`).setScale(0.75).setDepth(DEPTH.FX - 1);
    this.waitUntil = scene.time.now + Math.random() * 2000;
    this.refresh();
  }

  get uid(): string {
    return this.data_.uid;
  }

  private randomPoint(): { x: number; y: number } {
    const r = this.roam;
    return {
      x: (r.x + 0.5 + Math.random() * (r.w - 1)) * TILE,
      y: (r.y + 0.8 + Math.random() * (r.h - 1)) * TILE,
    };
  }

  /** Tampilkan gelembung produk kalau ada yang siap diambil. */
  refresh(): void {
    this.bubble.setVisible(!!this.data_.product);
  }

  /** Lompat kecil + hati saat dielus. */
  hop(): void {
    this.scene.tweens.add({ targets: this, scaleY: 0.8, scaleX: 1.15, duration: 90, yoyo: true, ease: 'Quad.out' });
  }

  tick(time: number, delta: number): void {
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (time < this.waitUntil) {
      this.anims.stop();
    } else if (dist < 1) {
      this.waitUntil = time + 1500 + Math.random() * 4000;
      this.target = this.randomPoint();
    } else {
      const step = Math.min(dist, (this.speed * delta) / 1000);
      this.x += (dx / dist) * step;
      this.y += (dy / dist) * step;
      if (Math.abs(dx) > 0.5) this.setFlipX(dx < 0);
      this.anims.play(`animal_walk_${this.data_.kind}`, true);
    }
    this.setDepth(DEPTH.WORLD + this.y);
    this.shadow.setPosition(this.x, this.y).setDepth(DEPTH.WORLD + this.y - 20);
    if (this.bubble.visible) this.bubble.setPosition(this.x, this.y - this.height - 6 + Math.sin(time / 250) * 1.5);
  }

  destroy(fromScene?: boolean): void {
    this.bubble?.destroy();
    this.shadow?.destroy();
    super.destroy(fromScene);
  }
}
