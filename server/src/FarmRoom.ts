// Room Colyseus: satu dunia ladang bersama. Server authoritative: client hanya mengirim aksi.
import { Room, ServerError, type Client } from 'colyseus';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { BALANCE, MAP, NPC, ITEMS, FEED, ONLINE, FISH_BY_ID, VEHICLE_BY_ID, EVENTS, PROGRESS } from '../../src/data';
import { TILE } from '../../src/config';
import { resolveAction, isBlocked, type Outcome } from '../../src/systems/ActionSystem';
import { buy, sellAt } from '../../src/systems/EconomySystem';
import { buyAnimal, upgradePen } from '../../src/systems/AnimalSystem';
import { addItem, canFit, swap } from '../../src/systems/InventorySystem';
import { nearHouse, regionAtField } from '../../src/systems/RegionSystem';
import { isRipe } from '../../src/systems/FarmSystem';
import { applySteal, canSteal, freshLog, rollSteal } from '../../src/systems/StealSystem';
import { upgradePickaxe } from '../../src/systems/MiningSystem';
import { aquaPut, aquaTake, chestPut, chestTake, has, house, pickFurniture, placeFurniture, tierOf, upgradeChest, upgradeHouse } from '../../src/systems/HouseSystem';
import { cook } from '../../src/systems/CookingSystem';
import { castLine, equipTackle, hookFish, reelFish, upgradeRod, type FishSession } from '../../src/systems/FishingSystem';
import { DialogRunner } from '../../src/systems/DialogSystem';
import { CHAT, EMOTE_IDS, RepeatGuard } from '../../src/systems/ChatFilter';
import { checkOffer, cleanOffer, emptyOffer, executeTrade, offerText, TRADE, type Offer } from '../../src/systems/TradeSystem';
import { buyPet, colorPet, petCode, petPet, renamePet } from '../../src/systems/PetSystem';
import { claimQuest, deliver, nearBoard, levelOf } from '../../src/systems/ProgressSystem';
import { absMinute, buildMachine, collectMachine, craft, startMachine, upgradeTool } from '../../src/systems/CraftSystem';
import { boatable, buyPost, buyVehicle, cartPut, cartTake, dismount, mount, paint, travel } from '../../src/systems/VehicleSystem';
import { sanitizeChat, sanitizeCode, sanitizeName, sanitizePlayerId, sanitizeRoomName } from './sanitize';
import { RateLimiter } from './rateLimit';
import { loadWorld, saveWorld } from './storage';
import {
  addLog,
  catchUp,
  dayKey,
  defenses,
  houses,
  ensureDaily,
  clearRegionPlots,
  endWorldDay,
  freeRegion,
  herds,
  migrateWorld,
  newPlayer,
  newWorld,
  privateData,
  pubId,
  publicWorld,
  view,
  writeBack,
  type PlayerData,
  type WorldData,
} from './world';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeCode(n = 6): string {
  const b = randomBytes(n);
  return Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
}

function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
}
function checkPassword(pw: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  const a = Buffer.from(hash, 'hex');
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface Trade {
  a: string;
  b: string;
  offer: Record<string, Offer>;
  ready: Record<string, boolean>;
  confirm: Record<string, boolean>;
}

interface Live {
  client: Client;
  p: PlayerData;
  lastMoveAt: number;
  asleep: boolean;
  away: boolean;
  dialog: DialogRunner | null;
  /** Waktu terakhir pemain melihat notifikasi (awal sesi = lastSeen tersimpan). */
  seenAt: number;
  /** Sesi memancing yang sedang berjalan (ikan & waktu gigit rahasia server). */
  fish?: FishSession;
  /** Id publik (hash token) dan penjaga spam chat. */
  pid: string;
  repeat: RepeatGuard;
  /** Jumlah pencapaian saat terakhir dikirim (untuk pengumuman). */
  achN?: number;
}

const PLAYER_SPEED = BALANCE.playerSpeed;
/** Kendaraan yang terlihat pemain lain: 'id:warna' atau ''. */
const vehCode = (p: PlayerData) => {
  const r = p.vehicles?.riding;
  return r ? `${r}:${p.vehicles!.owned[r]?.color ?? 0}` : '';
};
/** Room privat: semua harus tidur. Room publik: cukup separuh pemain yang ada (dibulatkan ke atas). */
export const sleepersNeeded = (present: number, isPrivate: boolean) => (isPrivate ? present : Math.max(1, Math.ceil(present / 2)));
const SNAP_MS = 80; // ~12 kali per detik

export class FarmRoom extends Room {
  world!: WorldData;
  private live = new Map<string, Live>(); // sessionId -> live
  private limiter = new RateLimiter({
    default: { perSec: 10, burst: 20 },
    move: { perSec: 30, burst: 40 },
    act: { perSec: 8, burst: 10 },
    shop: { perSec: 8, burst: 12 },
    chat: { perSec: 0.5, burst: 4 },
    dialog: { perSec: 4, burst: 8 },
    mod: { perSec: 1, burst: 5 },
    steal: { perSec: 0.5, burst: 1 },
    mine: { perSec: 6, burst: 6 },
    fish: { perSec: 4, burst: 6 },
    house: { perSec: 6, burst: 10 },
    emote: { perSec: 1, burst: 4 },
    veh: { perSec: 3, burst: 6 },
    quest: { perSec: 2, burst: 4 },
    trade: { perSec: 3, burst: 6 },
    pet: { perSec: 2, burst: 4 },
  });
  /** Pemain yang dikeluarkan pemilik: id -> boleh masuk lagi setelah waktu ini. */
  private kicked = new Map<string, number>();
  private timeAcc = 0;
  private snapAcc = 0;
  private lastTimeBroadcast = 0;
  private dirty = false;
  private saveTimer?: ReturnType<typeof setInterval>;
  private ending = false;
  private shuttingDown = false;

  async onCreate(options: Record<string, unknown>) {
    const resumeCode = sanitizeCode(options.code);
    if (options.resume && resumeCode) {
      const saved = await loadWorld(resumeCode);
      if (!saved) throw new ServerError(404, 'Room dengan kode itu tidak ditemukan.');
      this.world = migrateWorld(saved as unknown as Record<string, unknown>);
      // waktu berjalan saat room kosong (maks. beberapa hari, kerusakan dibatasi)
      const days = catchUp(this.world);
      if (days > 0) this.dirty = true;
    } else {
      const isPrivate = !!options.isPrivate;
      const pw = typeof options.password === 'string' && options.password.length > 0 ? options.password.slice(0, 64) : null;
      const max = Math.max(2, Math.min(8, Number(options.maxPlayers) || 4));
      this.world = newWorld(makeCode(), sanitizeRoomName(options.roomName), isPrivate, max, pw ? hashPassword(pw) : null);
      this.applySettings(options);
    }
    ensureDaily(this.world);
    this.roomId = this.world.code;
    this.maxClients = this.world.maxClients;
    if (this.world.isPrivate) await this.setPrivate(true);
    await this.updateMeta();

    this.setSimulationInterval((dt) => this.tick(dt), 50);
    this.saveTimer = setInterval(() => this.persist(), 60_000);

    this.onMessage('hello', (c) => this.sendWelcome(c));
    this.onMessage('move', (c, m) => this.onMove(c, m));
    this.onMessage('act', (c, m) => this.onAct(c, m));
    this.onMessage('shop', (c, m) => this.onShop(c, m));
    this.onMessage('inv', (c, m) => this.onInv(c, m));
    this.onMessage('talk', (c) => this.onTalk(c));
    this.onMessage('choose', (c, m) => this.onChoose(c, m));
    this.onMessage('sleep', (c, m) => this.onSleep(c, m));
    this.onMessage('chat', (c, m) => this.onChat(c, m));
    this.onMessage('emote', (c, m) => this.onEmote(c, m));
    this.onMessage('veh', (c, m) => this.onVehicle(c, m));
    this.onMessage('quest', (c, m) => this.onQuest(c, m));
    this.onMessage('lb', (c, m) => this.onLeaderboard(c, m));
    this.onMessage('trade', (c, m) => this.onTrade(c, m));
    this.onMessage('pet', (c, m) => this.onPet(c, m));
    this.onMessage('block', (c, m) => this.onBlock(c, m));
    this.onMessage('mod', (c, m) => this.onMod(c, m));
    this.onMessage('log', (c, m) => this.onLog(c, m));
    this.onMessage('fish', (c, m) => this.onFish(c, m));
    this.onMessage('house', (c, m) => this.onHouse(c, m));
    this.onMessage('*', () => {}); // abaikan pesan tak dikenal
  }

  onAuth(_client: Client, options: Record<string, unknown>) {
    const id = sanitizePlayerId(options.playerId);
    if (!id) throw new ServerError(400, 'Identitas pemain tidak valid.');
    // sesi lama yang sedang putus (mis. halaman di-reload) boleh digantikan; yang masih aktif tidak
    for (const l of this.live.values()) if (l.p.id === id && !l.away) throw new ServerError(409, 'Kamu sudah terhubung di tab lain.');
    if (this.world.passwordHash) {
      const pw = typeof options.password === 'string' ? options.password : '';
      if (!checkPassword(pw, this.world.passwordHash)) throw new ServerError(403, 'Password salah.');
    }
    const kickedUntil = this.kicked.get(id) ?? 0;
    if (kickedUntil > Date.now()) throw new ServerError(403, 'Kamu dikeluarkan dari room ini oleh pemiliknya.');
    if (!this.world.players[id] && !freeRegion(this.world, !this.world.ownerId)) throw new ServerError(403, 'Semua kavling di room ini sudah ada pemiliknya.');
    return { id, name: sanitizeName(options.name) };
  }

  onJoin(client: Client, _options: unknown, auth: { id: string; name: string }) {
    const a = (client as unknown as { auth?: { id: string; name: string } }).auth ?? auth;
    // buang sesi lama pemain yang sama (sedang menunggu reconnect) supaya tidak muncul dobel
    for (const [sid, l] of this.live) {
      if (l.p.id !== a.id) continue;
      this.live.delete(sid);
      this.broadcast('pleave', { sid });
    }
    let p = this.world.players[a.id];
    if (!p) {
      const region = freeRegion(this.world, !this.world.ownerId);
      if (!region) {
        client.leave(4003);
        return;
      }
      p = newPlayer(a.id, a.name, Object.keys(this.world.players).length % 4, region);
      this.world.players[a.id] = p;
      ensureDaily(this.world);
      this.broadcast('owners', { owners: publicWorld(this.world).owners, herds: herds(this.world) }, { except: client });
    }
    if (!this.world.ownerId) this.world.ownerId = a.id;
    p.name = a.name;
    const seenAt = p.lastSeen;
    p.lastSeen = Date.now();
    this.live.set(client.sessionId, { client, p, lastMoveAt: Date.now(), asleep: false, away: false, dialog: null, seenAt, pid: pubId(p.id), repeat: new RepeatGuard() });
    // 'welcome' dikirim saat client mengirim 'hello' (setelah handler pesannya siap)
    this.broadcast('pjoin', { sid: client.sessionId, pid: pubId(p.id), name: p.name, skin: p.skin, x: p.x, y: p.y, f: p.facing, v: vehCode(p) }, { except: client });
    this.sys(`${p.name} bergabung.`);
    this.updateMeta();
    this.dirty = true;
  }

  private sendWelcome(client: Client) {
    const l = this.live.get(client.sessionId);
    if (!l || !this.limiter.allow(client.sessionId, 'dialog')) return;
    const p = l.p;
    client.send('welcome', {
      you: client.sessionId,
      code: this.world.code,
      roomName: this.world.name,
      isPrivate: this.world.isPrivate,
      maxClients: this.world.maxClients,
      skin: p.skin,
      isOwner: this.world.ownerId === p.id,
      world: publicWorld(this.world),
      me: privateData(p),
      pos: { x: p.x, y: p.y, f: p.facing },
      players: [...this.live.entries()]
        .filter(([sid]) => sid !== client.sessionId)
        .map(([sid, o]) => ({ sid, pid: o.pid, name: o.p.name, skin: o.p.skin, x: o.p.x, y: o.p.y, f: o.p.facing, v: vehCode(o.p) })),
      // kejadian yang melibatkan pemain ini selama dia offline
      notices: this.world.log.filter((e) => e.at > l.seenAt && e.ids.includes(p.id)).map((e) => e.text),
    });
    l.seenAt = Date.now();
  }

  /** Server dimatikan (SIGTERM saat redeploy): simpan dulu, lalu putuskan semua pemain. */
  async onBeforeShutdown() {
    this.shuttingDown = true;
    await this.persist(true);
    this.disconnect();
  }

  onDrop(client: Client) {
    const l = this.live.get(client.sessionId);
    if (l) l.away = true;
    this.endTrade(client.sessionId, 'Koneksi pemain lain terputus. Tukar barang dibatalkan.');
    if (this.shuttingDown) return;
    // beri waktu 30 detik untuk menyambung ulang (sinyal HP putus, pindah jaringan, dsb.)
    this.allowReconnection(client, 30);
  }

  onReconnect(client: Client) {
    const l = this.live.get(client.sessionId);
    if (!l) return;
    l.away = false;
    l.client = client;
    l.lastMoveAt = Date.now();
    // client akan mengirim 'hello' lagi dan menerima keadaan terbaru lewat 'welcome'
  }

  onLeave(client: Client) {
    this.endTrade(client.sessionId, 'Pemain lain keluar. Tukar barang dibatalkan.');
    this.invites.delete(client.sessionId);
    const l = this.live.get(client.sessionId);
    this.live.delete(client.sessionId);
    this.limiter.forget(client.sessionId);
    if (l) {
      l.p.lastSeen = Date.now();
      this.broadcast('pleave', { sid: client.sessionId });
      this.sys(`${l.p.name} keluar.`);
    }
    this.updateMeta();
    this.dirty = true;
    this.checkAllAsleep();
  }

  async onDispose() {
    if (this.saveTimer) clearInterval(this.saveTimer);
    await this.persist(true);
  }

  // ---------- util ----------
  private async updateMeta() {
    await this.setMetadata({ name: this.world.name, hasPassword: !!this.world.passwordHash, players: this.live.size });
  }

  private async persist(force = false) {
    if (!this.dirty && !force) return;
    this.dirty = false;
    this.world.savedAt = Date.now();
    for (const l of this.live.values()) if (!l.away) l.p.lastSeen = this.world.savedAt;
    try {
      await saveWorld(this.world);
    } catch (e) {
      console.error('Gagal menyimpan dunia', this.world.code, e);
    }
  }

  private herdOf(p: PlayerData) {
    return { region: p.region, animals: p.animals, pen: p.pen };
  }

  /** Pengaturan room dari form buat room / menu pemilik. Nilai di luar batas dipotong. */
  private applySettings(o: Record<string, unknown>) {
    const st = this.world.settings;
    if (typeof o.allowSteal === 'boolean') st.allowSteal = o.allowSteal;
    const ex = Number(o.exclusiveMin);
    if (o.exclusiveMin !== undefined && Number.isFinite(ex)) st.exclusiveMin = Math.max(0, Math.min(60, Math.round(ex)));
    // room publik: papan peringkat selalu aktif
    if (typeof o.leaderboard === 'boolean') st.leaderboard = this.world.isPrivate ? o.leaderboard : true;
  }

  /** Pemberitahuan non-chat (pengumuman room, tangkapan langka, dll): masuk log notifikasi, bukan chat. */
  private sys(text: string) {
    this.broadcast('note', { text, at: Date.now() });
  }

  /** Kirim ke semua pemain kecuali yang memblokir pengirim. */
  private deliver(type: string, msg: unknown, fromPid: string) {
    for (const o of this.live.values()) {
      if (o.away || o.p.blocked?.includes(fromPid)) continue;
      o.client.send(type, msg);
    }
  }

  private ok(client: Client, type: string): Live | null {
    const l = this.live.get(client.sessionId);
    if (!l || l.away) return null;
    if (!this.limiter.allow(client.sessionId, type)) return null;
    if (this.ending) return null;
    return l;
  }

  private sendMe(l: Live) {
    // pencapaian baru diumumkan ke room (log notifikasi, bukan chat)
    const n = l.p.ach?.done.length ?? 0;
    if (l.achN !== undefined && n > l.achN) {
      for (const id of l.p.ach!.done.slice(l.achN)) {
        const a = EVENTS.achievements.find((x) => x.id === id);
        if (a) this.sys(`${l.p.name} mendapat pencapaian "${a.name}"!`);
      }
    }
    l.achN = n;
    l.client.send('me', privateData(l.p));
  }

  /** Papan peringkat room: hanya nama & angka publik (tanpa token). */
  private onLeaderboard(c: Client, m: { rid?: number }) {
    const reply = (err: string | null, extra: Record<string, unknown> = {}) => c.send('res', { rid: m?.rid, err, ...extra });
    const l = this.ok(c, 'mod');
    if (!l) return reply('Terlalu cepat.');
    if (!this.world.settings.leaderboard) return reply('Papan peringkat dimatikan di room ini.');
    const online = new Set([...this.live.values()].filter((x) => !x.away).map((x) => x.p.id));
    const rows = Object.values(this.world.players).map((p) => {
      return {
        pid: pubId(p.id),
        name: p.name,
        online: online.has(p.id),
        earned: p.stats.earned,
        skill: PROGRESS.skills.reduce((n, k) => n + levelOf(p.xp?.[k.id] ?? 0), 0),
        ach: p.ach?.done.length ?? 0,
        fish: Object.values(p.fishing?.book ?? {}).reduce((n, e) => n + e.n, 0),
      };
    });
    reply(null, { rows, me: l.pid });
  }

  private feetTile(p: PlayerData) {
    return { x: Math.floor(p.x / TILE), y: Math.floor((p.y - 3) / TILE) };
  }

  private near(p: PlayerData, tx: number, ty: number, maxTiles: number): boolean {
    const f = this.feetTile(p);
    return Math.abs(f.x - tx) <= maxTiles && Math.abs(f.y - ty) <= maxTiles;
  }

  // ---------- loop ----------
  private tick(dt: number) {
    if (this.live.size === 0 || this.ending) return;
    this.timeAcc += dt;
    while (this.timeAcc >= BALANCE.realMsPerGameMinute) {
      this.timeAcc -= BALANCE.realMsPerGameMinute;
      this.world.minute += 1;
    }
    const now = Date.now();
    if (now - this.lastTimeBroadcast > 5000) {
      this.lastTimeBroadcast = now;
      this.broadcast('time', { minute: this.world.minute, day: this.world.day, season: this.world.season, year: this.world.year });
    }
    if (this.world.minute >= BALANCE.dayEndMinute) this.endDay();

    this.snapAcc += dt;
    if (this.snapAcc >= SNAP_MS) {
      this.snapAcc = 0;
      const list = [...this.live.entries()].map(([sid, l]) => [sid, Math.round(l.p.x * 10) / 10, Math.round(l.p.y * 10) / 10, l.p.facing, l.asleep ? 1 : 0, vehCode(l.p), petCode(l.p)]);
      this.broadcast('snap', { t: now, p: list });
    }
  }

  private endDay(byVote = false) {
    if (this.ending) return;
    this.ending = true;
    const fainted = new Set<string>();
    // hari berganti karena cukup banyak yang tidur (room publik): yang masih bangun tidak dihitung pingsan
    if (!byVote) for (const l of this.live.values()) if (!l.asleep) fainted.add(l.p.id);
    const r = endWorldDay(this.world, fainted);
    for (const l of this.live.values()) {
      l.asleep = false;
      l.client.send('newday', {
        world: publicWorld(this.world),
        me: privateData(l.p),
        pos: { x: l.p.x, y: l.p.y, f: l.p.facing },
        sum: {
          title: r.title,
          earned: r.earned[l.p.id] ?? 0,
          fainted: fainted.has(l.p.id),
          seasonChanged: r.seasonChanged,
          produced: r.produced[l.p.id] ?? 0,
          hungry: r.hungry[l.p.id] ?? 0,
          petGift: r.petGift[l.p.id] ?? null,
          grown: r.grown,
        },
      });
    }
    this.timeAcc = 0;
    this.dirty = true;
    this.persist(true);
    // beri jeda transisi layar di client sebelum menerima aksi lagi
    this.clock.setTimeout(() => (this.ending = false), 1500);
  }

  private checkAllAsleep() {
    const present = [...this.live.values()].filter((l) => !l.away);
    const asleep = present.filter((l) => l.asleep).length;
    const need = sleepersNeeded(present.length, this.world.isPrivate);
    this.broadcast('sleepers', { asleep, total: present.length, need });
    if (present.length > 0 && asleep >= need) this.endDay(asleep < present.length);
  }

  // ---------- pesan ----------
  private onMove(c: Client, m: { x?: number; y?: number; f?: string }) {
    const l = this.ok(c, 'move');
    if (!l || l.asleep) return;
    const x = Number(m?.x);
    const y = Number(m?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const now = Date.now();
    const dt = Math.min(1000, now - l.lastMoveAt);
    const veh = l.p.vehicles?.riding ? VEHICLE_BY_ID[l.p.vehicles.riding] : undefined;
    const buffMul = (l.p.buffs?.cepat ?? 0) > absMinute(this.world) ? 1.15 : 1;
    const maxDist = (PLAYER_SPEED * (veh?.speed ?? 1) * buffMul * dt) / 1000 * 1.6 + 8;
    const dist = Math.hypot(x - l.p.x, y - l.p.y);
    const tx = Math.floor(x / TILE);
    const ty = Math.floor((y - 3) / TILE);
    const inside = x >= 0 && y >= 0 && x <= MAP.width * TILE && y <= MAP.height * TILE;
    // perahu hanya di air, selain itu hanya di darat
    const blocked = veh?.water ? !boatable(tx, ty) : isBlocked(tx, ty);
    if (!inside || dist > maxDist || blocked) {
      // tolak: kembalikan pemain ke posisi terakhir yang sah
      c.send('correct', { x: l.p.x, y: l.p.y });
      return;
    }
    l.p.x = x;
    l.p.y = y;
    if (m.f === 'up' || m.f === 'down' || m.f === 'left' || m.f === 'right') l.p.facing = m.f;
    l.lastMoveAt = now;
  }

  private onAct(c: Client, m: { tx?: number; ty?: number; uid?: string; sel?: number; rid?: number }) {
    const l = this.ok(c, 'act');
    if (!l || l.asleep) return;
    const tx = Math.floor(Number(m?.tx));
    const ty = Math.floor(Number(m?.ty));
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
    if (!this.near(l.p, tx, ty, 2)) {
      c.send('outcome', { rid: m.rid, tx, ty, o: { t: 'fail', msg: 'Terlalu jauh.' } as Outcome, area: this.area(tx, ty) });
      return;
    }
    if (l.p.vehicles?.riding) {
      c.send('outcome', { rid: m.rid, tx, ty, o: { t: 'fail', msg: 'Turun dulu dari kendaraan.' } as Outcome, area: this.area(tx, ty) });
      return;
    }
    const sel = Number(m?.sel);
    if (Number.isInteger(sel) && sel >= 0 && sel < BALANCE.hotbarSize) l.p.selected = sel;
    if ((l.p.inventory[l.p.selected]?.id === 'pickaxe' || l.p.inventory[l.p.selected]?.id === 'axe') && !this.limiter.allow(c.sessionId, 'mine'))
      return c.send('outcome', { rid: m.rid, tx, ty, o: { t: 'fail', msg: 'Pelan-pelan...' }, area: this.area(tx, ty) });
    const reg = regionAtField(tx, ty);
    if (reg && reg.id !== l.p.region && isRipe(view(this.world, l.p), tx, ty)) return this.onSteal(l, tx, ty, m.rid);
    const v = view(this.world, l.p);
    const uid = typeof m.uid === 'string' ? m.uid.slice(0, 40) : null;
    const before = this.snapshotArea(tx, ty);
    const o = resolveAction(v, tx, ty, { serverSide: true, animalUid: uid, playerTile: this.feetTile(l.p) });
    writeBack(v, this.world, l.p);
    this.sendMe(l);
    // 'area' = keadaan petak 3x3 versi server, supaya prediksi client bisa dikoreksi
    const fix: Record<string, unknown> = { rid: m.rid, tx, ty, o, area: this.area(tx, ty) };
    if (o.t === 'fail' || o.t === 'toast' || o.t === 'none') fix.herd = this.herdOf(l.p);
    c.send('outcome', fix);
    // kabari pemain lain: efek visual + perubahan dunia
    if (o.t === 'forage') this.broadcast('wild', { forage: this.world.forage }, { except: c });
    if (o.t !== 'fail' && o.t !== 'none' && o.t !== 'toast') {
      // batu urat milik masing-masing pemain: efek tambang tidak dikirim ke pemain lain
      if (o.t !== 'mine' && o.t !== 'eat' && o.t !== 'chop') this.broadcast('fx', { sid: c.sessionId, tx, ty, o }, { except: c });
      const plots = this.diffArea(tx, ty, before);
      if (Object.keys(plots).length) this.broadcast('plots', plots, { except: c });
      if (o.t === 'animal' || o.t === 'trough') this.broadcast('herd', this.herdOf(l.p));
      this.dirty = true;
    }
  }

  private area(tx: number, ty: number): Record<string, unknown> {
    const r: Record<string, unknown> = {};
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${tx + dx},${ty + dy}`;
        r[k] = this.world.plots[k] ?? null;
      }
    return r;
  }

  private snapshotArea(tx: number, ty: number): Record<string, string> {
    const r: Record<string, string> = {};
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${tx + dx},${ty + dy}`;
        r[k] = JSON.stringify(this.world.plots[k] ?? null);
      }
    return r;
  }

  private diffArea(tx: number, ty: number, before: Record<string, string>) {
    const out: Record<string, unknown> = {};
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${tx + dx},${ty + dy}`;
        const now = JSON.stringify(this.world.plots[k] ?? null);
        if (now !== before[k]) out[k] = this.world.plots[k] ?? null;
      }
    return out;
  }

  private onShop(c: Client, m: { op?: string; id?: string; qty?: number; index?: number; rid?: number }) {
    const l = this.ok(c, 'shop');
    if (!l) return;
    const counter = MAP.objects.shop.counter;
    const reply = (err: string | null, extra: Record<string, unknown> = {}) => c.send('res', { rid: m?.rid, err, ...extra });
    if (!this.near(l.p, counter.x, counter.y, 3)) return reply('Kamu harus berada di dekat kios.');
    const v = view(this.world, l.p);
    let err: string | null = null;
    let earned = 0;
    const id = typeof m.id === 'string' ? m.id : '';
    const qty = Math.max(1, Math.min(99, Math.floor(Number(m.qty) || 1)));
    switch (m.op) {
      case 'buyVehicle':
        err = buyVehicle(v, id);
        break;
      case 'upgradeTool':
        err = ['hoe', 'can', 'axe'].includes(id) ? upgradeTool(v, id) : 'Alat tidak dikenal.';
        break;
      case 'buy': {
        const def = ITEMS[id];
        const allowed = def && (def.kind === 'seed' || def.kind === 'bait' || def.kind === 'bobber' || def.kind === 'furniture' || id === FEED.id) && def.buyPrice > 0;
        err = allowed ? buy(v, id, qty) : 'Barang tidak dijual.';
        break;
      }
      case 'sell': {
        const index = Math.floor(Number(m.index));
        earned = Number.isInteger(index) ? sellAt(v, index, 1) : 0;
        if (earned <= 0) err = 'Tidak bisa dijual.';
        break;
      }
      case 'buyAnimal':
        err = buyAnimal(v, id);
        break;
      case 'upgrade':
        err = upgradePen(v);
        break;
      case 'upgradePick':
        err = upgradePickaxe(v);
        break;
      case 'upgradeRod':
        err = upgradeRod(v);
        break;
      case 'buyDefense': {
        const d = ONLINE.defense.find((x) => x.id === id);
        if (!d) err = 'Barang tidak dijual.';
        else if (l.p.defense[d.id]) err = 'Kamu sudah punya ini.';
        else if (v.gold < d.price) err = 'Uang tidak cukup.';
        else {
          v.gold -= d.price;
          l.p.defense[d.id] = true;
        }
        break;
      }
      default:
        err = 'Perintah tidak dikenal.';
    }
    writeBack(v, this.world, l.p);
    this.sendMe(l); // 'me' dulu, supaya client sudah punya uang/tas terbaru saat menerima 'res'
    reply(err, { earned });
    if (!err && (m.op === 'buyAnimal' || m.op === 'upgrade')) {
      this.broadcast('herd', this.herdOf(l.p));
      if (m.op === 'buyAnimal') this.sys(`${l.p.name} membeli ${l.p.animals[l.p.animals.length - 1]?.name ?? 'hewan'}.`);
    }
    if (!err && m.op === 'buyDefense') {
      this.broadcast('defenses', defenses(this.world));
      this.sys(`${l.p.name} memasang ${ONLINE.defense.find((x) => x.id === id)?.name.toLowerCase()} di kebunnya.`);
    }
    if (!err) this.dirty = true;
  }

  /** Percobaan mengambil hasil kebun orang lain. Semua aturan dicek di sini (server). */
  private onSteal(l: Live, tx: number, ty: number, rid: unknown) {
    const c = l.client;
    const fail = (msg: string) => c.send('outcome', { rid, tx, ty, o: { t: 'fail', msg }, area: this.area(tx, ty) });
    if (!this.limiter.allow(c.sessionId, 'steal')) return fail('Pelan-pelan...');
    const reg = regionAtField(tx, ty)!;
    const owner = Object.values(this.world.players).find((p) => p.region === reg.id) ?? null;
    const now = Date.now();
    const day = dayKey(this.world);
    const thief = l.p;
    thief.theft = freshLog(day, thief.theft);
    if (owner) owner.theft = freshLog(day, owner.theft);
    const crop = this.world.plots[`${tx},${ty}`]?.crop;
    const err = canSteal({
      now,
      rules: this.world.settings,
      crop,
      thiefId: thief.id,
      ownerId: owner?.id ?? null,
      ownerJoinedAt: owner?.joinedAt ?? 0,
      ownerDefense: owner?.defense ?? {},
      thiefLog: thief.theft,
      ownerLog: owner?.theft ?? freshLog(day),
    });
    if (err || !owner || !crop) return fail(err ?? 'Tidak bisa.');
    const item = `crop_${crop.id}`;
    const v = view(this.world, thief);
    if (!canFit(v, item, 1)) return fail('Tas penuh!');
    const ownerLive = [...this.live.values()].find((x) => x.p.id === owner.id && !x.away);
    const near = !!ownerLive && this.near(owner, tx, ty, ONLINE.steal.catchRadiusTiles);
    const roll = rollSteal(owner.defense, near, Math.random());
    thief.theft.lastStealAt = now;
    const itemName = ITEMS[item].name;
    const notify = (text: string, to: PlayerData) => {
      for (const x of this.live.values()) if (x.p.id === to.id && !x.away) x.client.send('notice', { text });
    };
    this.dirty = true;
    if (roll === 'caught') {
      const fine = Math.min(thief.gold, ONLINE.steal.fine);
      thief.gold -= fine;
      owner.gold += fine;
      addLog(this.world, `${thief.name} tertangkap basah di kebun ${owner.name} dan membayar denda ${fine}G.`, [thief.id, owner.id], ONLINE.logSize);
      this.sendMe(l);
      if (ownerLive) this.sendMe(ownerLive);
      notify(`Kamu memergoki ${thief.name} di kebunmu! Dia membayar denda ${fine}G.`, owner);
      return fail(`Ketahuan ${owner.name}! Kamu membayar denda ${fine}G.`);
    }
    if (roll === 'blocked') {
      const by = owner.defense.dog ? 'Anjing penjaga menggonggong' : 'Orang-orangan sawah membuatmu ragu';
      addLog(this.world, `Pertahanan kebun ${owner.name} menggagalkan ${thief.name}.`, [thief.id, owner.id], ONLINE.logSize);
      notify(`Pertahanan kebunmu menggagalkan ${thief.name}.`, owner);
      return fail(`${by}. Gagal mengambil.`);
    }
    const before = this.snapshotArea(tx, ty);
    applySteal(crop, thief.theft, owner.theft, owner.id, now);
    addItem(v, item, 1);
    writeBack(v, this.world, thief);
    this.sendMe(l);
    addLog(this.world, `${thief.name} mengambil 1 ${itemName} dari kebun ${owner.name}.`, [thief.id, owner.id], ONLINE.logSize);
    notify(`${thief.name} mengambil 1 ${itemName} dari kebunmu!`, owner);
    const o = { t: 'steal', x: tx, y: ty, item, msg: `+1 ${itemName}` };
    c.send('outcome', { rid, tx, ty, o, area: this.area(tx, ty) });
    this.broadcast('fx', { sid: c.sessionId, tx, ty, o }, { except: c });
    const plots = this.diffArea(tx, ty, before);
    if (Object.keys(plots).length) this.broadcast('plots', plots, { except: c });
  }

  /** Catatan kejadian room (terbaru dulu). */
  /** Memancing: server memilih ikan & waktu gigit, lalu memeriksa waktu reaksi dan durasi minigame. */
  private onFish(c: Client, m: { op?: string; tx?: number; ty?: number; sel?: number; won?: boolean; rid?: number }) {
    const l = this.ok(c, 'fish');
    if (!l) return;
    const reply = (err: string | null, extra: Record<string, unknown> = {}) => c.send('res', { rid: m?.rid, err, ...extra });
    if (l.asleep) return reply('Kamu sedang tidur.');
    const sel = Number(m?.sel);
    if (Number.isInteger(sel) && sel >= 0 && sel < BALANCE.hotbarSize) l.p.selected = sel;
    const now = Date.now();
    const v = view(this.world, l.p);
    const fx = (ev: 'cast' | 'catch' | 'lost', tx: number, ty: number, item?: string) =>
      this.broadcast('fx', { sid: c.sessionId, tx, ty, o: { t: 'fish', ev, item } as Outcome }, { except: c });
    switch (m?.op) {
      case 'cast': {
        const tx = Math.floor(Number(m.tx));
        const ty = Math.floor(Number(m.ty));
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return reply('Posisi tidak valid.');
        const r = castLine(v, tx, ty, this.feetTile(l.p), now, Math.random, l.p.vehicles?.riding === 'perahu');
        if (!r.ok) return reply(r.msg);
        l.fish = r.session;
        writeBack(v, this.world, l.p);
        this.sendMe(l);
        reply(null, { wait: r.wait, zone: r.zone });
        fx('cast', tx, ty);
        this.dirty = true;
        return;
      }
      case 'hook': {
        const sess = l.fish;
        if (!sess) return reply('Kail belum dilempar.');
        const r = hookFish(v, sess, now);
        if (!r.ok) {
          l.fish = undefined;
          fx('lost', sess.tx, sess.ty);
          return reply(r.msg);
        }
        return reply(null, { info: r.info });
      }
      case 'reel': {
        const sess = l.fish;
        l.fish = undefined;
        if (!sess) return reply('Kail belum dilempar.');
        if (!this.near(l.p, sess.tx, sess.ty, 2)) {
          fx('lost', sess.tx, sess.ty);
          return reply('Kamu terlalu jauh dari kail.');
        }
        const r = reelFish(v, sess, !!m.won, now, Math.random);
        writeBack(v, this.world, l.p);
        this.sendMe(l);
        reply(null, { res: r });
        fx(r.ok ? 'catch' : 'lost', sess.tx, sess.ty, r.item);
        if (r.ok) {
          this.dirty = true;
          const f = FISH_BY_ID[sess.catch];
          if (f && (f.rarity === 'langka' || f.rarity === 'legenda')) this.sys(`${l.p.name} menangkap ${f.name} ${r.size} cm!`);
        }
        return;
      }
      case 'cancel':
        if (l.fish) fx('lost', l.fish.tx, l.fish.ty);
        l.fish = undefined;
        return reply(null);
      case 'equip': {
        const r = equipTackle(v);
        writeBack(v, this.world, l.p);
        this.sendMe(l);
        if (r.ok) this.dirty = true;
        return reply(r.ok ? null : r.msg || 'Tidak bisa dipasang.', { msg: r.msg });
      }
      default:
        return reply('Perintah tidak dikenal.');
    }
  }

  /** Rumah: upgrade, peti, akuarium, dekorasi, dapur, izin & kunjungan. Semua dicek di server. */
  private onHouse(c: Client, m: Record<string, unknown>) {
    const l = this.ok(c, 'house');
    if (!l) return;
    const reply = (err: string | null, extra: Record<string, unknown> = {}) => c.send('res', { rid: m?.rid, err, ...extra });
    const int = (k: string) => Math.floor(Number(m[k]));
    const f = this.feetTile(l.p);
    const op = String(m.op ?? '');
    if (op === 'view') {
      const region = String(m.region ?? '');
      const owner = Object.values(this.world.players).find((p) => p.region === region);
      if (!owner) return reply('Rumah ini belum ada pemiliknya.');
      if (!nearHouse(region, f.x, f.y)) return reply('Terlalu jauh dari rumah itu.');
      if (owner.id !== l.p.id && !owner.house?.visit) return reply(`${owner.name} belum mengizinkan kunjungan.`);
      const h = owner.house;
      return reply(null, { house: { name: owner.name, tier: h?.tier ?? 0, room: h?.room ?? [], aquarium: h?.aquarium ?? [] } });
    }
    const yard = op === 'place' || op === 'pick' ? m.where === 'yard' : false;
    if (yard) {
      if (op === 'place' && !this.near(l.p, int('x'), int('y'), 2)) return reply('Terlalu jauh.');
    } else if (!nearHouse(l.p.region, f.x, f.y)) return reply('Kamu harus berada di rumahmu.');
    const v = view(this.world, l.p);
    let err: string | null = null;
    let pub = false;
    switch (op) {
      case 'upgrade':
        err = upgradeHouse(v);
        pub = !err;
        break;
      case 'chestUp':
        err = upgradeChest(v);
        break;
      case 'put':
        err = chestPut(v, int('i'));
        break;
      case 'take':
        err = chestTake(v, int('j'));
        break;
      case 'aquaPut':
        err = aquaPut(v, int('i'));
        break;
      case 'aquaTake':
        err = aquaTake(v, int('k'));
        break;
      case 'place':
        err = placeFurniture(v, yard ? 'yard' : 'room', int('inv'), int('x'), int('y'));
        pub = yard && !err;
        break;
      case 'pick':
        err = pickFurniture(v, yard ? 'yard' : 'room', int('idx'));
        pub = yard && !err;
        break;
      case 'cook':
        err = has(v, 'dapur') ? cook(v, String(m.id ?? '')) : 'Dapur terbuka di Rumah Kayu.';
        break;
      case 'visit':
        house(v).visit = !!m.on;
        pub = true;
        break;
      case 'build':
        err = buildMachine(v, String(m.id ?? ''));
        break;
      case 'mstart':
        err = startMachine(v, int('k'), int('r'));
        break;
      case 'mtake':
        err = collectMachine(v, int('k'));
        break;
      case 'craft':
        err = craft(v, String(m.id ?? ''));
        break;
      default:
        err = 'Perintah tidak dikenal.';
    }
    writeBack(v, this.world, l.p);
    this.sendMe(l);
    reply(err);
    if (!err) this.dirty = true;
    if (pub) this.broadcast('houses', houses(this.world));
    if (!err && op === 'upgrade') this.sys(`${l.p.name} memperbesar rumahnya menjadi ${tierOf(v).name}!`);
  }

  private onLog(c: Client, m: { rid?: number }) {
    const l = this.live.get(c.sessionId);
    if (!l || !this.limiter.allow(c.sessionId, 'mod')) return c.send('res', { rid: m?.rid, err: 'Terlalu cepat.' });
    c.send('res', { rid: m?.rid, err: null, log: [...this.world.log].reverse().map((e) => ({ at: e.at, text: e.text, mine: e.ids.includes(l.p.id) })) });
  }

  private onInv(c: Client, m: { op?: string; a?: number; b?: number; i?: number }) {
    const l = this.ok(c, 'default');
    if (!l) return;
    const n = l.p.inventory.length;
    const ok = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n;
    if (m?.op === 'swap' && ok(m.a) && ok(m.b)) {
      const v = view(this.world, l.p);
      swap(v, m.a, m.b);
      writeBack(v, this.world, l.p);
    } else if (m?.op === 'select' && ok(m.i) && m.i < BALANCE.hotbarSize) l.p.selected = m.i;
    this.sendMe(l);
  }

  private dialogPayload(l: Live) {
    const r = l.dialog!;
    if (!r.node) return { end: true };
    return { name: NPC.name, text: r.text(), choices: r.choices().map((x) => x.text) };
  }

  private onTalk(c: Client) {
    const l = this.ok(c, 'dialog');
    if (!l) return;
    const v = view(this.world, l.p);
    l.dialog = new DialogRunner(NPC, v);
    l.dialog.start();
    writeBack(v, this.world, l.p);
    c.send('dialog', this.dialogPayload(l));
    this.sendMe(l);
  }

  private onChoose(c: Client, m: { i?: number }) {
    const l = this.ok(c, 'dialog');
    if (!l?.dialog) return;
    const choices = l.dialog.choices();
    const i = Math.floor(Number(m?.i));
    const choice = choices[i];
    if (!choice) return;
    // runner memegang pandangan state lama: buat ulang supaya memakai data terbaru
    const v = view(this.world, l.p);
    (l.dialog as unknown as { s: unknown }).s = v;
    l.dialog.choose(choice);
    writeBack(v, this.world, l.p);
    c.send('dialog', this.dialogPayload(l));
    this.sendMe(l);
    if (!l.dialog.node) l.dialog = null;
    this.dirty = true;
  }

  private onSleep(c: Client, m: { on?: boolean }) {
    const l = this.ok(c, 'default');
    if (!l) return;
    const on = !!m?.on;
    if (on) {
      const f = this.feetTile(l.p);
      if (!nearHouse(l.p.region, f.x, f.y)) return c.send('note', { text: 'Tidur hanya di rumahmu sendiri.', at: Date.now() });
    }
    l.asleep = on;
    this.checkAllAsleep();
  }

  /** Menu pemilik room privat: keluarkan/hapus pemain, kosongkan kavling, ubah pengaturan. */
  private onMod(c: Client, m: { op?: string; pid?: string; region?: string; allowSteal?: boolean; exclusiveMin?: number; rid?: number }) {
    const reply = (err: string | null) => c.send('res', { rid: m?.rid, err });
    const l = this.live.get(c.sessionId);
    if (!l || l.away) return;
    if (!this.limiter.allow(c.sessionId, 'mod')) return reply('Terlalu cepat. Coba lagi sebentar.');
    if (this.world.ownerId !== l.p.id) return reply('Hanya pemilik room yang bisa melakukan ini.');
    if (m?.op === 'list') {
      const online = new Set([...this.live.values()].filter((x) => !x.away).map((x) => x.p.id));
      return c.send('res', {
        rid: m.rid,
        err: null,
        // id publik saja: token asli adalah kode pemulihan pemain dan tidak boleh bocor ke pemilik room
        players: Object.values(this.world.players).map((p) => ({ id: pubId(p.id), name: p.name, region: p.region, online: online.has(p.id), lastSeen: p.lastSeen })),
        settings: this.world.settings,
      });
    }
    if (m?.op === 'settings') {
      this.applySettings(m as Record<string, unknown>);
      this.broadcast('settings', this.world.settings);
      this.sys(`Pengaturan room diubah: pencurian ${this.world.settings.allowSteal ? 'diizinkan' : 'dimatikan'}, masa panen pemilik ${this.world.settings.exclusiveMin} menit, papan peringkat ${this.world.settings.leaderboard ? 'aktif' : 'mati'}.`);
      this.dirty = true;
      return reply(null);
    }
    if (!this.world.isPrivate) return reply('Fitur ini hanya untuk room privat.');
    const target = typeof m?.pid === 'string' ? Object.values(this.world.players).find((p) => pubId(p.id) === m.pid) : undefined;
    switch (m?.op) {
      case 'kick':
      case 'remove': {
        if (!target) return reply('Pemain tidak ditemukan.');
        if (target.id === l.p.id) return reply('Tidak bisa mengeluarkan diri sendiri.');
        for (const [sid, o] of this.live) {
          if (o.p.id !== target.id) continue;
          o.client.send('kicked', { text: m.op === 'remove' ? 'Datamu di room ini dihapus oleh pemilik room.' : 'Kamu dikeluarkan dari room oleh pemiliknya.' });
          o.client.leave(4001);
          this.live.delete(sid);
          this.broadcast('pleave', { sid });
        }
        this.kicked.set(target.id, Date.now() + 10 * 60_000);
        if (m.op === 'remove') {
          clearRegionPlots(this.world, target.region);
          delete this.world.players[target.id];
          this.broadcast('plotsReset', { region: target.region, world: publicWorld(this.world) });
          this.sys(`${target.name} dihapus dari room. Kavlingnya kosong lagi.`);
        } else this.sys(`${target.name} dikeluarkan dari room.`);
        this.dirty = true;
        this.updateMeta();
        return reply(null);
      }
      case 'reset': {
        const region = typeof m.region === 'string' ? m.region : target?.region;
        if (!region || !Object.values(this.world.players).some((p) => p.region === region)) return reply('Kavling tidak ditemukan.');
        clearRegionPlots(this.world, region);
        this.broadcast('plotsReset', { region, world: publicWorld(this.world) });
        const who = Object.values(this.world.players).find((p) => p.region === region);
        this.sys(`Ladang ${who?.name ?? region} dikosongkan oleh pemilik room.`);
        this.dirty = true;
        return reply(null);
      }
      default:
        return reply('Perintah tidak dikenal.');
    }
  }

  private onChat(c: Client, m: { text?: string; to?: string }) {
    const l = this.ok(c, 'chat');
    if (!l) return;
    const text = sanitizeChat(m?.text);
    if (!text) return;
    const note = (t: string) => c.send('note', { text: t, at: Date.now() });
    if (!l.repeat.allow(text)) return note('Jangan kirim pesan yang sama berulang-ulang.');
    if (typeof m?.to === 'string' && m.to) {
      // bisikan: hanya pengirim dan penerima yang melihat
      const to = [...this.live.values()].find((o) => !o.away && o.pid === m.to);
      if (!to || to === l) return note('Pemain itu tidak ada di room.');
      if (to.p.blocked?.includes(l.pid)) return note(`${to.p.name} tidak menerima bisikan darimu.`);
      if (l.p.blocked?.includes(to.pid)) return note(`Buka blokir ${to.p.name} dulu untuk berbisik.`);
      const msg = { sid: c.sessionId, pid: l.pid, name: l.p.name, text, w: { pid: to.pid, name: to.p.name } };
      to.client.send('chat', msg);
      c.send('chat', msg);
      return;
    }
    this.deliver('chat', { sid: c.sessionId, pid: l.pid, name: l.p.name, text }, l.pid);
  }

  /** Kendaraan & pos: naik/turun, cat, bak gerobak, beli pos, perjalanan cepat. */
  private onVehicle(c: Client, m: { op?: string; id?: string; f?: string; color?: number; i?: number; j?: number; rid?: number }) {
    const reply = (err: string | null, extra: Record<string, unknown> = {}) => c.send('res', { rid: m?.rid, err, ...extra });
    const l = this.ok(c, 'veh');
    if (!l) return reply('Terlalu cepat.');
    if (l.asleep) return reply('Kamu sedang tidur.');
    const facing = m.f === 'up' || m.f === 'down' || m.f === 'left' || m.f === 'right' ? m.f : l.p.facing;
    const id = typeof m.id === 'string' ? m.id : '';
    const tile = this.feetTile(l.p);
    const v = view(this.world, l.p);
    let r: { err: string | null; to?: { x: number; y: number } } = { err: null };
    switch (m.op) {
      case 'mount':
        r = mount(v, id, tile, facing);
        break;
      case 'dismount':
        r = dismount(v, tile, facing);
        break;
      case 'paint':
        r.err = paint(v, id, Math.floor(Number(m.color)));
        break;
      case 'cartPut':
        r.err = cartPut(v, Math.floor(Number(m.i)));
        break;
      case 'cartTake':
        r.err = cartTake(v, Math.floor(Number(m.j)));
        break;
      case 'buyPost': {
        // beli di tiang pos itu sendiri
        const post = MAP.objects.posts.find((p) => p.id === id);
        if (!post || !this.near(l.p, post.x, post.y, 2)) return reply('Berdiri di dekat pos itu untuk membelinya.');
        r.err = buyPost(v, id);
        break;
      }
      case 'travel':
        r = travel(v, tile, id);
        break;
      default:
        return reply('Perintah tidak dikenal.');
    }
    if (!r.err) {
      writeBack(v, this.world, l.p);
      if (r.to) {
        l.p.x = r.to.x * TILE + TILE / 2;
        l.p.y = r.to.y * TILE + TILE - 1;
        l.p.facing = facing;
        l.lastMoveAt = Date.now();
      }
      this.dirty = true;
    }
    this.sendMe(l);
    reply(r.err, r.to ? { to: r.to } : {});
  }

  /** Quest harian & papan permintaan: hadiah diambil/ barang diserahkan di papan desa. */
  private onQuest(c: Client, m: { op?: string; i?: number; rid?: number }) {
    const reply = (err: string | null) => c.send('res', { rid: m?.rid, err });
    const l = this.ok(c, 'quest');
    if (!l) return reply('Terlalu cepat.');
    if (l.asleep) return reply('Kamu sedang tidur.');
    const t = this.feetTile(l.p);
    if (!nearBoard(t.x, t.y)) return reply('Berdiri di dekat papan permintaan di desa.');
    const i = Math.floor(Number(m?.i));
    const v = view(this.world, l.p);
    let err: string | null;
    if (m?.op === 'claim') err = claimQuest(v, i);
    else if (m?.op === 'deliver') err = deliver(v, i);
    else return reply('Perintah tidak dikenal.');
    writeBack(v, this.world, l.p);
    if (!err) this.dirty = true;
    this.sendMe(l);
    reply(err);
  }

  private onEmote(c: Client, m: { e?: string }) {
    const l = this.ok(c, 'emote');
    if (!l || typeof m?.e !== 'string' || !EMOTE_IDS.has(m.e)) return;
    this.deliver('emote', { sid: c.sessionId, pid: l.pid, e: m.e }, l.pid);
  }

  /** Blokir / buka blokir pemain (disimpan di data pemain). */
  // ---------- tukar barang (dua arah, dikunci + dikonfirmasi kedua pihak) ----------
  private trades = new Map<string, Trade>();
  /** sid target -> ajakan (sid pengajak, waktu). */
  private invites = new Map<string, { from: string; at: number }>();

  private livePid(pid: unknown): [string, Live] | null {
    if (typeof pid !== 'string') return null;
    for (const e of this.live) if (e[1].pid === pid && !e[1].away) return e;
    return null;
  }

  private sendTrade(t: Trade) {
    for (const [me, other] of [[t.a, t.b], [t.b, t.a]]) {
      const lm = this.live.get(me);
      const lo = this.live.get(other);
      if (!lm || !lo) continue;
      lm.client.send('trade', {
        other: { pid: lo.pid, name: lo.p.name },
        mine: t.offer[me],
        theirs: t.offer[other],
        ready: [!!t.ready[me], !!t.ready[other]],
        confirm: [!!t.confirm[me], !!t.confirm[other]],
      });
    }
  }

  private endTrade(sid: string, msgOther: string, msgSelf?: string) {
    const t = this.trades.get(sid);
    if (!t) return;
    this.trades.delete(t.a);
    this.trades.delete(t.b);
    const other = t.a === sid ? t.b : t.a;
    this.live.get(other)?.client.send('tradeEnd', { msg: msgOther });
    if (msgSelf) this.live.get(sid)?.client.send('tradeEnd', { msg: msgSelf });
  }

  private onTrade(c: Client, m: { op?: string; pid?: string; offer?: unknown; on?: boolean; rid?: number }) {
    const reply = (err: string | null) => c.send('res', { rid: m?.rid, err });
    const l = this.ok(c, 'trade');
    if (!l) return reply('Terlalu cepat.');
    const me = c.sessionId;
    switch (m?.op) {
      case 'invite': {
        const t = this.livePid(m.pid);
        if (!t || t[0] === me) return reply('Pemain tidak ada di room.');
        const [tsid, tl] = t;
        if (this.trades.has(me)) return reply('Kamu sedang bertukar barang.');
        if (this.trades.has(tsid)) return reply(`${tl.p.name} sedang bertukar dengan pemain lain.`);
        if (tl.p.blocked?.includes(l.pid) || l.p.blocked?.includes(tl.pid)) return reply('Tidak bisa mengajak pemain ini.');
        const prev = this.invites.get(tsid);
        if (prev && prev.from !== me && Date.now() - prev.at < TRADE.inviteMs) return reply(`${tl.p.name} sedang punya ajakan lain.`);
        this.invites.set(tsid, { from: me, at: Date.now() });
        tl.client.send('tradeInvite', { pid: l.pid, name: l.p.name });
        return reply(null);
      }
      case 'accept':
      case 'decline': {
        const inv = this.invites.get(me);
        const from = inv ? this.live.get(inv.from) : undefined;
        if (inv && from && from.pid !== m.pid) return reply('Ajakan tidak ditemukan.');
        if (!inv || !from || Date.now() - inv.at > TRADE.inviteMs) {
          this.invites.delete(me);
          return reply('Ajakan sudah kedaluwarsa.');
        }
        this.invites.delete(me);
        if (m.op === 'decline') {
          from.client.send('tradeEnd', { msg: `${l.p.name} menolak ajakan tukar barang.` });
          return reply(null);
        }
        if (this.trades.has(me) || this.trades.has(inv.from)) return reply('Salah satu pemain sedang bertukar.');
        const t: Trade = { a: inv.from, b: me, offer: { [inv.from]: emptyOffer(), [me]: emptyOffer() }, ready: {}, confirm: {} };
        this.trades.set(t.a, t);
        this.trades.set(t.b, t);
        reply(null);
        return this.sendTrade(t);
      }
    }
    const t = this.trades.get(me);
    if (!t) return reply('Tidak sedang bertukar barang.');
    const other = t.a === me ? t.b : t.a;
    const lo = this.live.get(other);
    if (!lo) {
      this.endTrade(me, '', 'Pemain lain sudah pergi.');
      return reply('Pemain lain sudah pergi.');
    }
    switch (m.op) {
      case 'offer': {
        const o = cleanOffer(m.offer);
        if (!o) return reply('Tawaran tidak valid.');
        const err = checkOffer(view(this.world, l.p), o);
        if (err) return reply(err);
        t.offer[me] = o;
        // tawaran berubah: kedua kunci dilepas supaya tidak ada yang tertipu
        t.ready = {};
        t.confirm = {};
        break;
      }
      case 'ready':
        t.ready[me] = !!m.on;
        t.confirm = {};
        break;
      case 'confirm': {
        if (!t.ready[me] || !t.ready[other]) return reply('Kedua pemain harus mengunci tawaran dulu.');
        t.confirm[me] = true;
        if (t.confirm[other]) {
          const va = view(this.world, this.live.get(t.a)!.p);
          const vb = view(this.world, this.live.get(t.b)!.p);
          const err = executeTrade(va, t.offer[t.a], vb, t.offer[t.b]);
          if (err) {
            t.ready = {};
            t.confirm = {};
            this.sendTrade(t);
            return reply(err);
          }
          const la = this.live.get(t.a)!;
          const lb = this.live.get(t.b)!;
          writeBack(va, this.world, la.p);
          writeBack(vb, this.world, lb.p);
          this.trades.delete(t.a);
          this.trades.delete(t.b);
          this.dirty = true;
          this.sendMe(la);
          this.sendMe(lb);
          const done = `Tukar barang berhasil: ${offerText(t.offer[t.a])} ⇄ ${offerText(t.offer[t.b])}.`;
          la.client.send('tradeEnd', { msg: done, ok: true });
          lb.client.send('tradeEnd', { msg: done, ok: true });
          return reply(null);
        }
        break;
      }
      case 'cancel':
        this.endTrade(me, `${l.p.name} membatalkan tukar barang.`);
        return reply(null);
      default:
        return reply('Perintah tidak dikenal.');
    }
    this.sendTrade(t);
    reply(null);
  }

  /** Hewan peliharaan: beli (di kios), elus, ganti nama/warna. */
  private onPet(c: Client, m: { op?: string; kind?: string; name?: string; color?: number; rid?: number }) {
    const reply = (err: string | null) => c.send('res', { rid: m?.rid, err });
    const l = this.ok(c, 'pet');
    if (!l) return reply('Terlalu cepat.');
    const v = view(this.world, l.p);
    let err: string | null;
    switch (m?.op) {
      case 'buy': {
        const counter = MAP.objects.shop.counter;
        if (!this.near(l.p, counter.x, counter.y, 3)) return reply('Beli peliharaan di kios.');
        err = buyPet(v, String(m.kind ?? ''), m.name, Math.floor(Number(m.color ?? 0)));
        break;
      }
      case 'pat':
        err = petPet(v);
        break;
      case 'rename':
        err = renamePet(v, typeof m.name === 'string' ? m.name.slice(0, 40) : '');
        break;
      case 'color':
        err = colorPet(v, Math.floor(Number(m.color)));
        break;
      default:
        return reply('Perintah tidak dikenal.');
    }
    if (!err) {
      writeBack(v, this.world, l.p);
      this.dirty = true;
    }
    this.sendMe(l);
    reply(err);
  }

  private onBlock(c: Client, m: { pid?: string; on?: boolean; rid?: number }) {
    const reply = (err: string | null) => c.send('res', { rid: m?.rid, err });
    const l = this.ok(c, 'mod');
    if (!l) return reply('Terlalu cepat.');
    const pid = typeof m?.pid === 'string' && /^[0-9a-f]{12}$/.test(m.pid) ? m.pid : null;
    if (!pid || pid === l.pid) return reply('Pemain tidak valid.');
    const list = (l.p.blocked ??= []).filter((x) => x !== pid);
    if (m.on) {
      if (list.length >= CHAT.maxBlocked) return reply(`Maksimal ${CHAT.maxBlocked} pemain diblokir.`);
      list.push(pid);
    }
    l.p.blocked = list;
    this.dirty = true;
    this.sendMe(l);
    reply(null);
  }

}
