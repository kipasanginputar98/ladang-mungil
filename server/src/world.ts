// Data dunia bersama (ladang, hewan, waktu) + data per pemain, dan jembatan ke logika game client.
import { BALANCE, MAP, SEASONS } from '../../src/data';
import { newGameState, type AnimalState, type GameState, type PenState, type Plot, type Slot, type Facing } from '../../src/core/state';
import { advanceDay } from '../../src/systems/TimeSystem';
import { overnight } from '../../src/systems/FarmSystem';
import { animalsOvernight } from '../../src/systems/AnimalSystem';
import { settleShipping } from '../../src/systems/EconomySystem';
import { TILE } from '../../src/config';

export interface PlayerData {
  id: string;
  name: string;
  skin: number;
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
}

export interface WorldData {
  version: 1;
  code: string;
  name: string;
  isPrivate: boolean;
  maxClients: number;
  passwordHash: string | null;
  createdAt: number;
  day: number;
  season: number;
  year: number;
  minute: number;
  plots: Record<string, Plot>;
  animals: AnimalState[];
  pen: PenState;
  players: Record<string, PlayerData>;
}

export function newWorld(code: string, name: string, isPrivate: boolean, maxClients: number, passwordHash: string | null): WorldData {
  return {
    version: 1,
    code,
    name,
    isPrivate,
    maxClients,
    passwordHash,
    createdAt: Date.now(),
    day: 1,
    season: 0,
    year: 1,
    minute: BALANCE.dayStartMinute,
    plots: {},
    animals: [],
    pen: { level: 0, feed: 0 },
    players: {},
  };
}

export function doorSpawn(): { x: number; y: number } {
  const d = MAP.objects.house.door;
  return { x: d.x * TILE + TILE / 2, y: (d.y + 1) * TILE + TILE - 1 };
}

export function newPlayer(id: string, name: string, skin: number): PlayerData {
  const g = newGameState();
  const sp = doorSpawn();
  return {
    id,
    name,
    skin,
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
  };
}

/**
 * Buat GameState "pandangan pemain": objek dunia bersama (plots, animals, pen) dipakai langsung
 * (referensi yang sama), data pribadi diambil dari pemain. Setelah aksi, panggil writeBack.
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
    animals: w.animals,
    pen: w.pen,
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
  w.plots = v.plots;
  w.animals = v.animals;
  w.pen = v.pen;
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
  };
}

/** Data dunia bersama (dikirim ke semua pemain). */
export function publicWorld(w: WorldData) {
  return { day: w.day, season: w.season, year: w.year, minute: w.minute, plots: w.plots, animals: w.animals, pen: w.pen };
}

export interface DayResult {
  seasonChanged: boolean;
  produced: number;
  hungry: number;
  grown: string[];
  earned: Record<string, number>;
  title: string;
}

/** Akhiri hari untuk seluruh dunia. `awake` = id pemain yang pingsan (tidak tidur). */
export function endWorldDay(w: WorldData, fainted: Set<string>): DayResult {
  const earned: Record<string, number> = {};
  for (const p of Object.values(w.players)) {
    const v = view(w, p);
    earned[p.id] = settleShipping(v);
    writeBack(v, w, p);
  }
  // waktu & musim
  const any = Object.values(w.players)[0];
  const tv = any ? view(w, any) : view(w, newPlayer('tmp-tmp-tmp', 'x', 0));
  const seasonChanged = advanceDay(tv);
  w.day = tv.day;
  w.season = tv.season;
  w.year = tv.year;
  w.minute = tv.minute;
  const grown = overnight(tv);
  const { produced, hungry } = animalsOvernight(tv);
  w.plots = tv.plots;
  w.pen = tv.pen;
  const door = doorSpawn();
  let i = 0;
  for (const p of Object.values(w.players)) {
    p.energy = fainted.has(p.id) ? Math.floor(p.maxEnergy * BALANCE.faintEnergyRatio) : p.maxEnergy;
    p.talkedToday = false;
    if (seasonChanged) for (const k of Object.keys(p.flags)) if (k.endsWith('Season')) delete p.flags[k];
    p.x = door.x + ((i++ % 3) - 1) * 8;
    p.y = door.y;
    p.facing = 'down';
  }
  return {
    seasonChanged,
    produced,
    hungry,
    grown,
    earned,
    title: `${SEASONS[w.season].name}, Hari ${w.day}${w.year > 1 ? ` (Tahun ${w.year})` : ''}`,
  };
}
