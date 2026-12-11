// Kontrol layar sentuh: joystick virtual (kiri) + tombol aksi & tas (kanan).
// Semua tombol hanya menekan named action yang sama dengan keyboard.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { itemIcon } from '../art/generate';
import { text } from './widgets';

export interface TouchLayout {
  joy: { x: number; y: number; r: number };
  act: { x: number; y: number; r: number };
  bag: { x: number; y: number; r: number };
  ride: { x: number; y: number; r: number };
  /** Area layar tempat joystick boleh muncul (joystick mengambang). */
  zone: { x: number; y: number; w: number; h: number };
}

export class TouchControls {
  private objs: Phaser.GameObjects.GameObject[] = [];
  private base: Phaser.GameObjects.Arc;
  private knob: Phaser.GameObjects.Arc;
  private actBg: Phaser.GameObjects.Arc;
  private actIcon: Phaser.GameObjects.Image;
  private joyPointer = -1;
  private rideBtn: Phaser.GameObjects.Arc;
  private rideLabel: Phaser.GameObjects.Text;
  private visible = true;

  constructor(
    private scene: Phaser.Scene,
    s: number,
    private L: TouchLayout,
  ) {
    const { joy, act, bag } = L;
    this.base = scene.add.circle(joy.x, joy.y, joy.r, 0x120c1a, 0.35).setStrokeStyle(2 * s, 0xf2e3c6, 0.5);
    this.knob = scene.add.circle(joy.x, joy.y, joy.r * 0.45, 0xf2e3c6, 0.55);

    this.actBg = scene.add.circle(act.x, act.y, act.r, 0x4f8fd6, 0.65).setStrokeStyle(2 * s, 0xf2e3c6, 0.8);
    this.actBg.setInteractive(new Phaser.Geom.Circle(act.r, act.r, act.r * 1.15), Phaser.Geom.Circle.Contains);
    this.actIcon = scene.add.image(act.x, act.y, 'atlas', 'icon_hoe').setScale(s * 1.2);
    const actLabel = text(scene, act.x, act.y + act.r * 0.75, 'AKSI', s, { size: 0.7 }).setOrigin(0.5);
    this.actBg.on('pointerdown', () => {
      ctx.input.press('action', 'touch');
      this.actBg.setFillStyle(0x3a6ead, 0.9);
    });
    const up = () => {
      ctx.input.release('action', 'touch');
      this.actBg.setFillStyle(0x4f8fd6, 0.65);
    };
    this.actBg.on('pointerup', up);
    this.actBg.on('pointerout', up);

    const bagBtn = scene.add.circle(bag.x, bag.y, bag.r, 0x6b5590, 0.65).setStrokeStyle(2 * s, 0xf2e3c6, 0.8);
    bagBtn.setInteractive(new Phaser.Geom.Circle(bag.r, bag.r, bag.r * 1.15), Phaser.Geom.Circle.Contains);
    const bagLabel = text(scene, bag.x, bag.y, 'TAS', s, { size: 0.8 }).setOrigin(0.5);
    bagBtn.on('pointerdown', () => ctx.input.tap('bag'));

    // tombol naik/turun kendaraan: hanya muncul kalau punya kendaraan
    const ride = L.ride;
    this.rideBtn = scene.add.circle(ride.x, ride.y, ride.r, 0x5aa64a, 0.65).setStrokeStyle(2 * s, 0xf2e3c6, 0.8);
    this.rideBtn.setInteractive(new Phaser.Geom.Circle(ride.r, ride.r, ride.r * 1.15), Phaser.Geom.Circle.Contains);
    this.rideLabel = text(scene, ride.x, ride.y, 'NAIK', s, { size: 0.6 }).setOrigin(0.5);
    this.rideBtn.on('pointerdown', () => ctx.input.tap('ride'));

    this.objs = [this.base, this.knob, this.actBg, this.actIcon, actLabel, bagBtn, bagLabel, this.rideBtn, this.rideLabel];
    this.objs.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(50));

    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    this.refresh();
  }

  /** true kalau pointer ini dipakai joystick (UIScene tidak meneruskannya sebagai klik dunia). */
  claims(p: Phaser.Input.Pointer): boolean {
    const z = this.L.zone;
    return this.visible && p.x >= z.x && p.y >= z.y && p.x < z.x + z.w && p.y < z.y + z.h;
  }

  private onDown(p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    if (!this.visible || over.length > 0 || this.joyPointer !== -1 || ctx.modal) return;
    if (!this.claims(p)) return;
    this.joyPointer = p.id;
    this.base.setPosition(p.x, p.y);
    this.knob.setPosition(p.x, p.y);
    this.base.setAlpha(1);
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (p.id !== this.joyPointer) return;
    const r = this.L.joy.r;
    const dx = p.x - this.base.x;
    const dy = p.y - this.base.y;
    const len = Math.hypot(dx, dy);
    const k = len > r ? r / len : 1;
    this.knob.setPosition(this.base.x + dx * k, this.base.y + dy * k);
    ctx.input.axis.x = (dx * k) / r;
    ctx.input.axis.y = (dy * k) / r;
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (p.id !== this.joyPointer) return;
    this.joyPointer = -1;
    ctx.input.axis.x = ctx.input.axis.y = 0;
    this.base.setPosition(this.L.joy.x, this.L.joy.y);
    this.knob.setPosition(this.L.joy.x, this.L.joy.y);
  }

  refresh(): void {
    if (!this.visible) return;
    const sel = ctx.state.inventory[ctx.state.selected];
    if (sel) this.actIcon.setFrame(itemIcon(sel.id)).setVisible(true);
    else this.actIcon.setVisible(false);
    const v = ctx.state.vehicles;
    const has = !!v && Object.keys(v.owned).length > 0;
    this.rideBtn.setVisible(has);
    this.rideLabel.setVisible(has).setText(v?.riding ? 'TURUN' : 'NAIK');
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.objs.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(v));
    if (!v) {
      this.joyPointer = -1;
      ctx.input.axis.x = ctx.input.axis.y = 0;
      ctx.input.release('action', 'touch');
    } else this.refresh();
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onDown, this);
    this.scene.input.off('pointermove', this.onMove, this);
    this.scene.input.off('pointerup', this.onUp, this);
    this.scene.input.off('pointerupoutside', this.onUp, this);
    this.objs.forEach((o) => o.destroy());
  }
}
