import Phaser from 'phaser';
import { TILE, DEPTH } from '../config';
import type { Facing } from '../core/state';
import { BALANCE } from '../data';

const DIRS: Record<Facing, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export class Player extends Phaser.Physics.Arcade.Sprite {
  facing: Facing = 'down';
  /** Waktu (ms) sampai pemain bisa bergerak lagi setelah memakai alat. */
  lockUntil = 0;
  /** Pengali kecepatan (kendaraan). */
  speedMul = 1;
  riding = false;
  private shadow: Phaser.GameObjects.Image;

  /** prefix = awalan frame (skin), default 'player'. */
  constructor(scene: Phaser.Scene, tx: number, ty: number, readonly prefix = 'player') {
    super(scene, tx * TILE + TILE / 2, ty * TILE + TILE - 1, 'atlas', `${prefix}_down_0`);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(10, 6).setOffset(3, 10);
    body.setCollideWorldBounds(true);
    this.shadow = scene.add.image(this.x, this.y, 'atlas', 'shadow').setOrigin(0.5, 0.75);
  }

  /** Posisi kaki (tengah body fisika). */
  get feet(): { x: number; y: number } {
    const b = this.body as Phaser.Physics.Arcade.Body;
    return { x: b.center.x, y: b.center.y };
  }

  get tile(): { x: number; y: number } {
    const f = this.feet;
    return { x: Math.floor(f.x / TILE), y: Math.floor(f.y / TILE) };
  }

  /** Tile di depan pemain (target alat). */
  get front(): { x: number; y: number } {
    const t = this.tile;
    const d = DIRS[this.facing];
    return { x: t.x + d.x, y: t.y + d.y };
  }

  face(f: Facing): void {
    this.facing = f;
    this.setFrame(`${this.prefix}_${f}_0`);
  }

  faceToward(tx: number, ty: number): void {
    const t = this.tile;
    const dx = tx - t.x;
    const dy = ty - t.y;
    if (dx === 0 && dy === 0) return;
    this.face(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  }

  move(dir: { x: number; y: number }, time: number): boolean {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (time < this.lockUntil) dir = { x: 0, y: 0 };
    const sp = BALANCE.playerSpeed * this.speedMul;
    body.setVelocity(dir.x * sp, dir.y * sp);
    const mag = Math.hypot(dir.x, dir.y);
    const moving = mag > 0.01;
    if (moving) {
      // arah hadap tetap 4 arah, mengikuti sumbu dominan
      this.facing = Math.abs(dir.x) >= Math.abs(dir.y) ? (dir.x > 0 ? 'right' : 'left') : dir.y > 0 ? 'down' : 'up';
      if (this.speedMul > 1.01 || this.riding) {
        // di atas kendaraan: kaki tidak melangkah
        this.anims.stop();
        this.setFrame(`${this.prefix}_${this.facing}_0`);
        return moving;
      }
      this.anims.play(`${this.prefix}_walk_${this.facing}`, true);
      // kecepatan animasi kaki mengikuti kecepatan jalan (joystick analog)
      this.anims.timeScale = Math.max(0.45, Math.min(1, mag));
    } else if (this.anims.isPlaying) {
      this.anims.stop();
      this.setFrame(`${this.prefix}_${this.facing}_0`);
    }
    return moving;
  }

  /** Animasi kecil saat memakai alat. */
  useTool(time: number): void {
    this.lockUntil = time + 220;
    const d = DIRS[this.facing];
    this.scene.tweens.add({
      targets: this,
      x: this.x + d.x * 2,
      y: this.y + d.y * 2,
      duration: 70,
      yoyo: true,
      ease: 'Quad.out',
    });
  }

  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    this.setDepth(DEPTH.WORLD + this.y);
    this.shadow.setPosition(this.x, this.y).setDepth(DEPTH.WORLD + this.y - 20);
  }
}

export { DIRS };
