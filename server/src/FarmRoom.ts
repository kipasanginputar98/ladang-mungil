// Room Colyseus: satu dunia ladang bersama. Server authoritative: client hanya mengirim aksi.
import { Room, ServerError, type Client } from 'colyseus';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { BALANCE, MAP, NPC, ITEMS, FEED } from '../../src/data';
import { TILE } from '../../src/config';
import { resolveAction, isBlocked, inRect, type Outcome } from '../../src/systems/ActionSystem';
import { buy, sellAt } from '../../src/systems/EconomySystem';
import { buyAnimal, upgradePen } from '../../src/systems/AnimalSystem';
import { swap } from '../../src/systems/InventorySystem';
import { DialogRunner } from '../../src/systems/DialogSystem';
import { sanitizeChat, sanitizeCode, sanitizeName, sanitizePlayerId, sanitizeRoomName } from './sanitize';
import { RateLimiter } from './rateLimit';
import { loadWorld, saveWorld } from './storage';
import {
  endWorldDay,
  newPlayer,
  newWorld,
  privateData,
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

interface Live {
  client: Client;
  p: PlayerData;
  lastMoveAt: number;
  asleep: boolean;
  away: boolean;
  dialog: DialogRunner | null;
}

const PLAYER_SPEED = BALANCE.playerSpeed;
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
  });
  private timeAcc = 0;
  private snapAcc = 0;
  private lastTimeBroadcast = 0;
  private dirty = false;
  private saveTimer?: ReturnType<typeof setInterval>;
  private ending = false;

  async onCreate(options: Record<string, unknown>) {
    const resumeCode = sanitizeCode(options.code);
    if (options.resume && resumeCode) {
      const saved = await loadWorld(resumeCode);
      if (!saved) throw new ServerError(404, 'Room dengan kode itu tidak ditemukan.');
      this.world = saved;
    } else {
      const isPrivate = !!options.isPrivate;
      const pw = typeof options.password === 'string' && options.password.length > 0 ? options.password.slice(0, 64) : null;
      const max = Math.max(2, Math.min(8, Number(options.maxPlayers) || 4));
      this.world = newWorld(makeCode(), sanitizeRoomName(options.roomName), isPrivate, max, pw ? hashPassword(pw) : null);
    }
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
      p = newPlayer(a.id, a.name, Object.keys(this.world.players).length % 4);
      this.world.players[a.id] = p;
    }
    p.name = a.name;
    this.live.set(client.sessionId, { client, p, lastMoveAt: Date.now(), asleep: false, away: false, dialog: null });
    // 'welcome' dikirim saat client mengirim 'hello' (setelah handler pesannya siap)
    this.broadcast('pjoin', { sid: client.sessionId, name: p.name, skin: p.skin, x: p.x, y: p.y, f: p.facing }, { except: client });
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
      world: publicWorld(this.world),
      me: privateData(p),
      pos: { x: p.x, y: p.y, f: p.facing },
      players: [...this.live.entries()]
        .filter(([sid]) => sid !== client.sessionId)
        .map(([sid, o]) => ({ sid, name: o.p.name, skin: o.p.skin, x: o.p.x, y: o.p.y, f: o.p.facing })),
    });
  }

  onDrop(client: Client) {
    const l = this.live.get(client.sessionId);
    if (l) l.away = true;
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
    const l = this.live.get(client.sessionId);
    this.live.delete(client.sessionId);
    this.limiter.forget(client.sessionId);
    if (l) {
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
    try {
      await saveWorld(this.world);
    } catch (e) {
      console.error('Gagal menyimpan dunia', this.world.code, e);
    }
  }

  private sys(text: string) {
    this.broadcast('chat', { sys: true, text });
  }

  private ok(client: Client, type: string): Live | null {
    const l = this.live.get(client.sessionId);
    if (!l || l.away) return null;
    if (!this.limiter.allow(client.sessionId, type)) return null;
    if (this.ending) return null;
    return l;
  }

  private sendMe(l: Live) {
    l.client.send('me', privateData(l.p));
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
      const list = [...this.live.entries()].map(([sid, l]) => [sid, Math.round(l.p.x * 10) / 10, Math.round(l.p.y * 10) / 10, l.p.facing, l.asleep ? 1 : 0]);
      this.broadcast('snap', { t: now, p: list });
    }
  }

  private endDay() {
    if (this.ending) return;
    this.ending = true;
    const fainted = new Set<string>();
    for (const l of this.live.values()) if (!l.asleep) fainted.add(l.p.id);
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
          produced: r.produced,
          hungry: r.hungry,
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
    this.broadcast('sleepers', { asleep, total: present.length });
    if (present.length > 0 && asleep === present.length) this.endDay();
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
    const maxDist = (PLAYER_SPEED * dt) / 1000 * 1.6 + 8;
    const dist = Math.hypot(x - l.p.x, y - l.p.y);
    const tx = Math.floor(x / TILE);
    const ty = Math.floor((y - 3) / TILE);
    const inside = x >= 0 && y >= 0 && x <= MAP.width * TILE && y <= MAP.height * TILE;
    if (!inside || dist > maxDist || isBlocked(tx, ty)) {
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
    const sel = Number(m?.sel);
    if (Number.isInteger(sel) && sel >= 0 && sel < BALANCE.hotbarSize) l.p.selected = sel;
    const v = view(this.world, l.p);
    const uid = typeof m.uid === 'string' ? m.uid.slice(0, 40) : null;
    const before = this.snapshotArea(tx, ty);
    const o = resolveAction(v, tx, ty, { serverSide: true, animalUid: uid, playerTile: this.feetTile(l.p) });
    writeBack(v, this.world, l.p);
    this.sendMe(l);
    // 'area' = keadaan petak 3x3 versi server, supaya prediksi client bisa dikoreksi
    const fix: Record<string, unknown> = { rid: m.rid, tx, ty, o, area: this.area(tx, ty) };
    if (o.t === 'fail' || o.t === 'toast' || o.t === 'none') fix.herd = { animals: this.world.animals, pen: this.world.pen };
    c.send('outcome', fix);
    // kabari pemain lain: efek visual + perubahan dunia
    if (o.t !== 'fail' && o.t !== 'none' && o.t !== 'toast') {
      this.broadcast('fx', { sid: c.sessionId, tx, ty, o }, { except: c });
      const plots = this.diffArea(tx, ty, before);
      if (Object.keys(plots).length) this.broadcast('plots', plots, { except: c });
      if (o.t === 'animal' || o.t === 'trough') this.broadcast('herd', { animals: this.world.animals, pen: this.world.pen });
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
      case 'buy': {
        const def = ITEMS[id];
        const allowed = def && (def.kind === 'seed' || id === FEED.id) && def.buyPrice > 0;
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
      default:
        err = 'Perintah tidak dikenal.';
    }
    writeBack(v, this.world, l.p);
    this.sendMe(l); // 'me' dulu, supaya client sudah punya uang/tas terbaru saat menerima 'res'
    reply(err, { earned });
    if (!err && (m.op === 'buyAnimal' || m.op === 'upgrade')) {
      this.broadcast('herd', { animals: this.world.animals, pen: this.world.pen });
      if (m.op === 'buyAnimal') this.sys(`${l.p.name} membeli ${this.world.animals[this.world.animals.length - 1]?.name ?? 'hewan'}.`);
    }
    if (!err) this.dirty = true;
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
      const { house } = MAP.objects;
      const f = this.feetTile(l.p);
      const nearHouse = f.x >= house.x - 1 && f.x <= house.x + house.w && f.y >= house.y && f.y <= house.y + house.h + 1;
      if (!nearHouse && !inRect(house, f.x, f.y)) return c.send('chat', { sys: true, text: 'Tidur hanya di rumah.' });
    }
    l.asleep = on;
    this.checkAllAsleep();
  }

  private onChat(c: Client, m: { text?: string }) {
    const l = this.ok(c, 'chat');
    if (!l) return;
    const text = sanitizeChat(m?.text);
    if (!text) return;
    this.broadcast('chat', { sid: c.sessionId, name: l.p.name, text });
  }
}
