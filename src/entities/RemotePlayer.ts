// Pemain lain di mode online. Posisi dari server diinterpolasi supaya gerakan tetap halus
// walau paket datang tidak rata (ping tinggi / jitter).
import Phaser from 'phaser';
import { DEPTH } from '../config';
import type { Facing } from '../core/state';
import { skinPrefix } from '../art/generate';
import { VehicleSprite } from './VehicleSprite';
import { PetSprite } from './PetSprite';

/** Tampilkan pemain lain sedikit di masa lalu, supaya selalu ada dua titik untuk diinterpolasi. */
const DELAY_MS = 120;

interface Sample {
  t: number;
  x: number;
  y: number;
  f: Facing;
  asleep: boolean;
}

export class RemotePlayer extends Phaser.GameObjects.Sprite {
  private buf: Sample[] = [];
  private shadow: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text;
  private zzz: Phaser.GameObjects.Image;
  private prefix: string;
  private veh: VehicleSprite;
  private vcode = '';
  private pet: PetSprite;
  facing: Facing = 'down';

  constructor(
    scene: Phaser.Scene,
    readonly sid: string,
    readonly playerName: string,
    skin: number,
    x: number,
    y: number,
    f: string,
  ) {
    const prefix = skinPrefix(skin);
    super(scene, x, y, 'atlas', `${prefix}_down_0`);
    this.prefix = prefix;
    scene.add.existing(this);
    this.setOrigin(0.5, 1);
    this.shadow = scene.add.image(x, y, 'atlas', 'shadow').setOrigin(0.5, 0.75);
    this.label = scene.add
      .text(x, y - 18, playerName, {
        fontFamily: 'monospace',
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#120c1a',
        strokeThickness: 2,
        resolution: Math.max(2, scene.cameras.main.zoom),
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.FX - 1);
    this.zzz = scene.add.image(x + 6, y - 18, 'atlas', 'zzz').setVisible(false).setDepth(DEPTH.FX - 1);
    this.veh = new VehicleSprite(scene);
    this.pet = new PetSprite(scene);
    this.face(f as Facing);
    this.push(x, y, f, false);
  }

  face(f: Facing): void {
    if (!['down', 'up', 'left', 'right'].includes(f)) f = 'down';
    this.facing = f;
    this.setFrame(`${this.prefix}_${f}_0`);
  }

  setPet(code: string | undefined): void {
    this.pet.set(code);
  }

  /** Kendaraan yang sedang dinaiki ('id:warna' atau ''). */
  setVehicle(code: string | undefined): void {
    const c = code ?? '';
    if (c === this.vcode) return;
    this.vcode = c;
    this.veh.set(c);
  }

  /** Tambah posisi baru dari server (dicap waktu lokal saat diterima). */
  push(x: number, y: number, f: string, asleep: boolean): void {
    const t = performance.now();
    const last = this.buf[this.buf.length - 1];
    // lompatan jauh (pindah hari, koreksi server): langsung pindah tanpa meluncur
    if (last && Math.hypot(last.x - x, last.y - y) > 48) this.buf = [];
    this.buf.push({ t, x, y, f: f as Facing, asleep });
    if (this.buf.length > 30) this.buf.splice(0, this.buf.length - 30);
  }

  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    const rt = performance.now() - DELAY_MS;
    const b = this.buf;
    while (b.length >= 3 && b[1].t <= rt) b.shift();
    let x = this.x;
    let y = this.y;
    let cur = b[b.length - 1];
    if (b.length >= 2 && b[0].t <= rt && b[1].t > rt) {
      const k = (rt - b[0].t) / (b[1].t - b[0].t);
      x = b[0].x + (b[1].x - b[0].x) * k;
      y = b[0].y + (b[1].y - b[0].y) * k;
      cur = b[1];
    } else if (cur) {
      // belum ada data baru: dekati posisi terakhir dengan lembut
      const t = 1 - Math.exp(-delta / 60);
      x += (cur.x - x) * t;
      y += (cur.y - y) * t;
    }
    const moved = Math.hypot(x - this.x, y - this.y);
    this.setPosition(x, y);
    if (cur) {
      if (moved > 0.05 && this.vcode) {
        if (this.anims.isPlaying) this.anims.stop();
        this.face(cur.f);
      } else if (moved > 0.05) {
        this.facing = cur.f;
        this.anims.play(`${this.prefix}_walk_${cur.f}`, true);
      } else if (this.anims.isPlaying) {
        this.anims.stop();
        this.face(cur.f);
      } else if (cur.f !== this.facing) this.face(cur.f);
      this.zzz.setVisible(cur.asleep);
      this.setAlpha(cur.asleep ? 0.6 : 1);
    }
    this.setDepth(DEPTH.WORLD + this.y);
    this.shadow.setPosition(this.x, this.y).setDepth(DEPTH.WORLD + this.y - 20);
    this.label.setPosition(Math.round(this.x), Math.round(this.y - 17));
    this.zzz.setPosition(this.x + 7, this.y - 22);
    this.veh.update(this.x, this.y, this.facing, this.y, this.visible);
    this.pet.update(this.x, this.y, this.facing, delta, this.visible && !this.vcode.startsWith('perahu'));
  }

  destroy(fromScene?: boolean): void {
    this.shadow?.destroy();
    this.label?.destroy();
    this.zzz?.destroy();
    this.veh?.destroy();
    this.pet?.destroy();
    super.destroy(fromScene);
  }
}
