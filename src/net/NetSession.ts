// Sesi online: menghubungkan game ke server Colyseus.
// Server yang memegang keadaan sebenarnya. Client hanya mengirim aksi, menampilkan prediksi,
// lalu menyamakan ctx.state dengan data dari server.
import { Client, type Room } from '@colyseus/sdk';
import { ctx, type NetLike, type RemoteInfo } from '../core/ctx';
import { bus, EV } from '../core/events';
import type { AnimalState, GameState, PenState, Plot, Slot } from '../core/state';
import type { DaySummary } from '../systems/DaySystem';
import { playerId, playerName, serverUrl, setLastRoom } from './config';

export interface PublicRoom {
  roomId: string;
  clients: number;
  maxClients: number;
  name: string;
}

interface WorldMsg {
  day: number;
  season: number;
  year: number;
  minute: number;
  plots: Record<string, Plot>;
  animals: AnimalState[];
  pen: PenState;
}

interface MeMsg {
  inventory: (Slot | null)[];
  selected: number;
  gold: number;
  energy: number;
  maxEnergy: number;
  water: number;
  flags: Record<string, boolean>;
  friendship: number;
  talkedToday: boolean;
  shipping: Slot[];
}

export interface Pos {
  x: number;
  y: number;
  f: string;
}

const PREDICT_OK = (t: string) => t !== 'fail' && t !== 'toast' && t !== 'none';

function client(): Client {
  const url = serverUrl();
  if (!url) throw new Error('Server online belum diatur.');
  return new Client(url);
}

/** Pesan error yang ramah untuk pemain. */
export function netError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  if (/failed to fetch|network|ECONNREFUSED|websocket|timeout/i.test(msg)) return 'Server tidak bisa dihubungi. Coba lagi sebentar.';
  if (/full|locked/i.test(msg)) return 'Room sudah penuh.';
  return msg || 'Terjadi kesalahan.';
}

export async function listRooms(): Promise<PublicRoom[]> {
  const url = serverUrl();
  if (!url) throw new Error('Server online belum diatur.');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`${url}/rooms`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`Server menjawab ${r.status}`);
    return (await r.json()) as PublicRoom[];
  } catch (e) {
    throw new Error(netError(e));
  } finally {
    clearTimeout(t);
  }
}

function baseOptions() {
  return { playerId: playerId(), name: playerName() };
}

export async function createRoom(o: { roomName: string; isPrivate: boolean; password: string; maxPlayers: number }): Promise<NetSession> {
  const room = await client().create('farm', { ...baseOptions(), ...o });
  return NetSession.start(room, o.password);
}

/** Gabung lewat kode. Kalau room sedang tutup tapi dunianya tersimpan, server membukanya lagi. */
export async function joinRoom(code: string, password: string): Promise<NetSession> {
  const c = client();
  const opts = { ...baseOptions(), password };
  try {
    return NetSession.start(await c.joinById(code, opts), password);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!/not found|no rooms|not exist|4212/i.test(msg)) throw e;
    try {
      return NetSession.start(await c.create('farm', { ...opts, resume: true, code }), password);
    } catch (e2) {
      const m2 = e2 instanceof Error ? e2.message : String(e2);
      if (/tidak ditemukan/i.test(m2)) throw new Error('Kode room tidak ditemukan.');
      // room baru saja dibuka pemain lain di saat yang sama: coba gabung sekali lagi
      if (/already|exists|duplicate/i.test(m2)) return NetSession.start(await c.joinById(code, opts), password);
      throw e2;
    }
  }
}

export class NetSession implements NetLike {
  sid = '';
  code = '';
  roomName = '';
  isPrivate = false;
  maxClients = 4;
  skin = 0;
  others: RemoteInfo[] = [];
  playerCount = 1;
  down = false;
  /** Posisi awal dari server (dipakai FarmScene saat dibuat). */
  pos: Pos = { x: 0, y: 0, f: 'down' };

  private rid = 0;
  private pending = new Map<number, { predicted: string; at: number }>();
  private queue: (() => void)[] = [];
  private leaving = false;
  private timer: ReturnType<typeof setInterval>;
  private readyResolve?: () => void;

  private constructor(
    private room: Room,
    private password: string,
  ) {
    this.timer = setInterval(() => this.expire(), 1000);
  }

  /** Pasang handler, minta keadaan awal, dan tunggu sampai diterima. */
  static async start(room: Room, password: string): Promise<NetSession> {
    const n = new NetSession(room, password);
    const ready = new Promise<void>((res, rej) => {
      n.readyResolve = res;
      setTimeout(() => rej(new Error('Server tidak menjawab.')), 10000);
    });
    n.bind();
    room.send('hello');
    try {
      await ready;
    } catch (e) {
      n.leave();
      throw e;
    }
    return n;
  }

  private get s(): GameState {
    return ctx.state;
  }

  // ---------- kirim ----------
  sendAction(tx: number, ty: number, animalUid: string | null, predicted: string): void {
    if (this.down) return;
    const rid = ++this.rid;
    this.pending.set(rid, { predicted, at: Date.now() });
    this.room.send('act', { tx, ty, uid: animalUid ?? undefined, sel: this.s.selected, rid });
  }

  send(type: string, payload?: unknown): void {
    if (this.down) return;
    this.room.send(type, payload ?? {});
  }

  leave(): void {
    this.leaving = true;
    clearInterval(this.timer);
    setLastRoom(null);
    this.room.leave().catch(() => {});
    if (ctx.net === this) ctx.net = null;
  }

  // ---------- terima ----------
  /** Jalankan fn setelah semua aksi yang diprediksi sudah dijawab server (hindari kedip). */
  private settled(fn: () => void): void {
    if (this.pending.size === 0) fn();
    else this.queue.push(fn);
  }

  private flush(): void {
    if (this.pending.size > 0) return;
    const q = this.queue;
    this.queue = [];
    q.forEach((f) => f());
  }

  private expire(): void {
    const now = Date.now();
    let changed = false;
    for (const [rid, p] of this.pending)
      if (now - p.at > 3000) {
        this.pending.delete(rid);
        changed = true;
      }
    if (changed) this.flush();
  }

  private applyWorld(w: WorldMsg): void {
    const s = this.s;
    s.day = w.day;
    s.season = w.season;
    s.year = w.year;
    s.minute = w.minute;
    s.plots = w.plots;
    s.animals = w.animals;
    s.pen = w.pen;
  }

  private applyMe(me: MeMsg): void {
    const s = this.s;
    s.inventory = me.inventory;
    s.gold = me.gold;
    s.energy = me.energy;
    s.maxEnergy = me.maxEnergy;
    s.water = me.water;
    s.flags = me.flags;
    s.friendship = me.friendship;
    s.talkedToday = me.talkedToday;
    s.shipping = me.shipping;
  }

  private applyPlots(plots: Record<string, Plot | null>): void {
    const keys = Object.keys(plots);
    for (const k of keys) {
      const p = plots[k];
      if (p) this.s.plots[k] = p;
      else delete this.s.plots[k];
    }
    if (keys.length) bus.emit(EV.NET_PLOTS, keys);
  }

  private bind(): void {
    const r = this.room;
    r.onMessage('welcome', (m: {
      you: string;
      code: string;
      roomName: string;
      isPrivate: boolean;
      maxClients: number;
      skin: number;
      world: WorldMsg;
      me: MeMsg;
      pos: Pos;
      players: RemoteInfo[];
    }) => {
      this.sid = m.you;
      this.code = m.code;
      this.roomName = m.roomName;
      this.isPrivate = m.isPrivate;
      this.maxClients = m.maxClients;
      this.skin = m.skin;
      this.others = m.players;
      this.playerCount = m.players.length + 1;
      this.pos = m.pos;
      this.pending.clear();
      this.queue = [];
      this.applyWorld(m.world);
      this.applyMe(m.me);
      ctx.time.reset();
      setLastRoom({ code: m.code, password: this.password, name: m.roomName });
      if (this.readyResolve) {
        this.readyResolve();
        this.readyResolve = undefined;
      } else bus.emit(EV.NET_WELCOME, m.pos);
    });
    r.onMessage('me', (m: MeMsg) =>
      this.settled(() => {
        this.applyMe(m);
        bus.emit(EV.STATE_CHANGED);
        bus.emit(EV.INVENTORY_CHANGED);
      }),
    );
    r.onMessage('outcome', (m: { rid: number; tx: number; ty: number; o: { t: string; msg?: string }; area: Record<string, Plot | null>; herd?: { animals: AnimalState[]; pen: PenState } }) => {
      const p = this.pending.get(m.rid);
      this.pending.delete(m.rid);
      if (p) {
        if (!PREDICT_OK(m.o.t) && PREDICT_OK(p.predicted)) bus.emit(EV.NET_FAIL, m.o);
        else if (PREDICT_OK(m.o.t) && !PREDICT_OK(p.predicted)) bus.emit(EV.NET_FX, this.sid, m.tx, m.ty, m.o);
      }
      this.queue.push(() => {
        this.applyPlots(m.area);
        if (m.herd) {
          this.s.animals = m.herd.animals;
          this.s.pen = m.herd.pen;
          bus.emit(EV.ANIMALS_CHANGED);
        }
      });
      this.flush();
    });
    r.onMessage('fx', (m: { sid: string; tx: number; ty: number; o: unknown }) => bus.emit(EV.NET_FX, m.sid, m.tx, m.ty, m.o));
    r.onMessage('plots', (m: Record<string, Plot | null>) => this.settled(() => this.applyPlots(m)));
    r.onMessage('herd', (m: { animals: AnimalState[]; pen: PenState }) =>
      this.settled(() => {
        this.s.animals = m.animals;
        this.s.pen = m.pen;
        bus.emit(EV.ANIMALS_CHANGED);
      }),
    );
    r.onMessage('time', (m: { minute: number; day: number; season: number; year: number }) => {
      const s = this.s;
      if (m.day !== s.day || m.season !== s.season) return; // pergantian hari lewat 'newday'
      if (Math.abs(s.minute - m.minute) > 1) {
        s.minute = m.minute;
        ctx.time.reset();
        bus.emit(EV.STATE_CHANGED);
      }
    });
    r.onMessage('snap', (m: { t: number; p: [string, number, number, string, number][] }) => {
      this.playerCount = m.p.length;
      bus.emit(EV.NET_SNAP, m.p);
    });
    r.onMessage('pjoin', (m: RemoteInfo) => {
      this.others = this.others.filter((o) => o.sid !== m.sid).concat(m);
      this.playerCount = this.others.length + 1;
      bus.emit(EV.NET_PLAYER_JOIN, m);
    });
    r.onMessage('pleave', (m: { sid: string }) => {
      this.others = this.others.filter((o) => o.sid !== m.sid);
      this.playerCount = this.others.length + 1;
      bus.emit(EV.NET_PLAYER_LEAVE, m.sid);
    });
    r.onMessage('correct', (m: { x: number; y: number }) => bus.emit(EV.NET_CORRECT, m.x, m.y));
    r.onMessage('newday', (m: { world: WorldMsg; me: MeMsg; pos: Pos; sum: DaySummary }) => {
      this.pending.clear();
      this.queue = [];
      this.applyWorld(m.world);
      this.applyMe(m.me);
      ctx.time.reset();
      bus.emit(EV.NET_NEWDAY, m.pos, m.sum);
    });
    r.onMessage('sleepers', (m: { asleep: number; total: number }) => bus.emit(EV.NET_SLEEPERS, m.asleep, m.total));
    r.onMessage('chat', (m: { sid?: string; name?: string; text: string; sys?: boolean }) => bus.emit(EV.NET_CHAT, m));
    r.onMessage('res', (m: { err: string | null }) => {
      if (m.err) {
        ctx.audio.play('error');
        bus.emit(EV.TOAST, m.err);
      }
    });
    r.onMessage('dialog', () => {}); // dialog ditampilkan dari runner lokal; efeknya datang lewat 'me'
    r.onMessage('*', () => {});

    r.onDrop(() => {
      this.down = true;
      bus.emit(EV.NET_STATUS, 'drop');
    });
    r.onReconnect(() => {
      this.down = false;
      r.send('hello');
      bus.emit(EV.NET_STATUS, 'ok');
    });
    r.onLeave((code: number, reason?: string) => {
      clearInterval(this.timer);
      if (this.leaving) return;
      this.down = true;
      bus.emit(EV.NET_STATUS, 'lost', reason || `Koneksi ke server terputus (${code}).`);
    });
    r.onError((_code: number, message?: string) => console.warn('[net]', message));
  }
}
