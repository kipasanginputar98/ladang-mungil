// Scene utama: dunia ladang, pemain, NPC, tanaman, dan interaksi.
import Phaser from 'phaser';
import { CHAR_TO_TILE, DEPTH, T, TILE } from '../config';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { plotKey } from '../core/state';
import { FURN_BY_ID, ITEMS, MAP, NPC, REGIONS, REGION_BY_ID, PROGRESS } from '../data';
import { FishingCtl } from './FishingCtl';
import { equipTackle, zoneAt } from '../systems/FishingSystem';
import { pickFurniture, placeFurniture, yardAt } from '../systems/HouseSystem';
import { doorTile, myRegionId, regionAtHouse, regionAtPen } from '../systems/RegionSystem';
import type { AnimalState, PenState } from '../core/state';
import { Player } from '../entities/Player';
import { Npc } from '../entities/Npc';
import { Animal } from '../entities/Animal';
import { RemotePlayer } from '../entities/RemotePlayer';
import { Bubbles } from '../entities/Bubbles';
import { VehicleSprite } from '../entities/VehicleSprite';
import { hasBuff } from '../systems/CraftSystem';
import { blockedFor, dismount, isPost, mount, riding, speedMul, vehicles } from '../systems/VehicleSystem';
import { CHAT } from '../systems/ChatFilter';
import type { ChatMsg } from '../core/ctx';
import { skinPrefix } from '../art/generate';
import type { RemoteInfo } from '../core/ctx';
import type { Facing } from '../core/state';
import type { DaySummary } from '../systems/DaySystem';
import { getPlot, isField } from '../systems/FarmSystem';
import { houseOutcome, inRect, resolveAction, isBlocked, type ActionHints, type Outcome } from '../systems/ActionSystem';
import { isBoard } from '../systems/ProgressSystem';
import { select, HOTBAR } from '../systems/InventorySystem';
import { endDay } from '../systems/DaySystem';
import { refreshMine } from '../systems/MiningSystem';
import { refreshWood } from '../systems/WoodSystem';
import { refreshForage } from '../systems/ForageSystem';
import { saveGame } from '../systems/SaveSystem';
import { SLOT_ACTIONS } from '../systems/InputSystem';
import { worldZoom } from '../ui/layout';
import { PetSprite } from '../entities/PetSprite';
import { petCode } from '../systems/PetSystem';


export class FarmScene extends Phaser.Scene {
  private layer!: Phaser.Tilemaps.TilemapLayer;
  private player!: Player;
  private npc!: Npc;
  private animals: Animal[] = [];
  private troughImgs = new Map<string, Phaser.GameObjects.Image>();
  private houseImgs = new Map<string, Phaser.GameObjects.Image>();
  /** Dekorasi halaman semua kavling ("region:i" -> sprite), dipakai ulang. */
  private yardImgs = new Map<string, Phaser.GameObjects.Image>();
  private regionLabels = new Map<string, Phaser.GameObjects.Text>();
  private cropSprites = new Map<string, Phaser.GameObjects.Image>();
  /** Batu urat di gua dan tanaman liar ("x,y" -> sprite). */
  private wildSprites = new Map<string, Phaser.GameObjects.Image>();
  private cursor!: Phaser.GameObjects.Image;
  private fishing!: FishingCtl;
  private target = { x: 0, y: 0 };
  private stepTimer = 0;
  private cleanup: (() => void)[] = [];
  // ---- online ----
  private remotes = new Map<string, RemotePlayer>();
  private bubbles!: Bubbles;
  private veh!: VehicleSprite;
  private pet!: PetSprite;
  private postImgs: Phaser.GameObjects.Image[] = [];
  private sendAcc = 0;
  private lastSent = { x: 0, y: 0, f: '' };

  constructor() {
    super('Farm');
  }

  create(): void {
    const s = ctx.state;
    this.cropSprites.clear();
    this.wildSprites.clear();
    this.cleanup = [];
    this.remotes.clear();
    const net = ctx.net;
    if (net) {
      // posisi awal dari server (pixel) -> tile untuk pemeriksaan di bawah
      s.player = { x: Math.floor(net.pos.x / TILE), y: Math.floor((net.pos.y - 3) / TILE), facing: net.pos.f as Facing };
    }

    // ---- tilemap ----
    const data = MAP.ground.map((row) => row.split('').map((ch) => CHAR_TO_TILE[ch] ?? T.GRASS));
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    this.layer = map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    this.layer.setDepth(DEPTH.GROUND);
    this.layer.setCollision([T.WATER, T.DEEP, T.FENCE_H, T.FENCE_V, T.ROCK]);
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
    const { shop } = MAP.objects;
    // rumah + kotak kirim tiap kavling (rumah selalu di sebelah kebun pemiliknya)
    for (const r of REGIONS) {
      const house = r.house;
      const img = this.add
        .image(house.x * TILE, (house.y + house.h) * TILE, 'atlas', 'house_0')
        .setOrigin(0, 1)
        .setDepth(DEPTH.WORLD + (house.y + house.h) * TILE);
      this.houseImgs.set(r.id, img);
      block(house.x * TILE, house.y * TILE, house.w * TILE, house.h * TILE);
      const bin = r.bin;
      this.add
        .image(bin.x * TILE + TILE / 2, bin.y * TILE + TILE, 'atlas', 'bin')
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.WORLD + bin.y * TILE + TILE);
      block(bin.x * TILE + 1, bin.y * TILE + 4, TILE - 2, TILE - 4);
    }
    this.add
      .image(shop.x * TILE, (shop.y + shop.h) * TILE, 'atlas', 'shop')
      .setOrigin(0, 1)
      .setDepth(DEPTH.WORLD + (shop.y + shop.h) * TILE);
    block(shop.x * TILE, shop.y * TILE, shop.w * TILE, shop.h * TILE);

    // ---- kandang ternak (kandang utama + kandang tiap kavling) ----
    this.troughImgs.clear();
    this.regionLabels.clear();
    for (const r of REGIONS) {
      const pen = r.pen;
      if (pen.barn) {
        this.add
          .image(pen.barn.x * TILE, (pen.barn.y + pen.barn.h) * TILE, 'atlas', 'barn')
          .setOrigin(0, 1)
          .setDepth(DEPTH.WORLD + (pen.barn.y + pen.barn.h) * TILE);
        block(pen.barn.x * TILE, pen.barn.y * TILE, pen.barn.w * TILE, pen.barn.h * TILE);
      }
      const img = this.add
        .image(pen.trough.x * TILE, (pen.trough.y + 1) * TILE + 1, 'atlas', 'trough_empty')
        .setOrigin(0, 1)
        .setDepth(DEPTH.WORLD + (pen.trough.y + 1) * TILE);
      this.troughImgs.set(r.id, img);
      block(pen.trough.x * TILE, pen.trough.y * TILE + 4, pen.trough.w * TILE, TILE - 4);
      // papan nama pemilik di atas ladang
      const label = this.add
        .text(r.label.x * TILE + TILE / 2, r.label.y * TILE + 2, '', {
          fontFamily: 'monospace',
          fontSize: '7px',
          fontStyle: 'bold',
          color: '#fff3c4',
          backgroundColor: '#5a3a22',
          padding: { x: 2, y: 1 },
          resolution: Math.max(2, this.cameras.main.zoom * 2),
        })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.WORLD + r.label.y * TILE + 2);
      this.regionLabels.set(r.id, label);
    }
    this.refreshLabels();
    this.yardImgs.clear();
    this.syncHouses();
    this.animals = [];
    this.syncAnimals();

    // ---- gua & tanaman liar ----
    const cave = MAP.objects.cave;
    this.add
      .text(cave.label.x * TILE + TILE / 2, cave.label.y * TILE + 12, 'Gua Tambang', {
        fontFamily: 'monospace',
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#e6e0f0',
        backgroundColor: '#3a3242',
        padding: { x: 2, y: 1 },
        resolution: Math.max(2, this.cameras.main.zoom * 2),
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.WORLD + cave.label.y * TILE + 12);
    if (!net) {
      // offline: batu & tanaman liar dibuat di perangkat (save lama / game baru)
      refreshMine(s, Math.random);
      refreshWood(s);
      s.forage = refreshForage(s, s.forage, Math.random);
    }
    this.syncWild();

    // ---- tanah & tanaman dari save ----
    for (let y = 0; y < MAP.height; y++) for (let x = 0; x < MAP.width; x++) if (isField(x, y)) this.refreshTile(x, y);

    // ---- karakter ----
    // save lama bisa menyimpan posisi yang sekarang tertutup objek baru (mis. kandang): pindah ke depan pintu
    if (!this.walkable(s.player.x, s.player.y)) {
      const door = doorTile(myRegionId(s));
      s.player = { x: door.x, y: door.y, facing: 'down' };
    }
    this.player = new Player(this, s.player.x, s.player.y, net ? skinPrefix(net.skin) : 'player');
    if (net && this.walkable(s.player.x, s.player.y)) this.player.setPosition(net.pos.x, net.pos.y);
    this.player.face(s.player.facing);
    this.npc = new Npc(this, MAP.objects.npc.spawn, MAP.objects.npc.route);
    // di perahu: air tidak menghalangi (daratan dicegah manual di boatClamp)
    this.physics.add.collider(this.player, this.layer, undefined, () => !riding(ctx.state)?.water);
    this.physics.add.collider(this.player, solids, undefined, () => !riding(ctx.state)?.water);
    this.veh = new VehicleSprite(this);
    this.pet = new PetSprite(this);
    this.syncVehicle();
    this.events.on('postupdate', (_t: number, dt: number) => {
      this.veh.update(this.player.x, this.player.y, this.player.facing, this.player.y);
      this.pet.update(this.player.x, this.player.y, this.player.facing, dt, riding(ctx.state)?.id !== 'perahu');
    });
    // tiang pos perjalanan cepat
    {
      const b = PROGRESS.quests.board;
      this.postImgs.push(this.add.image(b.x * TILE + 8, b.y * TILE + 16, 'atlas', 'board').setOrigin(0.5, 1).setDepth(DEPTH.WORLD + b.y * TILE + 15));
    }
    for (const p of MAP.objects.posts) this.postImgs.push(this.add.image(p.x * TILE + 8, p.y * TILE + 16, 'atlas', 'post').setOrigin(0.5, 1).setDepth(DEPTH.WORLD + p.y * TILE + 15));
    this.physics.add.collider(this.player, this.npc);
    this.physics.add.collider(this.npc, solids);

    this.fishing = new FishingCtl({
      scene: this,
      feet: () => this.player.feet,
      tile: () => this.player.tile,
      useTool: () => this.player.useTool(this.time.now),
      toast: (m) => this.toast(m),
      fail: (m) => this.fail(m),
      floatText: (x, y, t, c) => this.floatText(x, y, t, c),
      flyIcon: (x, y, i) => this.flyIcon(x, y, i),
      burst: (x, y, c, n) => this.burst(x, y, c, n),
    });
    this.cleanup.push(() => this.fishing.cancel());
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
    on(EV.NET_HOUSES, () => this.syncHouses());
    on(EV.STATE_CHANGED, () => this.syncVehicle());
    on(EV.RIDE, (id: string | null) => void this.rideOp(id ? 'mount' : 'dismount', id));
    on(EV.TRAVEL_TO, (tx: number, ty: number, name: string) => {
      const cam = this.cameras.main;
      cam.fadeOut(180, 0, 0, 0);
      cam.once('camerafadeoutcomplete', () => {
        this.teleport(tx, ty);
        this.player.face('down');
        cam.fadeIn(220, 0, 0, 0);
        this.toast(`Tiba di pos ${name}.`);
      });
    });
    this.bubbles = new Bubbles(this);
    if (net) {
      // gelembung di atas kepala (bisikan tidak ditampilkan supaya tetap rahasia)
      const who = (sid: string) => () => (sid === ctx.net?.sid ? this.player : this.remotes.get(sid) ?? null);
      on(EV.NET_CHAT, (m: ChatMsg) => {
        if (m.sid && !m.w) this.bubbles.say(m.sid, m.text, who(m.sid));
      });
      on(EV.NET_EMOTE, (sid: string, e: string) => {
        const em = CHAT.emotes.find((x) => x.id === e);
        if (em) this.bubbles.say(sid, em.emoji, who(sid), true);
      });
      net.others.forEach((o) => this.addRemote(o));
      on(EV.NET_PLAYER_JOIN, (o: RemoteInfo) => this.addRemote(o));
      on(EV.NET_PLAYER_LEAVE, (sid: string) => {
        this.bubbles.remove(sid);
        this.fishing.removeRemote(sid);
        this.remotes.get(sid)?.destroy();
        this.remotes.delete(sid);
      });
      on(EV.NET_SNAP, (list: [string, number, number, string, number, string?, string?][]) => {
        for (const [sid, x, y, f, asleep, v, pet] of list) {
          if (sid === ctx.net?.sid) continue;
          const r = this.remotes.get(sid);
          r?.push(x, y, f, !!asleep);
          r?.setVehicle(v);
          r?.setPet(pet);
        }
      });
      on(EV.NET_FX, (sid: string, tx: number, ty: number, o: Outcome) => {
        const mine = sid === ctx.net?.sid;
        if (o.t === 'fish') return void (!mine && this.fishing.remoteFx(sid, o.ev, tx, ty, o.item));
        // aksi pemain lain hanya ditampilkan kalau terlihat di layar
        if (mine || this.cameras.main.worldView.contains(tx * TILE + 8, ty * TILE + 8)) this.applyOutcome(o, tx, ty, mine);
      });
      on(EV.NET_FAIL, (o: Outcome) => {
        if (o.t === 'fail' || o.t === 'toast') this.fail(o.msg);
      });
      on(EV.NET_WILD, () => this.syncWild());
      on(EV.NET_PLOTS, (keys: string[]) => {
        for (const k of keys) {
          const [x, y] = k.split(',').map(Number);
          if (isField(x, y)) this.refreshTile(x, y);
        }
      });
      on(EV.NET_CORRECT, (x: number, y: number) => {
        this.player.setPosition(x, y);
        (this.player.body as Phaser.Physics.Arcade.Body).reset(x, y);
        this.lastSent = { x, y, f: this.player.facing };
      });
      on(EV.NET_WELCOME, (pos: { x: number; y: number; f: string }) => this.onWelcome(pos));
      on(EV.NET_NEWDAY, (pos: { x: number; y: number; f: string }, sum: DaySummary) => this.onNetNewDay(pos, sum));
    }

    const onHide = () => {
      if (document.visibilityState === 'hidden' && !ctx.net) this.save();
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
    return !isBlocked(tx, ty);
  }

  /** Tingkat rumah (gambar) dan dekorasi halaman semua kavling. */
  private syncHouses(): void {
    const s = ctx.state;
    const mine = myRegionId(s);
    const pub = ctx.net?.houses ?? {};
    const want = new Map<string, { id: string; x: number; y: number }>();
    for (const r of REGIONS) {
      const h = r.id === mine ? { tier: s.house?.tier ?? 0, yard: s.house?.yard ?? [] } : pub[r.id];
      this.houseImgs.get(r.id)?.setFrame(`house_${h?.tier ?? 0}`);
      (h?.yard ?? []).forEach((p, i) => want.set(`${r.id}:${i}`, p));
    }
    for (const [k, img] of this.yardImgs) {
      const w = want.get(k);
      if (w && img.frame.name === `furn_${w.id}`) {
        img.setPosition(w.x * TILE, (w.y + 1) * TILE).setDepth(DEPTH.WORLD + (w.y + 1) * TILE - (FURN_BY_ID[w.id]?.floor ? 15 : 1));
        continue;
      }
      img.destroy();
      this.yardImgs.delete(k);
    }
    for (const [k, p] of want) {
      if (this.yardImgs.has(k) || !FURN_BY_ID[p.id]) continue;
      const img = this.add
        .image(p.x * TILE, (p.y + 1) * TILE, 'atlas', `furn_${p.id}`)
        .setOrigin(0, 1)
        .setDepth(DEPTH.WORLD + (p.y + 1) * TILE - (FURN_BY_ID[p.id].floor ? 15 : 1));
      this.yardImgs.set(k, img);
    }
  }

  /** Nama pemilik di papan tiap kavling. */
  private refreshLabels(): void {
    const s = ctx.state;
    for (const [id, label] of this.regionLabels) {
      let str = '';
      if (ctx.net) {
        const who = s.owners?.[id];
        str = who ? `Kebun ${who}` : 'Kavling kosong';
        if (id === myRegionId(s)) str = 'Kebunmu';
        const d = ctx.net.defenses?.[id];
        if (who && d && (d.scarecrow || d.fence || d.dog)) str += ' (dijaga)';
      } else if (id !== 'main') str = 'Kavling (mode online)';
      label.setText(str).setVisible(str !== '');
    }
  }

  /** Semua kawanan yang ditampilkan: milik sendiri (ctx.state) + milik pemain lain (online). */
  private herds(): { region: string; animals: AnimalState[]; pen: PenState }[] {
    const s = ctx.state;
    const mine = myRegionId(s);
    const out = [{ region: mine, animals: s.animals, pen: s.pen }];
    const others = ctx.net?.herds ?? {};
    for (const [region, h] of Object.entries(others)) if (region !== mine) out.push({ region, ...h });
    return out;
  }

  /** Samakan sprite hewan dengan data kawanan (setelah beli, tidur, atau load). */
  private syncAnimals(): void {
    const herds = this.herds();
    const keep = new Set(herds.flatMap((h) => h.animals.map((a) => a.uid)));
    this.animals = this.animals.filter((a) => {
      if (keep.has(a.uid)) return true;
      a.destroy();
      return false;
    });
    for (const h of herds) {
      const def = REGION_BY_ID[h.region];
      if (!def) continue;
      for (const st of h.animals) {
        const existing = this.animals.find((a) => a.uid === st.uid);
        if (existing) {
          existing.data_ = st;
          existing.region = h.region;
          existing.refresh();
        } else {
          const a = new Animal(this, st, def.pen.roam);
          a.region = h.region;
          this.animals.push(a);
        }
      }
    }
    for (const [id, img] of this.troughImgs) {
      const h = herds.find((x) => x.region === id);
      img.setFrame(h && h.pen.feed > 0 ? 'trough_full' : 'trough_empty');
    }
    this.refreshLabels();
  }

  private animalAt(tx: number, ty: number): Animal | null {
    const cx = tx * TILE + TILE / 2;
    const cy = ty * TILE + TILE / 2;
    const pf = this.player.feet;
    let best: Animal | null = null;
    let bestD = Infinity;
    const mine = myRegionId(ctx.state);
    for (const a of this.animals) {
      if (a.region !== mine) continue;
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

  // ---------- interaksi ----------
  private npcAt(tx: number, ty: number): boolean {
    const nf = this.npc.feet;
    const pf = this.player.feet;
    const cx = tx * TILE + TILE / 2;
    const cy = ty * TILE + TILE / 2;
    return Phaser.Math.Distance.Between(nf.x, nf.y, cx, cy) < 13 || Phaser.Math.Distance.Between(nf.x, nf.y, pf.x, pf.y) < 15;
  }

  private doAction(tx: number, ty: number): void {
    this.player.faceToward(tx, ty);
    const pen = REGION_BY_ID[myRegionId(ctx.state)]?.pen ?? MAP.objects.pen;
    const pt = this.player.tile;
    const inPen = inRect(pen, tx, ty) || inRect(pen, pt.x, pt.y);
    const hints: ActionHints = {
      npcNear: this.npcAt(tx, ty),
      animalUid: inPen ? (this.animalAt(tx, ty)?.uid ?? null) : null,
      playerTile: pt,
      online: !!ctx.net,
    };
    const { shop } = MAP.objects;
    if (hints.npcNear) return this.applyOutcome({ t: 'npc' }, tx, ty);
    // memancing & memasang umpan/pelampung
    const sel = ctx.state.inventory[ctx.state.selected];
    const kind = sel ? ITEMS[sel.id]?.kind : null;
    if (sel?.id === 'rod') {
      if (zoneAt(tx, ty)) return void this.fishing.start(tx, ty);
      return this.fail('Hadap ke air (danau, sungai, atau laut) lalu lempar kail.');
    }
    if (kind === 'bait' || kind === 'bobber') return void this.equipTackle();
    if (isPost(tx, ty)) return void bus.emit(EV.OPEN_TRAVEL, this.player.tile);
    if (isBoard(tx, ty)) return void bus.emit(EV.OPEN_QUEST, true);
    if (this.pet?.active && Math.abs(this.pet.x - (tx * TILE + 8)) < 12 && Math.abs(this.pet.y - (ty * TILE + 14)) < 12) return void bus.emit(EV.OPEN_PET);
    if (riding(ctx.state)) return this.fail('Turun dulu dari kendaraan (tombol V / TURUN).');
    const home = regionAtHouse(tx, ty);
    if (home) return void this.enterHouse(home.id);
    if (inRect(shop, tx, ty)) return this.applyOutcome({ t: 'shop' }, tx, ty);
    if (this.yardAction(tx, ty)) return;
    // online: hasil langsung diprediksi & ditampilkan, server memeriksa dan mengoreksi bila perlu
    const o = resolveAction(ctx.state, tx, ty, hints);
    if (ctx.net) {
      if (ctx.net.down) return this.fail('Koneksi terputus...');
      ctx.net.sendAction(tx, ty, hints.animalUid ?? null, o.t);
    }
    this.applyOutcome(o, tx, ty);
  }

  /** Rumah sendiri: buka panel rumah. Rumah orang: berkunjung kalau diizinkan (online). */
  private async enterHouse(region: string): Promise<void> {
    const s = ctx.state;
    if (region === myRegionId(s)) return void bus.emit(EV.OPEN_HOUSE, null);
    const o = houseOutcome(s, region);
    if (!ctx.net || !s.owners?.[region]) return this.fail(o.t === 'fail' ? o.msg : 'Ini bukan rumahmu.');
    const r = await ctx.net.request('house', { op: 'view', region });
    if (r.err) return this.fail(String(r.err));
    ctx.audio.play('click');
    bus.emit(EV.OPEN_HOUSE, r.house);
  }

  /** Halaman rumah sendiri: taruh perabot yang dipilih, atau ambil dekorasi (tangan kosong / perabot). */
  private yardAction(tx: number, ty: number): boolean {
    const s = ctx.state;
    const r = REGION_BY_ID[myRegionId(s)];
    if (!r || !inRect(r.yard, tx, ty)) return false;
    const sel = s.inventory[s.selected];
    const run = async (payload: Record<string, unknown>, local: () => string | null, ok: string) => {
      let err: string | null;
      if (ctx.net) err = ((await ctx.net.request('house', payload)).err as string | null) ?? null;
      else err = local();
      if (err) return this.fail(err);
      ctx.audio.play('plant');
      this.toast(ok);
      this.burst(tx * TILE + 8, ty * TILE + 8, 0xfff3c4, 6);
      bus.emit(EV.INVENTORY_CHANGED);
      this.syncHouses();
    };
    if (sel?.id.startsWith('furn_')) {
      const name = ITEMS[sel.id].name;
      const inv = s.selected;
      void run({ op: 'place', where: 'yard', inv, x: tx, y: ty }, () => placeFurniture(s, 'yard', inv, tx, ty), `${name} ditaruh di halaman.`);
      return true;
    }
    const idx = yardAt(s.house, tx, ty);
    if (idx >= 0 && !sel) {
      const name = FURN_BY_ID[s.house!.yard[idx].id]?.name ?? 'Dekorasi';
      void run({ op: 'pick', where: 'yard', idx }, () => pickFurniture(s, 'yard', idx), `${name} kembali ke tas.`);
      return true;
    }
    return false;
  }

  private async equipTackle(): Promise<void> {
    const s = ctx.state;
    if (ctx.net) {
      const r = await ctx.net.request('fish', { op: 'equip', sel: s.selected });
      if (r.err) return this.fail(String(r.err));
      this.toast(String(r.msg ?? 'Terpasang.'));
    } else {
      const r = equipTackle(s);
      if (!r.ok) return this.fail(r.msg || 'Tidak bisa dipasang.');
      this.toast(r.msg);
    }
    ctx.audio.play('click');
    bus.emit(EV.INVENTORY_CHANGED);
  }

  /** Tampilkan hasil aksi (suara, partikel, update petak). Dipakai offline dan online. */
  applyOutcome(o: Outcome, tx: number, ty: number, mine = true): void {
    const time = this.time.now;
    const px = tx * TILE + TILE / 2;
    const py = ty * TILE + TILE / 2;
    const tool = () => mine && this.player.useTool(time);
    switch (o.t) {
      case 'npc':
        this.npc.talking = true;
        this.npc.faceToward(this.player.feet.x, this.player.feet.y);
        bus.emit(EV.OPEN_DIALOG, NPC.id);
        break;
      case 'sleep':
        bus.emit(EV.OPEN_SLEEP);
        break;
      case 'shop':
        bus.emit(EV.OPEN_SHOP);
        break;
      case 'ship':
        if (o.ok) {
          ctx.audio.play('coin');
          this.burst(tx * TILE + 8, ty * TILE + 4, 0xf7c948, 8);
          if (mine) this.toast(o.msg);
        } else if (mine) this.fail(o.msg);
        break;
      case 'trough':
        if (o.ok) {
          ctx.audio.play('plant');
          this.burst(px, py, 0xe8cf86, 10, 'px', 12);
          const owner = regionAtPen(tx, ty);
          if (owner) this.troughImgs.get(owner.id)?.setFrame('trough_full');
          tool();
          if (mine) this.toast(o.msg);
        } else if (mine) this.fail(o.msg);
        break;
      case 'animal': {
        const animal = this.animals.find((a) => a.uid === o.uid);
        const r = o.r;
        if (!animal) break;
        if (r.type === 'collect') {
          ctx.audio.play('harvest');
          if (mine) this.flyIcon(animal.x, animal.y - 14, `icon_${r.item}`);
          this.floatText(animal.x, animal.y - 16, r.msg, '#fff3a6');
          animal.refresh();
          animal.hop();
        } else if (r.type === 'pet') {
          ctx.audio.play('plant');
          animal.hop();
          this.burst(animal.x, animal.y - 10, 0xffffff, 3, 'heart', 10);
          if (mine) this.toast(r.msg);
        } else if (mine) {
          if (r.type === 'info') this.toast(r.msg);
          else this.fail(r.msg);
        }
        break;
      }
      case 'refill':
        ctx.audio.play('refill');
        this.burst(px, py, 0x9fd3ef, 10, 'drop', 12);
        if (mine) this.toast('Penyiram terisi penuh.');
        tool();
        break;
      case 'harvest':
        o.tiles.forEach((h, i) => {
          const hx = h.x * TILE + TILE / 2;
          const hy = h.y * TILE + TILE / 2;
          this.time.delayedCall(i * 60, () => {
            ctx.audio.play('harvest');
            this.burst(hx, hy - 4, 0xfff3a6, 10, 'px', 12);
            if (mine && h.item) this.flyIcon(hx, hy - 6, `icon_${h.item}`);
            this.floatText(hx, hy - 10, h.msg, '#fff3a6');
          });
          this.refreshTile(h.x, h.y, true);
        });
        tool();
        break;
      case 'steal-try':
      case 'try':
        tool();
        break;
      case 'mine': {
        const mx = o.x * TILE + TILE / 2;
        const my = o.y * TILE + TILE / 2;
        tool();
        ctx.audio.play(o.broke ? 'harvest' : 'hoe');
        this.burst(mx, my, 0x9a90a6, o.broke ? 14 : 6, 'px', o.broke ? 14 : 8);
        const img = this.wildSprites.get(`${o.x},${o.y}`);
        if (img && !o.broke) this.tweens.add({ targets: img, x: img.x + 1, duration: 40, yoyo: true, repeat: 1 });
        if (o.broke && o.drop) {
          if (mine) this.flyIcon(mx, my - 6, `icon_${o.drop.item}`);
          this.floatText(mx, my - 10, o.msg, '#e6e0f0');
        }
        this.syncWild();
        break;
      }
      case 'chop': {
        const cx = o.x * TILE + TILE / 2;
        const cy = o.y * TILE + TILE / 2;
        tool();
        ctx.audio.play(o.broke ? 'harvest' : 'hoe');
        this.burst(cx, cy, 0xb08050, o.broke ? 12 : 5, 'px', o.broke ? 12 : 8);
        const img = this.wildSprites.get(`${o.x},${o.y}`);
        if (img && !o.broke) this.tweens.add({ targets: img, x: img.x + 1, duration: 40, yoyo: true, repeat: 1 });
        if (o.broke && mine) {
          this.flyIcon(cx, cy - 6, 'icon_wood');
          this.floatText(cx, cy - 10, o.msg, '#ffe0b0');
        }
        this.syncWild();
        break;
      }
      case 'forage': {
        const fx = o.x * TILE + TILE / 2;
        const fy = o.y * TILE + TILE / 2;
        ctx.audio.play('harvest');
        this.burst(fx, fy - 4, 0xc8f0a0, 8, 'px', 10);
        if (mine) this.flyIcon(fx, fy - 6, `icon_${o.item}`);
        this.floatText(fx, fy - 10, o.msg, '#e8ffd0');
        // tanaman diambil (oleh siapa pun): hapus sprite
        if (ctx.state.forage) delete ctx.state.forage.items[`${o.x},${o.y}`];
        this.syncWild();
        break;
      }
      case 'eat':
        ctx.audio.play('plant');
        if (mine) this.toast(o.msg);
        bus.emit(EV.STATE_CHANGED);
        bus.emit(EV.INVENTORY_CHANGED);
        break;
      case 'steal': {
        const sx = o.x * TILE + TILE / 2;
        const sy = o.y * TILE + TILE / 2;
        ctx.audio.play('harvest');
        this.burst(sx, sy - 4, 0xd0b0ff, 8, 'px', 10);
        if (mine) this.flyIcon(sx, sy - 6, `icon_${o.item}`);
        this.floatText(sx, sy - 10, o.msg, '#e2c8ff');
        this.refreshTile(o.x, o.y);
        break;
      }
      case 'till':
        ctx.audio.play('hoe');
        tool();
        this.burst(px, py + 2, 0x7a5233, 8, 'px', 9);
        this.refreshTile(o.x, o.y);
        if (mine && o.msg) this.toast(o.msg);
        break;
      case 'water':
        ctx.audio.play('water');
        tool();
        this.burst(px, py, 0x74b3e8, 8, 'drop', 10);
        this.refreshTile(o.x, o.y);
        break;
      case 'plant':
        ctx.audio.play('plant');
        tool();
        this.refreshTile(o.x, o.y, true);
        break;
      case 'fail':
        if (mine) this.fail(o.msg);
        break;
      case 'toast':
        if (mine) this.toast(o.msg);
        break;
      case 'none':
        break;
    }
    if (mine) {
      bus.emit(EV.STATE_CHANGED);
      bus.emit(EV.INVENTORY_CHANGED);
    }
  }

  private onWorldClick(sx: number, sy: number): void {
    if (ctx.modal || ctx.busy) return;
    if (this.fishing.active) return ctx.input.tap('action'); // tap = tarik kail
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

  // ---------- online ----------
  private addRemote(o: RemoteInfo): void {
    if (o.sid === ctx.net?.sid) return;
    this.remotes.get(o.sid)?.destroy();
    const r = new RemotePlayer(this, o.sid, o.name, o.skin, o.x, o.y, o.f);
    r.setVehicle(o.v);
    this.remotes.set(o.sid, r);
  }

  // ---------- kendaraan ----------
  /** Samakan gambar & kecepatan kendaraan dengan state (setelah naik/turun/cat, atau data server). */
  /** Penanda untuk peta: kamu + pemain lain di room. */
  mapMarkers(): { name: string; x: number; y: number; me?: boolean }[] {
    const list: { name: string; x: number; y: number; me?: boolean }[] = [{ name: 'Kamu', x: this.player.x, y: this.player.y, me: true }];
    for (const r of this.remotes.values()) list.push({ name: r.playerName, x: r.x, y: r.y });
    return list;
  }

  syncVehicle(): void {
    this.pet?.set(petCode(ctx.state));
    const s = ctx.state;
    const v = riding(s);
    this.veh.set(v ? `${v.id}:${vehicles(s).owned[v.id]?.color ?? 0}` : null);
    this.player.speedMul = speedMul(s) * (hasBuff(s, 'cepat') ? 1.15 : 1);
    this.player.riding = !!v;
  }

  /** Perahu: jangan biarkan masuk daratan (cek tile di depan kaki per sumbu). */
  private boatClamp(dir: { x: number; y: number }): { x: number; y: number } {
    if (!riding(ctx.state)?.water) return dir;
    const f = this.player.feet;
    const ok = (dx: number, dy: number) => !blockedFor(ctx.state, Math.floor((f.x + dx) / TILE), Math.floor((f.y + dy) / TILE));
    const out = { ...dir };
    if (out.x && !ok(Math.sign(out.x) * 7, 0)) out.x = 0;
    if (out.y && !ok(0, Math.sign(out.y) * 5)) out.y = 0;
    if (out.x && out.y && !ok(Math.sign(out.x) * 7, Math.sign(out.y) * 5)) out.y = 0;
    return out;
  }

  /** Tombol V / NAIK-TURUN: turun kalau sedang naik; naik kalau cuma punya satu; selain itu buka panel. */
  toggleRide(id?: string): void {
    const s = ctx.state;
    const st = vehicles(s);
    const owned = Object.keys(st.owned);
    if (!owned.length) return this.fail('Belum punya kendaraan. Beli di kios Pak Rimba (tab Alat).');
    if (!st.riding && !id) {
      if (owned.length > 1) return void bus.emit(EV.OPEN_VEHICLE);
      id = owned[0];
    }
    void this.rideOp(st.riding ? 'dismount' : 'mount', id ?? null);
  }

  private async rideOp(op: 'mount' | 'dismount', id: string | null): Promise<void> {
    const s = ctx.state;
    const tile = this.player.tile;
    const facing = this.player.facing;
    let res: { err: string | null; to?: { x: number; y: number } };
    if (ctx.net) {
      const r = await ctx.net.request('veh', { op, id, f: facing });
      res = { err: (r.err as string | null) ?? null, to: r.to as { x: number; y: number } | undefined };
    } else res = op === 'mount' ? mount(s, id!, tile, facing) : dismount(s, tile, facing);
    if (res.err) return this.fail(res.err);
    if (res.to) this.teleport(res.to.x, res.to.y);
    this.syncVehicle();
    ctx.audio.play(op === 'mount' ? 'coin' : 'click');
    bus.emit(EV.STATE_CHANGED);
  }

  teleport(tx: number, ty: number): void {
    this.player.setPosition(tx * TILE + TILE / 2, ty * TILE + TILE - 1);
    (this.player.body as Phaser.Physics.Arcade.Body).reset(this.player.x, this.player.y);
    this.lastSent = { x: -1, y: -1, f: '' };
  }

  /** Kirim posisi sendiri ke server ~12x per detik (hanya kalau berubah). */
  private sendMove(delta: number): void {
    const net = ctx.net;
    if (!net || net.down) return;
    this.sendAcc += delta;
    if (this.sendAcc < 80) return;
    this.sendAcc = 0;
    const x = Math.round(this.player.x * 10) / 10;
    const y = Math.round(this.player.y * 10) / 10;
    const f = this.player.facing;
    if (x === this.lastSent.x && y === this.lastSent.y && f === this.lastSent.f) return;
    this.lastSent = { x, y, f };
    net.send('move', { x, y, f });
  }

  private redrawWorld(): void {
    for (let y = 0; y < MAP.height; y++) for (let x = 0; x < MAP.width; x++) if (isField(x, y)) this.refreshTile(x, y);
    this.syncAnimals();
    this.syncWild();
  }

  /** Samakan sprite batu urat (milik pemain ini) dan tanaman liar dengan state. */
  private syncWild(): void {
    const s = ctx.state;
    const want = new Map<string, string>();
    MAP.objects.cave.spots.forEach((p, i) => {
      const n = s.mine?.nodes[i];
      if (n) want.set(`${p.x},${p.y}`, `node_${n.ore}`);
    });
    for (const [k, id] of Object.entries(s.forage?.items ?? {})) want.set(k, `wild_${id}`);
    MAP.objects.stumps.forEach((p, i) => {
      if (s.woods?.nodes[i] !== undefined) want.set(`${p.x},${p.y}`, 'stump');
    });
    for (const [k, img] of this.wildSprites)
      if (want.get(k) !== img.frame.name) {
        img.destroy();
        this.wildSprites.delete(k);
      }
    for (const [k, frame] of want) {
      if (this.wildSprites.has(k)) continue;
      const [x, y] = k.split(',').map(Number);
      const img = this.add
        .image(x * TILE + TILE / 2, y * TILE + TILE, 'atlas', frame)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.WORLD + y * TILE + TILE - 2);
      this.wildSprites.set(k, img);
    }
  }

  /** Keadaan penuh dari server (setelah sambung ulang). */
  private onWelcome(pos: { x: number; y: number; f: string }): void {
    this.redrawWorld();
    this.player.setPosition(pos.x, pos.y);
    (this.player.body as Phaser.Physics.Arcade.Body).reset(pos.x, pos.y);
    this.lastSent = { x: pos.x, y: pos.y, f: pos.f };
    const keep = new Set(ctx.net?.others.map((o) => o.sid));
    for (const [sid, r] of this.remotes)
      if (!keep.has(sid)) {
        r.destroy();
        this.remotes.delete(sid);
      }
    ctx.net?.others.forEach((o) => !this.remotes.has(o.sid) && this.addRemote(o));
    bus.emit(EV.STATE_CHANGED);
    bus.emit(EV.INVENTORY_CHANGED);
  }

  /** Hari berganti di server (semua tidur atau jam 02:00). */
  private onNetNewDay(pos: { x: number; y: number; f: string }, sum: DaySummary): void {
    ctx.busy = true;
    ctx.input.releaseAll();
    this.player.move({ x: 0, y: 0 }, this.time.now);
    ctx.audio.play('sleep');
    if (sum.fainted) this.toast('Kamu pingsan karena kelelahan...');
    const cam = this.cameras.main;
    cam.fadeOut(700, 10, 8, 24);
    cam.once('camerafadeoutcomplete', () => {
      this.redrawWorld();
      this.player.setPosition(pos.x, pos.y);
      (this.player.body as Phaser.Physics.Arcade.Body).reset(pos.x, pos.y);
      this.player.face('down');
      this.lastSent = { x: pos.x, y: pos.y, f: 'down' };
      this.followCamera(0, true);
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

  // ---------- hari ----------
  private save(): void {
    if (ctx.net) return; // mode online: dunia disimpan di server
    const s = ctx.state;
    const t = this.player.tile;
    s.player = { x: t.x, y: t.y, facing: this.player.facing };
    saveGame(ctx.slot, s);
  }

  private sleep(fainted: boolean): void {
    if (ctx.busy) return;
    if (ctx.net) {
      // online: tandai siap tidur; hari berganti saat semua pemain tidur (lihat onNetNewDay)
      ctx.input.releaseAll();
      this.player.move({ x: 0, y: 0 }, this.time.now);
      ctx.net.send('sleep', { on: true });
      return;
    }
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
      refreshMine(s, Math.random);
      refreshWood(s);
      s.forage = refreshForage(s, s.forage, Math.random);
      this.syncWild();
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
    ctx.net?.leave();
    ctx.net = null;
    ctx.modal = null;
    this.scene.stop('UI');
    this.scene.start('Menu');
  }

  // ---------- loop ----------
  update(time: number, delta: number): void {
    this.bubbles.update();
    const s = ctx.state;
    this.player.speedMul = speedMul(s) * (hasBuff(s, 'cepat') ? 1.15 : 1);
    const inp = ctx.input;
    const frozen = !!ctx.modal || ctx.busy || !!ctx.net?.down;
    this.npc.tick(time, this.player.feet, frozen);
    if (!ctx.busy) for (const a of this.animals) a.tick(time, delta);

    if (frozen) {
      this.player.move({ x: 0, y: 0 }, time);
      this.cursor.setVisible(false);
      if (ctx.net && !ctx.busy) {
        ctx.time.update(s, delta); // jam dunia tetap jalan walau jendela terbuka
        this.sendMove(delta);
      }
      return;
    }

    // sedang memancing: pemain diam, aksi dipakai untuk menarik kail
    if (this.fishing.active) {
      const mv = inp.move();
      const moved = Math.hypot(mv.x, mv.y) > 0.5;
      this.player.move({ x: 0, y: 0 }, time);
      this.cursor.setVisible(false);
      inp.consume('menu');
      this.fishing.update(delta, inp.consume('action'), moved);
      const lateF = ctx.time.update(s, delta);
      if (ctx.net) this.sendMove(delta);
      else if (lateF) {
        this.fishing.cancel();
        this.sleep(true);
      }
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
    if (inp.consume('map')) bus.emit(EV.OPEN_MAP);
    if (inp.consume('menu')) bus.emit(EV.OPEN_PAUSE);

    // gerak
    if (inp.consume('ride')) this.toggleRide();
    const moving = this.player.move(this.boatClamp(inp.move()), time);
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

    // waktu (online: server yang memutuskan pingsan / ganti hari)
    const late = ctx.time.update(s, delta);
    if (ctx.net) this.sendMove(delta);
    else if (late) this.sleep(true);
  }
}
