import Phaser from 'phaser';
import { DEPTH, TILE } from '../config';
import type { Facing } from '../core/state';
import type { Pt } from '../data';

/** Penduduk desa yang berjalan bolak-balik mengikuti rute, berhenti saat diajak bicara. */
export class Npc extends Phaser.Physics.Arcade.Sprite {
  private routeIdx = 0;
  private waitUntil = 0;
  facing: Facing = 'down';
  talking = false;
  private shadow: Phaser.GameObjects.Image;
  private readonly speed = 28;

  constructor(
    scene: Phaser.Scene,
    spawn: Pt,
    private route: Pt[],
  ) {
    super(scene, spawn.x * TILE + TILE / 2, spawn.y * TILE + TILE - 1, 'atlas', 'npc_down_0');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(10, 6).setOffset(3, 10).setImmovable(true);
    this.shadow = scene.add.image(this.x, this.y, 'atlas', 'shadow').setOrigin(0.5, 0.75);
  }

  get feet(): { x: number; y: number } {
    const b = this.body as Phaser.Physics.Arcade.Body;
    return { x: b.center.x, y: b.center.y };
  }

  faceToward(x: number, y: number): void {
    const f = this.feet;
    const dx = x - f.x;
    const dy = y - f.y;
    this.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    this.anims.stop();
    this.setFrame(`npc_${this.facing}_0`);
  }

  tick(time: number, playerFeet: { x: number; y: number }, frozen: boolean): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const f = this.feet;
    const near = Phaser.Math.Distance.Between(f.x, f.y, playerFeet.x, playerFeet.y) < 20;
    if (this.talking || frozen || near || time < this.waitUntil) {
      body.setVelocity(0, 0);
      if (this.anims.isPlaying) {
        this.anims.stop();
        this.setFrame(`npc_${this.facing}_0`);
      }
      if (near && !this.talking) this.faceToward(playerFeet.x, playerFeet.y);
      return;
    }
    const target = this.route[this.routeIdx];
    const tx = target.x * TILE + TILE / 2;
    const ty = target.y * TILE + TILE / 2 + 4;
    const dx = tx - f.x;
    const dy = ty - f.y;
    if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) {
      this.routeIdx = (this.routeIdx + 1) % this.route.length;
      this.waitUntil = time + 800 + Math.random() * 2200;
      body.setVelocity(0, 0);
      return;
    }
    // jalan per sumbu supaya gerakannya 4 arah
    if (Math.abs(dx) >= 1.5) {
      body.setVelocity(Math.sign(dx) * this.speed, 0);
      this.facing = dx > 0 ? 'right' : 'left';
    } else {
      body.setVelocity(0, Math.sign(dy) * this.speed);
      this.facing = dy > 0 ? 'down' : 'up';
    }
    this.anims.play(`npc_walk_${this.facing}`, true);
  }

  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    this.setDepth(DEPTH.WORLD + this.y);
    this.shadow.setPosition(this.x, this.y).setDepth(DEPTH.WORLD + this.y - 20);
  }
}
