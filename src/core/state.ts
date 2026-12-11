// Bentuk data yang disimpan (save). Semua sistem membaca/menulis objek ini.
import { BALANCE, MAP } from '../data';

export type Facing = 'down' | 'up' | 'left' | 'right';

export interface Slot {
  id: string;
  qty: number;
}

export interface CropState {
  id: string;
  stage: number; // 0..4 (4 = siap panen)
  daysInStage: number;
  withered: boolean;
  /** Mode online: sisa hasil panen di tanaman matang (bisa berkurang karena dicuri/kualitas turun). */
  left?: number;
  /** Mode online: waktu server (ms) saat tanaman matang, untuk masa panen eksklusif pemilik. */
  ripeAt?: number;
  /** Mode online: berapa malam tanaman matang belum dipanen. */
  ripeDays?: number;
}

export interface Plot {
  watered: boolean;
  crop: CropState | null;
}

export interface MineState {
  /** Kunci hari game saat batu dibuat (tahun-musim-hari). */
  day: string;
  /** indeks titik di map.objects.cave.spots -> batu urat yang tersisa */
  nodes: Record<string, { ore: string; hp: number }>;
}

export interface ForageState {
  day: string;
  /** "x,y" -> id tanaman liar (forage.json) */
  items: Record<string, string>;
}

export interface AnimalState {
  uid: string;
  kind: string; // id di animals.json
  name: string;
  happiness: number;
  fedToday: boolean;
  pettedToday: boolean;
  daysSinceProduce: number;
  /** Produk yang siap diambil (null = belum ada). */
  product: Slot | null;
}

export interface PenState {
  level: number; // indeks di animals.json pen.levels
  feed: number; // isi palung (porsi pakan)
}

export interface GameState {
  day: number; // 1..daysPerSeason
  season: number; // 0..3
  year: number;
  minute: number; // menit sejak 00:00
  gold: number;
  energy: number;
  maxEnergy: number;
  water: number;
  inventory: (Slot | null)[];
  selected: number;
  plots: Record<string, Plot>;
  shipping: Slot[];
  player: { x: number; y: number; facing: Facing };
  flags: Record<string, boolean>;
  friendship: number;
  talkedToday: boolean;
  stats: { harvested: number; earned: number };
  animals: AnimalState[];
  pen: PenState;
  /** Kavling milik pemain ini (default 'main'). Online: diisi server. */
  region?: string;
  /** Nama pemilik tiap kavling (online). */
  owners?: Record<string, string>;
  /** Level beliung (1-4). Tidak ada = 1. */
  pickaxe?: number;
  /** Batu urat di gua (per pemain), dibuat ulang tiap pagi. */
  mine?: MineState;
  /** Tanaman liar di luar ladang (online: bersama satu room). */
  forage?: ForageState;
  /** Mode online: item pertahanan kebun milik pemain ini. */
  defense?: Partial<Record<'scarecrow' | 'fence' | 'dog', boolean>>;
}

export function newGameState(): GameState {
  const size = BALANCE.hotbarSize + BALANCE.bagSize;
  const inventory: (Slot | null)[] = new Array(size).fill(null);
  BALANCE.startInventory.forEach((s, i) => (inventory[i] = { ...s }));
  const sp = MAP.objects.playerSpawn;
  return {
    day: 1,
    season: 0,
    year: 1,
    minute: BALANCE.dayStartMinute,
    gold: BALANCE.startGold,
    energy: BALANCE.maxEnergy,
    maxEnergy: BALANCE.maxEnergy,
    water: 20,
    inventory,
    selected: 0,
    plots: {},
    shipping: [],
    player: { x: sp.x, y: sp.y, facing: 'down' },
    flags: {},
    friendship: 0,
    talkedToday: false,
    stats: { harvested: 0, earned: 0 },
    animals: [],
    pen: { level: 0, feed: 0 },
  };
}

export const plotKey = (x: number, y: number) => `${x},${y}`;
