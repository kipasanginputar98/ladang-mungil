// Scene utama: dunia ladang, pemain, NPC, tanaman, dan interaksi.
import Phaser from 'phaser';
import { CHAR_TO_TILE, DEPTH, T, TILE } from '../config';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { plotKey } from '../core/state';
import { ITEMS, MAP, NPC } from '../data';
import { Player } from '../entities/Player';
import { Npc } from '../entities/Npc';
import { Animal } from '../entities/Animal';
import { fillTrough, interactAnimal } from '../systems/AnimalSystem';
import { getPlot, harvest, isField, isRipe, plant, till, water } from '../systems/FarmSystem';
import { selectedSlot, removeAt, select, HOTBAR } from '../systems/InventorySystem';
import { ship } from '../systems/EconomySystem';
import { endDay } from '../systems/DaySystem';
import { saveGame } from '../systems/SaveSystem';
import { SLOT_ACTIONS } from '../systems/InputSystem';
import { worldZoom } from '../ui/layout';

type Rect = { x: number; y: number; w: number; h: number };
const inRect = (r: Rect, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

export class FarmScene extends Phaser.Scene {
  private layer!: Phaser.Tilemaps.TilemapLayer;
  private player!: Player;
  private npc!: Npc;
  private animals: Animal[] = [];
  private troughImg!: Phaser.GameObjects.Image;
  private cropSprites = new Map<string, Phaser.GameObjects.Image>();
  private cursor!: Phaser.GameObjects.Image;
  private target = { x: 0, y: 0 };
  private stepTimer = 0;
  private cleanup: (() => void)[] = [];

  constructor() {
    super('Farm');
  }

  create(): void {
    const s = ctx.state;
    this.cropSprites.clear();
    this.cleanup = [];

    // ---- tilemap ----
    const data = MAP.ground.map((row) => row.split('').map((ch) => CHAR_TO_TILE[ch] ?? T.GRASS));
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    this.layer = map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    this.layer.setDepth(DEPTH.GROUND);
    this.layer.setCollision([T.WATER, T.FENCE_H, T.FENCE_V]);
    const W = MAP.width * TILE;
    const H = MAP.height * TILE;
    this.physics.world.setBounds(0, 0, W, H);

    // ---- objek statis ----
    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => {
      const z = this.add.zone(x, y, w, h).setOrigin(0);
      this.physics.add.existing(z, true);
      solids.add(z);
    };
    MAP.ground.forEach((row, y) =>
      row.split('').forEach((ch, x) => {
        if (ch !== 'T') return;
        this.add
          .image(x * TILE + TILE / 2, y * TILE + TILE + 2, 'atlas', 'tree')
          .setOrigin(0.5, 1)
          .setDepth(DEPTH.WORLD + y * TILE + TILE);
        block(x * TILE + 3, y * TILE + 6, TILE - 6, TILE - 6);
      }),
    );
    const { house, shop, bin } = MAP.objects;
    this.add
      .image(house.x * TILE, (house.y + house.h) * TILE, 'atlas', 'house')
      .setOrigin(0, 1)
      .setDepth(DEPTH.WORLD + (house.y + house.h) * TILE);
    block(house.x * TILE, house.y * TILE, house.w * TILE, house.h * TILE);
    this.add
      .image(shop.x * TILE, (shop.y + shop.h) * TILE, 'atlas', 'shop')
      .setOrigin(0, 1)
      .setDepth(DEPTH.WORLD + (shop.y + shop.h) * TILE);
    block(shop.x * TILE, shop.y * TILE, shop.w * TILE, shop.h * TILE);
    this.add
      .image(bin.x * TILE + TILE / 2, bin.y * TILE + TILE, 'atlas', 'bin')
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.WORLD + bin.y * TILE + TILE);
    block(bin.x * TILE + 1, bin.y * TILE + 4, TILE - 2, TILE - 4);

    // ---- kandang ternak ----
    const pen = MAP.objects.pen;
    this.add
      .image(pen.barn.x * TILE, (pen.barn.y + pen.barn.h) * TILE, 'atlas', 'barn')
      .setOrigin(0, 1)
      .setDepth(DEPTH.WORLD + (pen.barn.y + pen.barn.h) * TILE);
    block(pen.barn.x * TILE, pen.barn.y * TILE, pen.barn.w * TILE, pen.barn.h * TILE);
    this.troughImg = this.add
      .image(pen.trough.x * TILE, (pen.trough.y + 1) * TILE + 1, 'atlas', 'trough_empty')
      .setOrigin(0, 1)
      .setDepth(DEPTH.WORLD + (pen.trough.y + 1) * TILE);
    block(pen.trough.x * TILE, pen.trough.y * TILE + 4, pen.trough.w * TILE, TILE - 4);
    this.animals = [];
    this.syncAnimals();

    // ---- tanah & tanaman dari save ----
    for (let y = 0; y < MAP.height; y++) for (let x = 0; x < MAP.width; x++) if (isField(x, y)) this.refreshTile(x, y);

    // ---- karakter ----
    // save lama bisa menyimpan posisi yang sekarang tertutup objek baru (mis. kandang): pindah ke depan pintu
    if (!this.walkable(s.player.x, s.player.y)) {
      const door = MAP.objects.house.door;
      s.player = { x: door.x, y: door.y + 1, facing: 'down' };
    }
    this.player = new Player(this, s.player.x, s.player.y);
    this.player.face(s.player.facing);
    this.npc = new Npc(this, MAP.objects.npc.spawn, MAP.objects.npc.route);
    this.physics.add.collider(this.player, this.layer);
    this.physics.add.collider(this.player, solids);
    this.physics.add.collider(this.player, this.npc);
    this.physics.add.collider(this.npc, solids);

    this.cursor = this.add.image(0, 0, 'atlas', 'cursor').setOrigin(0).setDepth(DEPTH.SOIL_FX).setAlpha(0.8);
    this.tweens.add({ targets: this.cursor, alpha: 0.35, duration: 500, yoyo: true, repeat: -1 });

    // ---- kamera ----
    const cam = this.cameras.main;
    cam.setBounds(0, 0, W, H);
    cam.setRoundPixels(true);
    this.onResize();
    this.followCamera(0, true);
    // setelah physics menyinkronkan posisi sprite, baru kamera digeser (tanpa lag 1 frame)
    const onPost = (_t: number, d: number) => this.followCamera(d);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, onPost);
    this.cleanup.push(() => this.events.off(Phaser.Scenes.Events.POST_UPDATE, onPost));
    this.scale.on('resize', this.onResize, this);
    this.cleanup.push(() => this.scale.off('resize', this.onResize, this));
    cam.fadeIn(300);

    // ---- event ----
    const on = (ev: string, fn: (...a: never[]) => void) => {
      bus.on(ev, fn, this);
      this.cleanup.push(() => bus.off(ev, fn, this));
    };
    on(EV.REQUEST_SLEEP, () => this.sleep(false));
    on(EV.WORLD_CLICK, (sx: number, sy: number) => this.onWorldClick(sx, sy));
    on(EV.QUIT_TO_MENU, () => this.quitToMenu());
    on(EV.MODAL_CLOSED, () => (this.npc.talking = false));
    on(EV.ANIMALS_CHANGED, () => this.syncAnimals());

    const onHide = () => {
      if (document.visibilityState === 'hidden') this.save();
    };
    document.addEventListener('visibilitychange', onHide);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', onHide));
    this.events.once('shutdown', () => {
      this.cleanup.forEach((f) => f());
      this.cleanup = [];
    });

    this.scene.launch('UI');
    this.scene.bringToTop('UI');

    // petunjuk singkat untuk pemain baru
    if (!s.flags.tutorial) {
      s.flags.tutorial = true;
      const tips = [
        'Selamat datang di ladangmu!',
        'Cangkul tanah di dalam pagar, tanam benih, lalu siram.',
        'Tidur di rumah untuk memulihkan energi dan lanjut ke hari berikutnya.',
        'Jual hasil panen di kotak kayu (dibayar besok) atau di kios.',
      ];
      tips.forEach((t, i) => this.time.delayedCall(800 + i * 2600, () => this.toast(t)));
    }
  }

  private walkable(tx: number, ty: number): boolean {
    const ch = MAP.ground[ty]?.[tx];
    if (!ch || ch === 'T' || ch === '~' || ch === '-' || ch === '|') return false;
    const { house, shop, bin, pen } = MAP.objects;
    if (inRect(house, tx, ty) || inRect(shop, tx, ty) || inRect(pen.barn, tx, ty)) return false;
    if (tx === bin.x && ty === bin.y) return false;
    if (ty === pen.trough.y && tx >= pen.trough.x && tx < pen.trough.x + pen.trough.w) return false;
    return true;
  }

  /** Samakan sprite hewan dengan ctx.state.animals (setelah beli, tidur, atau load). */
  private syncAnimals(): void {
    const s = ctx.state;
    const keep = new Set(s.animals.map((a) => a.uid));
    this.animals = this.animals.filter((a) => {
      if (keep.has(a.uid)) return true;
      a.destroy();
      return false;
    });
    for (const st of s.animals) {
      const existing = this.animals.find((a) => a.uid === st.uid);
      if (existing) {
        existing.data_ = st;
        existing.refresh();
      } else this.animals.push(new Animal(this, st, MAP.objects.pen.roam));
    }
    this.troughImg?.setFrame(s.pen.feed > 0 ? 'trough_full' : 'trough_empty');
  }

  private animalAt(tx: number, ty: number): Animal | null {
    const cx = tx * TILE + TILE / 2;
    const cy = ty * TILE + TILE / 2;
    const pf = this.player.feet;
    let best: Animal | null = null;
    let bestD = Infinity;
    for (const a of this.animals) {
      const ay = a.y - 4;
      const d = Math.min(Phaser.Math.Distance.Between(a.x, ay, cx, cy), Phaser.Math.Distance.Between(a.x, ay, pf.x, pf.y) + 4);
      if (d < 14 && d < bestD) {
        best = a;
        bestD = d;
      }
    }
    return best;
  }

  private onResize(): void {
    const z = worldZoom(this.scale.width, this.scale.height);
    this.cameras.main.setZoom(z);
    this.followCamera(0, true);
  }

  // Kamera mengikuti pemain dengan smoothing eksponensial (tidak tergantung FPS),
  // lalu posisinya dibulatkan ke grid pixel layar supaya sprite tidak bergetar.
  private camPos = { x: 0, y: 0 };
  private followCamera(deltaMs: number, snap = false): void {
    const cam = this.cameras.main;
    if (!this.player) return;
    const tx = cam.clampX(this.player.x - cam.width / 2);
    const ty = cam.clampY(this.player.y - 8 - cam.height / 2);
    if (snap) {
      this.camPos.x = tx;
      this.camPos.y = ty;
    } else {
      const t = 1 - Math.exp(-(deltaMs / 1000) * 12);
      this.camPos.x += (tx - this.camPos.x) * t;
      this.camPos.y += (ty - this.camPos.y) * t;
      if (Math.abs(tx - this.camPos.x) < 0.05) this.camPos.x = tx;
      if (Math.abs(ty - this.camPos.y) < 0.05) this.camPos.y = ty;
    }
    const z = cam.zoom;
    cam.setScroll(Math.round(this.camPos.x * z) / z, Math.round(this.camPos.y * z) / z);
  }

  // ---------- tampilan tanah & tanaman ----------
  private refreshTile(x: number, y: number, pop = false): void {
    const p = getPlot(ctx.state, x, y);
    this.layer.putTileAt(p ? (p.watered ? T.TILLED_WET : T.TILLED) : T.FIELD, x, y);
    const key = plotKey(x, y);
    let spr = this.cropSprites.get(key);
    const c = p?.crop;
    if (!c) {
      spr?.destroy();
      this.cropSprites.delete(key);
      return;
    }
    const frame = c.withered ? 'crop_withered' : `crop_${c.id}_${c.stage}`;
    if (!spr) {
      spr = this.add.image(x * TILE + TILE / 2, y * TILE + TILE + 1, 'atlas', frame).setOrigin(0.5, 1);
      spr.setDepth(DEPTH.WORLD + y * TILE + TILE - 4);
      this.cropSprites.set(key, spr);
    } else spr.setFrame(frame);
    if (pop) {
      spr.setScale(0.6, 1.3);
      this.tweens.add({ targets: spr, scaleX: 1, scaleY: 1, duration: 380, ease: 'Back.out' });
    }
  }

  // ---------- efek ----------
  private burst(x: number, y: number, color: number, n: number, frame = 'px', spread = 10): void {
    for (let i = 0; i < n; i++) {
      const p = this.add.image(x, y, 'atlas', frame).setTint(color).setDepth(DEPTH.FX);
      const a = Math.random() * Math.PI * 2;
      const d = spread * (0.4 + Math.random() * 0.6);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d * 0.6 - 4,
        alpha: 0,
        duration: 350 + Math.random() * 250,
        ease: 'Quad.out',
        onComplete: () => p.destroy(),
      });
    }
  }

  private floatText(x: number, y: number, str: string, color = '#ffffff'): void {
    const t = this.add
      .text(x, y, str, {
        fontFamily: 'monospace',
        fontSize: '8px',
        fontStyle: 'bold',
        color,
        stroke: '#120c1a',
        strokeThickness: 2,
        resolution: Math.max(2, this.cameras.main.zoom),
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.FX + 1);
    this.tweens.add({ targets: t, y: y - 14, alpha: 0, duration: 900, ease: 'Quad.out', onComplete: () => t.destroy() });
  }

  private flyIcon(x: number, y: number, icon: string): void {
    const img = this.add.image(x, y, 'atlas', icon).setDepth(DEPTH.FX);
    this.tweens.add({
      targets: img,
      y: y - 18,
      duration: 260,
      ease: 'Quad.out',
      yoyo: false,
      onComplete: () =>
        this.tweens.add({
          targets: img,
          x: this.player.x,
          y: this.player.y - 10,
          scale: 0.4,
          alpha: 0.2,
          duration: 260,
          ease: 'Quad.in',
          onComplete: () => img.destroy(),
        }),
    });
  }

  private toast(msg: string): void {
    if (msg) bus.emit(EV.TOAST, msg);
  }

  private fail(msg: string): void {
    if (msg) {
      ctx.audio.play('error');
      this.toast(msg);
    }
  }

  private spend(cost: number): boolean {
    const s = ctx.state;
    if (cost <= 0) return true;
    if (s.energy < cost) {
      this.fail('Terlalu lelah... pulang dan tidur dulu.');
      return false;
    }
    s.energy -= cost;
    bus.emit(EV.STATE_CHANGED);
    return true;
  }

  // ---------- interaksi ----------
  private npcAt(tx: number, ty: number): boolean {
    const nf = this.npc.feet;
    const pf = this.player.feet;
    const cx = tx * TILE + TILE / 2;
    const cy = ty * TILE + TILE / 2;
    return Phaser.Math.Distance.Between(nf.x, nf.y, cx, cy) < 13 || Phaser.Math.Distance.Between(nf.x, nf.y, pf.x, pf.y) < 15;
  }

  private doAction(tx: number, ty: number): void {
    const s = ctx.state;
    const { house, shop, bin } = MAP.objects;
    const time = this.time.now;
    this.player.faceToward(tx, ty);

    if (this.npcAt(tx, ty)) {
      this.npc.talking = true;
      this.npc.faceToward(this.player.feet.x, this.player.feet.y);
      bus.emit(EV.OPEN_DIALOG, NPC.id);
      return;
    }
    if (inRect(house, tx, ty)) {
      bus.emit(EV.OPEN_SLEEP);
      return;
    }
    if (inRect(shop, tx, ty)) {
      bus.emit(EV.OPEN_SHOP);
      return;
    }
    if (tx === bin.x && ty === bin.y) {
      const sel = selectedSlot(s);
      const msg = ship(s, s.selected);
      if (sel && ITEMS[sel.id].kind === 'crop') {
        ctx.audio.play('coin');
        this.burst(bin.x * TILE + 8, bin.y * TILE + 4, 0xf7c948, 8);
        this.toast(msg);
      } else this.fail(msg);
      return;
    }

    // ternak: palung & hewan
    const pen = MAP.objects.pen;
    if (ty === pen.trough.y && tx >= pen.trough.x && tx < pen.trough.x + pen.trough.w) {
      const r = fillTrough(s);
      if (r.added > 0) {
        ctx.audio.play('plant');
        this.burst((pen.trough.x + 1) * TILE, pen.trough.y * TILE + 8, 0xe8cf86, 10, 'px', 12);
        this.troughImg.setFrame('trough_full');
        this.player.useTool(time);
        this.toast(r.msg);
      } else this.fail(r.msg);
      return;
    }
    const animal = inRect(pen, tx, ty) || inRect(pen, this.player.tile.x, this.player.tile.y) ? this.animalAt(tx, ty) : null;
    if (animal) {
      const r = interactAnimal(s, animal.uid);
      if (r.type === 'collect') {
        ctx.audio.play('harvest');
        this.flyIcon(animal.x, animal.y - 14, `icon_${r.item}`);
        this.floatText(animal.x, animal.y - 16, r.msg, '#fff3a6');
        animal.refresh();
        animal.hop();
      } else if (r.type === 'pet') {
        ctx.audio.play('plant');
        animal.hop();
        this.burst(animal.x, animal.y - 10, 0xffffff, 3, 'heart', 10);
        this.toast(r.msg);
      } else if (r.type === 'info') this.toast(r.msg);
      else this.fail(r.msg);
      return;
    }

    const slot = selectedSlot(s);
    const def = slot ? ITEMS[slot.id] : null;
    const px = tx * TILE + TILE / 2;
    const py = ty * TILE + TILE / 2;

    // air: isi penyiram
    if (MAP.ground[ty]?.[tx] === '~') {
      if (def?.id === 'can') {
        s.water = def.capacity ?? 20;
        ctx.audio.play('refill');
        this.burst(px, py, 0x9fd3ef, 10, 'drop', 12);
        this.toast('Penyiram terisi penuh.');
        bus.emit(EV.INVENTORY_CHANGED);
        this.player.useTool(time);
      }
      return;
    }

    // panen (keranjang = area 3x3, selain itu satu petak)
    if (def?.id === 'basket') {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.harvestAt(tx + dx, ty + dy, n * 60)) n++;
      if (n === 0) this.fail('Belum ada yang siap panen di sini.');
      else this.player.useTool(time);
      return;
    }
    if (isRipe(s, tx, ty)) {
      this.harvestAt(tx, ty, 0);
      return;
    }

    if (!def) return;
    if (def.id === 'hoe') {
      const p = getPlot(s, tx, ty);
      if (p && !p.crop?.withered) return this.fail(p.crop ? 'Ada tanaman di sini.' : '');
      if (!isField(tx, ty)) return this.fail('Hanya tanah ladang yang bisa dicangkul.');
      if (!this.spend(def.energy)) return;
      const r = till(s, tx, ty);
      if (!r.ok) return this.fail(r.msg);
      ctx.audio.play('hoe');
      this.player.useTool(time);
      this.burst(px, py + 2, 0x7a5233, 8, 'px', 9);
      this.refreshTile(tx, ty);
      if (r.msg) this.toast(r.msg);
    } else if (def.id === 'can') {
      if (s.water <= 0) return this.fail('Penyiram kosong. Isi di kolam.');
      const p = getPlot(s, tx, ty);
      if (!p) return this.fail(isField(tx, ty) ? 'Cangkul dulu tanahnya.' : '');
      if (p.watered) return;
      if (!this.spend(def.energy)) return;
      const r = water(s, tx, ty);
      if (!r.ok) return this.fail(r.msg);
      ctx.audio.play('water');
      this.player.useTool(time);
      this.burst(px, py, 0x74b3e8, 8, 'drop', 10);
      this.refreshTile(tx, ty);
      bus.emit(EV.INVENTORY_CHANGED);
    } else if (def.kind === 'seed' && def.cropId) {
      const r = plant(s, tx, ty, def.cropId);
      if (!r.ok) return this.fail(r.msg || (getPlot(s, tx, ty) ? '' : 'Cangkul dulu tanahnya.'));
      removeAt(s, s.selected, 1);
      ctx.audio.play('plant');
      this.player.useTool(time);
      this.refreshTile(tx, ty, true);
    } else if (def.kind === 'crop') {
      this.toast('Jual hasil panen di kotak kayu atau kios.');
    }
  }

  private harvestAt(tx: number, ty: number, delay: number): boolean {
    const s = ctx.state;
    if (!isRipe(s, tx, ty)) return false;
    const r = harvest(s, tx, ty);
    if (!r.ok) {
      this.fail(r.msg);
      return false;
    }
    const px = tx * TILE + TILE / 2;
    const py = ty * TILE + TILE / 2;
    this.time.delayedCall(delay, () => {
      ctx.audio.play('harvest');
      this.burst(px, py - 4, 0xfff3a6, 10, 'px', 12);
      if (r.item) this.flyIcon(px, py - 6, `icon_${r.item}`);
      this.floatText(px, py - 10, r.msg ?? '', '#fff3a6');
    });
    this.refreshTile(tx, ty, true);
    return true;
  }

  private onWorldClick(sx: number, sy: number): void {
    if (ctx.modal || ctx.busy) return;
    const wp = this.cameras.main.getWorldPoint(sx, sy);
    const tx = Math.floor(wp.x / TILE);
    const ty = Math.floor(wp.y / TILE);
    const pt = this.player.tile;
    if (Math.abs(tx - pt.x) <= 1 && Math.abs(ty - pt.y) <= 1 && !(tx === pt.x && ty === pt.y)) this.doAction(tx, ty);
    else {
      const f = this.player.front;
      this.doAction(f.x, f.y);
    }
  }

  // ---------- hari ----------
  private save(): void {
    const s = ctx.state;
    const t = this.player.tile;
    s.player = { x: t.x, y: t.y, facing: this.player.facing };
    saveGame(ctx.slot, s);
  }

  private sleep(fainted: boolean): void {
    if (ctx.busy) return;
    ctx.busy = true;
    ctx.input.releaseAll();
    this.player.move({ x: 0, y: 0 }, this.time.now);
    ctx.audio.play('sleep');
    if (fainted) this.toast('Kamu pingsan karena kelelahan...');
    const cam = this.cameras.main;
    cam.fadeOut(700, 10, 8, 24);
    cam.once('camerafadeoutcomplete', () => {
      const s = ctx.state;
      const sum = endDay(s, fainted);
      for (let y = 0; y < MAP.height; y++) for (let x = 0; x < MAP.width; x++) if (isField(x, y)) this.refreshTile(x, y);
      this.player.setPosition(s.player.x * TILE + TILE / 2, s.player.y * TILE + TILE - 1);
      this.player.face('down');
      this.followCamera(0, true);
      ctx.time.reset();
      saveGame(ctx.slot, s);
      this.syncAnimals();
      bus.emit(EV.NEW_DAY, sum);
      bus.emit(EV.STATE_CHANGED);
      bus.emit(EV.INVENTORY_CHANGED);
      this.time.delayedCall(500, () => {
        cam.fadeIn(700);
        ctx.busy = false;
        this.time.delayedCall(500, () => {
          for (const k of sum.grown) {
            const [x, y] = k.split(',').map(Number);
            this.refreshTile(x, y, true);
          }
        });
      });
    });
  }

  private quitToMenu(): void {
    this.save();
    ctx.modal = null;
    this.scene.stop('UI');
    this.scene.start('Menu');
  }

  // ---------- loop ----------
  update(time: number, delta: number): void {
    const s = ctx.state;
    const inp = ctx.input;
    const frozen = !!ctx.modal || ctx.busy;
    this.npc.tick(time, this.player.feet, frozen);
    if (!ctx.busy) for (const a of this.animals) a.tick(time, delta);

    if (frozen) {
      this.player.move({ x: 0, y: 0 }, time);
      this.cursor.setVisible(false);
      return;
    }

    // ganti item
    SLOT_ACTIONS.forEach((a, i) => {
      if (inp.consume(a) && i < HOTBAR) {
        select(s, i);
        ctx.audio.play('click');
      }
    });
    if (inp.consume('next')) select(s, s.selected + 1);
    if (inp.consume('prev')) select(s, s.selected - 1);
    if (inp.consume('bag')) bus.emit(EV.OPEN_BAG);
    if (inp.consume('menu')) bus.emit(EV.OPEN_PAUSE);

    // gerak
    const moving = this.player.move(inp.move(), time);
    if (moving) {
      this.stepTimer -= delta;
      if (this.stepTimer <= 0) {
        ctx.audio.play('step');
        this.stepTimer = 260;
      }
    }

    // target: tile yang di-hover mouse (kalau dekat) atau tile di depan pemain
    const f = this.player.front;
    this.target = f;
    const ptr = this.input.activePointer;
    if (!inp.touchMode && !ptr.wasTouch && ptr.x > 0) {
      const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
      const tx = Math.floor(wp.x / TILE);
      const ty = Math.floor(wp.y / TILE);
      const pt = this.player.tile;
      if (Math.abs(tx - pt.x) <= 1 && Math.abs(ty - pt.y) <= 1 && !(tx === pt.x && ty === pt.y)) this.target = { x: tx, y: ty };
    }
    this.cursor.setVisible(true).setPosition(this.target.x * TILE, this.target.y * TILE);

    if (inp.consume('action')) this.doAction(f.x, f.y);

    // waktu
    if (ctx.time.update(s, delta)) this.sleep(true);
  }
}
