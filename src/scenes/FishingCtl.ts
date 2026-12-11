// Pengendali memancing di FarmScene: lempar kail -> tunggu gigitan -> tarik (minigame) -> hasil.
// Offline: logika FishingSystem dijalankan lokal. Online: server yang memilih ikan dan memeriksa waktu.
import Phaser from 'phaser';
import { DEPTH, TILE } from '../config';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { FISHING, ITEMS } from '../data';
import { castLine, hookFish, reelFish, type FishInfo, type FishSession, type ReelResult } from '../systems/FishingSystem';
import { newMinigame, stepMinigame, type Minigame } from '../systems/FishMinigame';

type Phase = 'idle' | 'cast' | 'wait' | 'bite' | 'reel' | 'busy';

export interface FishHost {
  scene: Phaser.Scene;
  feet(): { x: number; y: number };
  tile(): { x: number; y: number };
  useTool(): void;
  toast(msg: string): void;
  fail(msg: string): void;
  floatText(x: number, y: number, str: string, color?: string): void;
  flyIcon(x: number, y: number, icon: string): void;
  burst(x: number, y: number, color: number, n: number): void;
}

export class FishingCtl {
  phase: Phase = 'idle';
  private sess: FishSession | null = null; // offline saja
  private tx = 0;
  private ty = 0;
  private biteAt = 0;
  private bobber: Phaser.GameObjects.Image;
  private line: Phaser.GameObjects.Graphics;
  private mark: Phaser.GameObjects.Image;
  private game: Minigame | null = null;
  private bobTween?: Phaser.Tweens.Tween;
  /** pelampung pemain lain (online), dipakai ulang (pool kecil) */
  private remote = new Map<string, Phaser.GameObjects.Image>();

  constructor(private h: FishHost) {
    const sc = h.scene;
    this.bobber = sc.add.image(0, 0, 'atlas', 'bobber').setDepth(DEPTH.FX - 1).setVisible(false);
    this.line = sc.add.graphics().setDepth(DEPTH.FX - 2);
    this.mark = sc.add.image(0, 0, 'atlas', 'exclaim').setDepth(DEPTH.FX + 2).setVisible(false);
  }

  get active(): boolean {
    return this.phase !== 'idle';
  }

  private now(): number {
    return Date.now();
  }

  /** Mulai lempar ke petak air (tx,ty). */
  async start(tx: number, ty: number): Promise<void> {
    if (this.phase !== 'idle') return;
    const s = ctx.state;
    this.tx = tx;
    this.ty = ty;
    this.phase = 'busy';
    let wait = 0;
    if (ctx.net) {
      const r = await ctx.net.request('fish', { op: 'cast', tx, ty, sel: s.selected });
      if (r.err) return this.end(String(r.err), false);
      wait = Number(r.wait) || 3000;
    } else {
      const r = castLine(s, tx, ty, this.h.tile(), this.now(), Math.random, s.vehicles?.riding === 'perahu');
      if (!r.ok) return this.end(r.msg, false);
      this.sess = r.session;
      wait = r.wait;
      bus.emit(EV.STATE_CHANGED);
      bus.emit(EV.INVENTORY_CHANGED);
    }
    this.h.useTool();
    ctx.audio.play('plant');
    this.biteAt = this.now() + wait;
    this.phase = 'wait';
    const px = tx * TILE + TILE / 2;
    const py = ty * TILE + TILE / 2;
    this.bobber.setPosition(px, py).setVisible(true).setAlpha(1);
    this.bobTween?.stop();
    this.bobTween = this.h.scene.tweens.add({ targets: this.bobber, y: py + 1, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.h.burst(px, py, 0xcfe8ff, 5);
  }

  /** Dipanggil tiap frame dari FarmScene. `pressed` = aksi baru ditekan. */
  update(dtMs: number, pressed: boolean, moved: boolean): void {
    if (this.phase === 'idle') return;
    this.drawLine();
    const now = this.now();
    if (this.phase === 'wait') {
      if (moved) return this.cancel('Kail ditarik.');
      if (pressed) return void this.hook(); // terlalu cepat: server/fungsi yang menolak
      if (now >= this.biteAt) {
        this.phase = 'bite';
        this.mark.setPosition(this.h.feet().x, this.h.feet().y - 22).setVisible(true);
        ctx.audio.play('coin');
        this.bobTween?.stop();
        this.bobber.y += 2;
      }
    } else if (this.phase === 'bite') {
      if (pressed) return void this.hook();
      if (moved) return this.cancel('Kail ditarik.');
      // terlambat: kirim juga supaya server menutup sesi
      if (now > this.biteAt + FISHING.hookWindowMs) return void this.hook();
    } else if (this.phase === 'reel' && this.game) {
      const hold = ctx.input.isDown('action');
      stepMinigame(this.game, Math.min(0.05, dtMs / 1000), hold, Math.random);
      this.bobber.x = this.tx * TILE + TILE / 2 + (this.game.fishPos - 0.5) * 6;
      if (this.game.done) void this.finish(this.game.done === 'won');
    }
  }

  private async hook(): Promise<void> {
    this.phase = 'busy';
    this.mark.setVisible(false);
    let info: FishInfo | null = null;
    if (ctx.net) {
      const r = await ctx.net.request('fish', { op: 'hook' });
      if (r.err) return this.end(String(r.err), false);
      info = r.info as FishInfo;
    } else if (this.sess) {
      const r = hookFish(ctx.state, this.sess, this.now());
      if (!r.ok) return this.end(r.msg, false);
      info = r.info;
    }
    if (!info) return this.end('Ikannya lepas.', false);
    ctx.audio.play('harvest');
    this.game = newMinigame(info, Math.random);
    this.phase = 'reel';
    bus.emit(EV.FISH_GAME, this.game);
  }

  private async finish(won: boolean): Promise<void> {
    this.phase = 'busy';
    bus.emit(EV.FISH_GAME, null);
    this.game = null;
    let res: ReelResult;
    if (ctx.net) {
      const r = await ctx.net.request('fish', { op: 'reel', won });
      if (r.err) return this.end(String(r.err), false);
      res = r.res as ReelResult;
    } else {
      res = reelFish(ctx.state, this.sess!, won, this.now(), Math.random);
      bus.emit(EV.INVENTORY_CHANGED);
      bus.emit(EV.STATE_CHANGED);
    }
    if (res.ok && res.item) {
      const f = this.h.feet();
      this.h.flyIcon(this.tx * TILE + 8, this.ty * TILE + 4, `icon_${res.item}`);
      this.h.floatText(f.x, f.y - 18, res.size ? `${ITEMS[res.item].name} ${res.size} cm` : ITEMS[res.item].name, res.record || res.first ? '#ffe14a' : '#ffffff');
      ctx.audio.play('harvest');
      let msg = res.msg;
      if (res.treasure?.gold) msg += ` Peti kecil: +${res.treasure.gold}G!`;
      else if (res.treasure?.item) msg += ` Peti kecil: +${res.treasure.qty} ${ITEMS[res.treasure.item].name}!`;
      this.end(msg, true);
    } else this.end(res.msg, false);
  }

  cancel(msg?: string): void {
    if (this.phase === 'idle') return;
    if (ctx.net && this.phase !== 'busy') ctx.net.send('fish', { op: 'cancel' });
    this.end(msg ?? '', true);
  }

  private end(msg: string, ok: boolean): void {
    this.phase = 'idle';
    this.sess = null;
    this.game = null;
    bus.emit(EV.FISH_GAME, null);
    this.bobTween?.stop();
    this.bobber.setVisible(false);
    this.mark.setVisible(false);
    this.line.clear();
    if (msg) (ok ? this.h.toast : this.h.fail).call(this.h, msg);
  }

  private drawLine(): void {
    const f = this.h.feet();
    const g = this.line.clear();
    if (!this.bobber.visible) return;
    g.lineStyle(1, 0xffffff, 0.7).beginPath().moveTo(f.x + 4, f.y - 14).lineTo(this.bobber.x, this.bobber.y - 2).strokePath();
  }

  /** Efek memancing pemain lain (online). */
  remoteFx(sid: string, ev: string, tx: number, ty: number, item?: string): void {
    let img = this.remote.get(sid);
    if (ev === 'cast') {
      if (!img) {
        img = this.h.scene.add.image(0, 0, 'atlas', 'bobber').setDepth(DEPTH.FX - 1);
        this.remote.set(sid, img);
      }
      img.setPosition(tx * TILE + TILE / 2, ty * TILE + TILE / 2).setVisible(true);
    } else {
      img?.setVisible(false);
      if (ev === 'catch' && item) this.h.burst(tx * TILE + 8, ty * TILE + 8, 0xcfe8ff, 6);
    }
  }

  removeRemote(sid: string): void {
    this.remote.get(sid)?.destroy();
    this.remote.delete(sid);
  }
}
