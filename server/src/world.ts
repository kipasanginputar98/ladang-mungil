// Data dunia room (ladang, waktu, pengaturan) + data per pemain (kavling, kandang, tas, uang),
// dan jembatan ke logika game client (GameState "pandangan pemain").
import { sha256Hex } from '../../src/systems/sha256';
import { BALANCE, REGIONS, REGION_BY_ID, SEASONS } from '../../src/data';
import { newFishing, newGameState, newHouse, type FishingState, type HouseState, type VehicleState, type MachineState, type Placed, type WoodState, type AnimalState, type ForageState, type GameState, type MineState, type PenState, type Plot, type Slot, type Facing, type QuestState, type PetState } from '../../src/core/state';
import { refreshMine } from '../../src/systems/MiningSystem';
import { refreshWood } from '../../src/systems/WoodSystem';
import { giveTool } from '../../src/systems/SaveSystem';
import { rainWater } from '../../src/systems/WeatherSystem';
import { refreshForage } from '../../src/systems/ForageSystem';
import { advanceDay } from '../../src/systems/TimeSystem';
import { petOvernight } from '../../src/systems/PetSystem';
import { overnight } from '../../src/systems/FarmSystem';
import { animalsOvernight } from '../../src/systems/AnimalSystem';
import { settleShipping } from '../../src/systems/EconomySystem';
import { doorTile, regionTiles } from '../../src/systems/RegionSystem';
import { freshLog, markRipe, ripenAll, type Defense, type TheftLog } from '../../src/systems/StealSystem';
import { TILE } from '../../src/config';

export const WORLD_VERSION = 4;

/** Ladang kavling di peta v2 (sebelum rumah per kavling) dan geseran barisnya di peta v3. */
const V2_FIELDS: { x: number; y: number; w: number; h: number; dy: number }[] = [
  { x: 3, y: 32, w: 7, h: 5, dy: 4 },
  { x: 23, y: 32, w: 7, h: 5, dy: 4 },
  { x: 3, y: 40, w: 7, h: 5, dy: 8 },
  { x: 23, y: 40, w: 7, h: 5, dy: 8 },
  { x: 3, y: 48, w: 7, h: 5, dy: 12 },
  { x: 23, y: 48, w: 7, h: 5, dy: 12 },
  { x: 3, y: 56, w: 7, h: 5, dy: 16 },
];
/** Kebun & halaman kavling di peta v3, dan posisi barunya di peta v4 (kebun 7x5 -> 14x10, isi lama di pojok kiri atas). */
const V3_REGIONS: Record<string, { field: { x: number; y: number; w: number; h: number }; yard: { x: number; y: number } }> = {
  a0: { field: { x: 3, y: 36, w: 7, h: 5 }, yard: { x: 7, y: 31 } },
  a1: { field: { x: 23, y: 36, w: 7, h: 5 }, yard: { x: 27, y: 31 } },
  a2: { field: { x: 3, y: 48, w: 7, h: 5 }, yard: { x: 7, y: 43 } },
  a3: { field: { x: 23, y: 48, w: 7, h: 5 }, yard: { x: 27, y: 43 } },
  a4: { field: { x: 3, y: 60, w: 7, h: 5 }, yard: { x: 7, y: 55 } },
  a5: { field: { x: 23, y: 60, w: 7, h: 5 }, yard: { x: 27, y: 55 } },
  a6: { field: { x: 3, y: 72, w: 7, h: 5 }, yard: { x: 7, y: 67 } },
};
/** Hari game maksimal yang dikejar saat room dibuka lagi setelah kosong. */
export const MAX_CATCHUP_DAYS = 3;
const REAL_MS_PER_CATCHUP_DAY = 24 * 60 * 60 * 1000;

export interface PlayerData {
  id: string;
  name: string;
  skin: number;
  /** Kavling milik pemain ('main' untuk pembuat room, a0..a6 untuk yang lain). */
  region: string;
  joinedAt: number;
  lastSeen: number;
  x: number; // posisi sprite (pixel dunia, bawah-tengah)
  y: number;
  facing: Facing;
  inventory: (Slot | null)[];
  selected: number;
  gold: number;
  energy: number;
  maxEnergy: number;
  water: number;
  shipping: Slot[];
  flags: Record<string, boolean>;
  friendship: number;
  talkedToday: boolean;
  stats: { harvested: number; earned: number };
  animals: AnimalState[];
  pen: PenState;
  /** Item pertahanan kebun yang sudah dibeli. */
  defense: Defense;
  /** Catatan pencurian hari ini (sebagai pencuri dan sebagai pemilik). */
  theft: TheftLog;
  /** Level beliung dan batu urat di gua (tambang per pemain). */
  pickaxe: number;
  mine?: MineState;
  fishing: FishingState;
  dailySold?: { day: string; counts: Record<string, number> };
  house: HouseState;
  woods?: WoodState;
  vehicles?: VehicleState;
  posts?: string[];
  machines?: MachineState[];
  buffs?: Record<string, number>;
  toolLv?: Record<string, number>;
  xp?: Record<string, number>;
  quests?: QuestState;
  pet?: PetState;
  ach?: { done: string[]; c: Record<string, number> };
  /** Id publik pemain yang diblokir (chat, bisikan, emote tidak sampai). */
  blocked?: string[];
}

/** Id publik pemain: hash dari token rahasia. Token = kode pemulihan, jadi JANGAN pernah dikirim ke pemain lain. */
export function pubId(id: string): string {
  return sha256Hex('lm-pub:' + id).slice(0, 12);
}

export interface LogEntry {
  at: number;
  text: string;
  /** Pemain yang terlibat (mendapat notifikasi, termasuk saat offline). */
  ids: string[];
}

export interface RoomSettings {
  allowSteal: boolean;
  /** Menit nyata setelah tanaman matang yang hanya boleh dipanen pemiliknya. */
  exclusiveMin: number;
  /** Papan peringkat room (room publik selalu aktif; room privat bisa dimatikan pemilik). */
  leaderboard: boolean;
}

export interface WorldData {
  version: number;
  code: string;
  name: string;
  isPrivate: boolean;
  maxClients: number;
  passwordHash: string | null;
  createdAt: number;
  /** Terakhir disimpan / ada pemain (untuk mengejar waktu & daftar room). */
  savedAt: number;
  ownerId: string | null;
  settings: RoomSettings;
  day: number;
  season: number;
  year: number;
  minute: number;
  plots: Record<string, Plot>;
  players: Record<string, PlayerData>;
  /** Catatan kejadian terbaru (pencurian, dsb.). */
  log: LogEntry[];
  /** Tanaman liar bersama (siapa cepat dia dapat). */
  forage?: ForageState;
  /** Benih cuaca room. */
  seed: number;
}

export function defaultSettings(isPrivate: boolean): RoomSettings {
  return { allowSteal: !isPrivate, exclusiveMin: 10, leaderboard: true };
}

export function newWorld(code: string, name: string, isPrivate: boolean, maxClients: number, passwordHash: string | null): WorldData {
  const now = Date.now();
  return {
    version: WORLD_VERSION,
    code,
    name,
    isPrivate,
    maxClients,
    passwordHash,
    createdAt: now,
    savedAt: now,
    ownerId: null,
    settings: defaultSettings(isPrivate),
    day: 1,
    season: 0,
    year: 1,
    minute: BALANCE.dayStartMinute,
    plots: {},
    players: {},
    log: [],
    seed: Math.floor(Math.random() * 1e9),
  };
}

export function dayKey(w: WorldData): string {
  return `${w.year}-${w.season}-${w.day}`;
}

/** Migrasi file dunia lama (v1: ladang & kandang bersama) ke v2 (kavling per pemain). */
export function migrateWorld(raw: Record<string, unknown>): WorldData {
  const w = raw as unknown as WorldData & { animals?: AnimalState[]; pen?: PenState };
  if (!w.version || w.version < 2) {
    const players = Object.values(w.players ?? {});
    const used = new Set<string>();
    players.forEach((pd, i) => {
      pd.region = i === 0 ? 'main' : (REGIONS.find((r) => r.id !== 'main' && !used.has(r.id))?.id ?? 'main');
      used.add(pd.region);
      pd.animals = i === 0 ? (w.animals ?? []) : [];
      pd.pen = i === 0 ? (w.pen ?? { level: 0, feed: 0 }) : { level: 0, feed: 0 };
      pd.joinedAt = w.createdAt ?? Date.now();
      pd.lastSeen = Date.now();
    });
    w.ownerId = players[0]?.id ?? null;
    w.savedAt = Date.now();
    delete w.animals;
    delete w.pen;
    w.version = 2;
  }
  if (w.version < 3) {
    // peta v3: kebun kavling bergeser ke bawah karena tiap kavling dapat rumah sendiri di atasnya
    const plots: Record<string, Plot> = {};
    for (const [k, pl] of Object.entries(w.plots ?? {})) {
      const [x, y] = k.split(',').map(Number);
      const f = V2_FIELDS.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
      plots[f ? `${x},${y + f.dy}` : k] = pl;
    }
    w.plots = plots;
    // tanaman liar dibuat ulang di area baru, pemain muncul di depan rumahnya masing-masing
    delete w.forage;
    for (const p of Object.values(w.players ?? {})) {
      const d = doorSpawn(p.region);
      p.x = d.x;
      p.y = d.y;
      p.facing = 'down';
    }
    w.version = 3;
  }
  if (w.version < 4) {
    // peta v4: semua kebun kavling sebesar ladang utama dan letaknya pindah; isi kebun & dekorasi halaman ikut digeser
    const plots: Record<string, Plot> = {};
    for (const [k, pl] of Object.entries(w.plots ?? {})) {
      const [x, y] = k.split(',').map(Number);
      const hit = Object.entries(V3_REGIONS).find(([, r]) => x >= r.field.x && y >= r.field.y && x < r.field.x + r.field.w && y < r.field.y + r.field.h);
      const to = hit && REGION_BY_ID[hit[0]];
      if (hit && to) plots[`${x - hit[1].field.x + to.field.x},${y - hit[1].field.y + to.field.y}`] = pl;
      else if (!hit) plots[k] = pl;
    }
    w.plots = plots;
    delete w.forage;
    for (const p of Object.values(w.players ?? {})) {
      const old = V3_REGIONS[p.region];
      const to = REGION_BY_ID[p.region];
      if (old && to && p.house?.yard) {
        const dx = to.yard.x - old.yard.x;
        const dy = to.yard.y - old.yard.y;
        p.house.yard = p.house.yard.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy }));
      }
      // titik tambang & tunggul pohon berubah: dibuat ulang besok/ saat dibuka
      delete p.mine;
      delete p.woods;
      const d = doorSpawn(p.region);
      p.x = d.x;
      p.y = d.y;
      p.facing = 'down';
      if (p.vehicles) p.vehicles.riding = null;
    }
    w.version = 4;
  }
  w.settings = { ...defaultSettings(!!w.isPrivate), ...(w.settings ?? {}) };
  w.log ??= [];
  for (const p of Object.values(w.players)) {
    p.defense ??= {};
    if (!p.pickaxe) {
      // fitur tambang baru: beri beliung level 1
      p.pickaxe = 1;
      if (!p.inventory.some((x) => x?.id === 'pickaxe')) {
        const i = p.inventory.findIndex((x) => !x);
        if (i >= 0) p.inventory[i] = { id: 'pickaxe', qty: 1 };
      }
    }
    p.theft = freshLog(dayKey(w), p.theft);
    if (!p.house) {
      // fitur rumah baru: rumah gubuk + kapak untuk kayu
      p.house = newHouse();
      p.inventory = giveTool(p.inventory, 'axe') as (Slot | null)[];
    }
    if (!p.fishing) {
      // fitur memancing baru: beri joran
      p.fishing = newFishing();
      p.inventory = giveTool(p.inventory, 'rod') as (Slot | null)[];
    }
  }
  w.seed ??= Math.floor(Math.random() * 1e9);
  // tanaman yang sudah matang sebelum fitur masa panen ada: tandai sekarang
  const now = Date.now();
  for (const pl of Object.values(w.plots)) if (pl.crop) markRipe(pl.crop, now);
  return w;
}

/** Posisi bangun / muncul: depan pintu rumah kavling pemain (pixel, bawah-tengah). */
export function doorSpawn(region = 'main'): { x: number; y: number } {
  const d = doorTile(region);
  return { x: d.x * TILE + TILE / 2, y: d.y * TILE + TILE - 1 };
}

/** Kavling kosong pertama. Pembuat room mendapat ladang utama. */
export function freeRegion(w: WorldData, forOwner: boolean): string | null {
  const used = new Set(Object.values(w.players).map((p) => p.region));
  if (forOwner && !used.has('main')) return 'main';
  return REGIONS.find((r) => r.id !== 'main' && !used.has(r.id))?.id ?? null;
}

export function newPlayer(id: string, name: string, skin: number, region: string): PlayerData {
  const g = newGameState();
  const sp = doorSpawn(region);
  const now = Date.now();
  return {
    id,
    name,
    skin,
    region,
    joinedAt: now,
    lastSeen: now,
    x: sp.x + (skin % 3) * 6 - 6,
    y: sp.y,
    facing: 'down',
    inventory: g.inventory,
    selected: 0,
    gold: g.gold,
    energy: g.energy,
    maxEnergy: g.maxEnergy,
    water: g.water,
    shipping: [],
    flags: { tutorial: true },
    friendship: 0,
    talkedToday: false,
    stats: { harvested: 0, earned: 0 },
    animals: [],
    pen: { level: 0, feed: 0 },
    defense: {},
    theft: { day: '', byOwner: {}, lost: 0, lastStealAt: 0 },
    pickaxe: 1,
    fishing: newFishing(),
    house: newHouse(),
  };
}

/** Buat ulang batu urat tiap pemain dan tanaman liar room kalau hari sudah berganti. */
export function ensureDaily(w: WorldData): void {
  for (const p of Object.values(w.players)) {
    const v = view(w, p);
    if (refreshMine(v, Math.random)) p.mine = v.mine;
    if (refreshWood(v)) p.woods = v.woods;
  }
  w.forage = refreshForage({ year: w.year, season: w.season, day: w.day } as GameState, w.forage, Math.random);
}

export function owners(w: WorldData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const p of Object.values(w.players)) o[p.region] = p.name;
  return o;
}

/**
 * Buat GameState "pandangan pemain": ladang dunia dipakai langsung (referensi yang sama),
 * data pribadi (tas, uang, kandang, hewan) diambil dari pemain. Setelah aksi, panggil writeBack.
 */
export function view(w: WorldData, p: PlayerData): GameState {
  return {
    day: w.day,
    season: w.season,
    year: w.year,
    minute: w.minute,
    gold: p.gold,
    energy: p.energy,
    maxEnergy: p.maxEnergy,
    water: p.water,
    inventory: p.inventory,
    selected: p.selected,
    plots: w.plots,
    shipping: p.shipping,
    player: { x: Math.floor(p.x / TILE), y: Math.floor((p.y - 3) / TILE), facing: p.facing },
    flags: p.flags,
    friendship: p.friendship,
    talkedToday: p.talkedToday,
    stats: p.stats,
    animals: p.animals,
    pen: p.pen,
    region: p.region,
    owners: owners(w),
    pickaxe: p.pickaxe,
    mine: p.mine,
    forage: w.forage,
    seed: w.seed,
    fishing: p.fishing,
    dailySold: p.dailySold,
    house: p.house,
    woods: p.woods,
    vehicles: p.vehicles,
    posts: p.posts ?? [],
    machines: p.machines ?? [],
    buffs: p.buffs ?? {},
    toolLv: p.toolLv ?? {},
    xp: p.xp ?? {},
    quests: p.quests,
    ach: p.ach,
    pet: p.pet,
  };
}

export function writeBack(v: GameState, w: WorldData, p: PlayerData): void {
  p.gold = v.gold;
  p.energy = v.energy;
  p.water = v.water;
  p.selected = v.selected;
  p.shipping = v.shipping;
  p.inventory = v.inventory;
  p.flags = v.flags;
  p.friendship = v.friendship;
  p.talkedToday = v.talkedToday;
  p.stats = v.stats;
  p.animals = v.animals;
  p.pen = v.pen;
  p.pickaxe = v.pickaxe ?? p.pickaxe;
  p.mine = v.mine;
  if (v.fishing) p.fishing = v.fishing;
  p.dailySold = v.dailySold;
  if (v.house) p.house = v.house;
  p.maxEnergy = v.maxEnergy;
  p.woods = v.woods;
  if (v.vehicles) p.vehicles = v.vehicles;
  p.posts = v.posts;
  p.machines = v.machines;
  p.buffs = v.buffs;
  p.toolLv = v.toolLv;
  p.xp = v.xp;
  p.quests = v.quests;
  p.ach = v.ach;
  p.pet = v.pet;
  if (v.forage) w.forage = v.forage;
  w.plots = v.plots;
}

/** Data pribadi yang hanya dikirim ke pemain itu sendiri. */
export function privateData(p: PlayerData) {
  return {
    inventory: p.inventory,
    selected: p.selected,
    gold: p.gold,
    energy: p.energy,
    maxEnergy: p.maxEnergy,
    water: p.water,
    flags: p.flags,
    friendship: p.friendship,
    talkedToday: p.talkedToday,
    shipping: p.shipping,
    region: p.region,
    animals: p.animals,
    pen: p.pen,
    defense: p.defense,
    pickaxe: p.pickaxe,
    mine: p.mine,
    fishing: p.fishing,
    dailySold: p.dailySold,
    house: p.house,
    woods: p.woods,
    blocked: p.blocked ?? [],
    vehicles: p.vehicles,
    posts: p.posts ?? [],
    machines: p.machines ?? [],
    buffs: p.buffs ?? {},
    toolLv: p.toolLv ?? {},
    xp: p.xp ?? {},
    quests: p.quests ?? null,
    ach: p.ach ?? null,
    pet: p.pet ?? null,
    pid: pubId(p.id),
  };
}

/** Rumah tiap kavling yang terlihat semua pemain (tingkat, dekorasi halaman, izin kunjungan). */
export function houses(w: WorldData): Record<string, { tier: number; yard: Placed[]; visit: boolean }> {
  const o: Record<string, { tier: number; yard: Placed[]; visit: boolean }> = {};
  for (const p of Object.values(w.players)) o[p.region] = { tier: p.house?.tier ?? 0, yard: p.house?.yard ?? [], visit: !!p.house?.visit };
  return o;
}

export function herds(w: WorldData): Record<string, { animals: AnimalState[]; pen: PenState }> {
  const h: Record<string, { animals: AnimalState[]; pen: PenState }> = {};
  for (const p of Object.values(w.players)) h[p.region] = { animals: p.animals, pen: p.pen };
  return h;
}

/** Data dunia bersama (dikirim ke semua pemain). */
/** Pertahanan tiap kavling (untuk ditampilkan di papan nama). */
export function defenses(w: WorldData): Record<string, Defense> {
  const d: Record<string, Defense> = {};
  for (const p of Object.values(w.players)) d[p.region] = p.defense ?? {};
  return d;
}

export function addLog(w: WorldData, text: string, ids: string[], max: number): LogEntry {
  const e = { at: Date.now(), text, ids };
  w.log.push(e);
  if (w.log.length > max) w.log.splice(0, w.log.length - max);
  return e;
}

export function publicWorld(w: WorldData) {
  return {
    defenses: defenses(w),
    day: w.day,
    season: w.season,
    year: w.year,
    minute: w.minute,
    seed: w.seed,
    plots: w.plots,
    forage: w.forage,
    owners: owners(w),
    herds: herds(w),
    houses: houses(w),
    settings: w.settings,
    ownerRegion: w.ownerId ? (w.players[w.ownerId]?.region ?? null) : null,
  };
}

/** Kosongkan semua petak ladang di kavling tertentu. */
export function clearRegionPlots(w: WorldData, region: string): void {
  const r = REGIONS.find((x) => x.id === region);
  if (!r) return;
  for (const t of regionTiles(r)) delete w.plots[`${t.x},${t.y}`];
}

export interface DayResult {
  seasonChanged: boolean;
  grown: string[];
  earned: Record<string, number>;
  produced: Record<string, number>;
  hungry: Record<string, number>;
  petGift: Record<string, string | null>;
  title: string;
}

/**
 * Akhiri hari untuk seluruh dunia. `fainted` = id pemain yang pingsan (tidak tidur).
 * `lenient` = hari susulan saat room kosong: tanaman tetap diproses, tapi hewan tidak dihukum lagi
 * (kerusakan maksimal setara satu hari).
 */
export function endWorldDay(w: WorldData, fainted: Set<string>, lenient = false): DayResult {
  const earned: Record<string, number> = {};
  const produced: Record<string, number> = {};
  const hungry: Record<string, number> = {};
  const petGift: Record<string, string | null> = {};
  const list = Object.values(w.players);
  for (const p of list) {
    const v = view(w, p);
    earned[p.id] = settleShipping(v);
    // hari susulan (room kosong): peliharaan tidak dielus, tidak ada hadiah
    petGift[p.id] = lenient ? null : petOvernight(v, Math.random);
    writeBack(v, w, p);
  }
  // waktu & musim (pakai pandangan siapa saja; ladangnya sama)
  const tv = list[0] ? view(w, list[0]) : view(w, newPlayer('tmp-tmp-tmp', 'x', 0, 'main'));
  const seasonChanged = advanceDay(tv);
  w.day = tv.day;
  w.season = tv.season;
  w.year = tv.year;
  w.minute = tv.minute;
  const grown = overnight(tv);
  tv.seed = w.seed;
  rainWater(tv); // hujan pagi ini menyiram ladang
  w.plots = tv.plots;
  // masa panen online: tanaman matang menua (kualitas turun / layu), yang baru matang ditandai
  // (hari susulan saat room kosong tidak menuakan tanaman matang: kerusakan maksimal satu hari)
  const now = Date.now();
  if (lenient) {
    for (const pl of Object.values(w.plots)) if (pl.crop) markRipe(pl.crop, now);
  } else for (const k of ripenAll(w.plots, now)) if (!grown.includes(k)) grown.push(k);
  // ternak per pemain
  for (const p of list) {
    if (lenient) {
      for (const a of p.animals) {
        a.fedToday = false;
        a.pettedToday = false;
      }
      produced[p.id] = 0;
      hungry[p.id] = 0;
      continue;
    }
    const v = view(w, p);
    const r = animalsOvernight(v);
    produced[p.id] = r.produced;
    hungry[p.id] = r.hungry;
    writeBack(v, w, p);
  }
  for (const p of list) {
    const door = doorSpawn(p.region);
    p.energy = fainted.has(p.id) ? Math.floor(p.maxEnergy * BALANCE.faintEnergyRatio) : p.maxEnergy;
    p.talkedToday = false;
    if (seasonChanged) for (const k of Object.keys(p.flags)) if (k.endsWith('Season')) delete p.flags[k];
    p.x = door.x;
    p.y = door.y;
    p.facing = 'down';
    if (p.vehicles) p.vehicles.riding = null;
    p.buffs = {};
  }
  ensureDaily(w);
  return {
    seasonChanged,
    produced,
    hungry,
    grown,
    earned,
    petGift,
    title: `${SEASONS[w.season].name}, Hari ${w.day}${w.year > 1 ? ` (Tahun ${w.year})` : ''}`,
  };
}

/** Kejar waktu yang lewat saat room kosong: 1 hari game per 24 jam nyata, maksimal MAX_CATCHUP_DAYS. */
export function catchUp(w: WorldData, now = Date.now()): number {
  const days = Math.min(MAX_CATCHUP_DAYS, Math.floor((now - (w.savedAt || now)) / REAL_MS_PER_CATCHUP_DAY));
  for (let d = 0; d < days; d++) endWorldDay(w, new Set(), d > 0);
  return days;
}
