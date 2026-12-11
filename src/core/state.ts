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

export interface FishingState {
  /** Level joran (1-4). */
  rod: number;
  /** Umpan terpasang (id di fishing.json baits), dipakai 1 tiap lempar selama masih ada di tas. */
  bait: string | null;
  /** Pelampung terpasang (tidak habis). */
  bobber: string | null;
  /** Buku koleksi: id ikan -> jumlah tertangkap & ukuran terbesar (cm). */
  book: Record<string, { n: number; max: number }>;
}

export interface Placed {
  id: string; // id furnitur
  x: number;
  y: number;
}

export interface HouseState {
  tier: number;
  /** Furnitur di dalam rumah (koordinat petak ruangan). */
  room: Placed[];
  /** Dekorasi di halaman (koordinat petak dunia, di dalam yard kavling). */
  yard: Placed[];
  chest: (Slot | null)[];
  /** Jumlah upgrade peti yang sudah dibeli. */
  chestLv: number;
  /** Ikan di akuarium (id ikan). */
  aquarium: string[];
  /** Pemain lain boleh berkunjung (lihat saja). */
  visit: boolean;
}

export interface WoodState {
  day: string;
  /** indeks tunggul (map.objects.stumps) -> sisa HP */
  nodes: Record<string, number>;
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
  /** Benih acak untuk cuaca (offline: per save; online: per room). */
  seed?: number;
  fishing?: FishingState;
  /** Jumlah terjual hari ini per item (untuk batas jual harian barang tertentu). */
  dailySold?: { day: string; counts: Record<string, number> };
  house?: HouseState;
  woods?: WoodState;
  vehicles?: VehicleState;
  /** Pos perjalanan cepat yang sudah dibeli. */
  posts?: string[];
  /** Mesin pengolah milik pemain (bagian 5). */
  machines?: MachineState[];
  /** Efek masakan: id -> berlaku sampai menit absolut ini. */
  buffs?: Record<string, number>;
  /** Level alat yang bisa di-upgrade (cangkul, penyiram, kapak). Tidak ada = 1. */
  toolLv?: Record<string, number>;
  /** XP tiap skill. */
  xp?: Record<string, number>;
  quests?: QuestState;
  /** Pencapaian: id yang sudah didapat + penghitung kegiatan. */
  ach?: { done: string[]; c: Record<string, number> };
  pet?: PetState;
}

export interface PetState {
  kind: string;
  name: string;
  color: number;
  love: number;
  /** Hari terakhir dielus (kunci tanggal). */
  pettedDay?: string;
}

export interface Quest {
  type: string;
  n: number;
  progress: number;
  reward: number;
  claimed: boolean;
}

export interface Request {
  item: string;
  n: number;
  reward: number;
  done: boolean;
}

export interface QuestState {
  day: string;
  list: Quest[];
  requests: Request[];
}

export interface MachineState {
  id: string;
  /** Hasil yang sedang dibuat & menit absolut selesai. */
  out: string | null;
  readyAt: number;
}

/** Kendaraan milik pemain. Tidak pernah diletakkan di dunia, jadi tidak bisa dicuri. */
export interface VehicleState {
  owned: Record<string, { color: number }>;
  riding: string | null;
  /** Bak gerobak. */
  cart: (Slot | null)[];
}

export function newVehicles(): VehicleState {
  return { owned: {}, riding: null, cart: [] };
}

export function newHouse(): HouseState {
  return { tier: 0, room: [], yard: [], chest: [], chestLv: 0, aquarium: [], visit: false };
}

export function newFishing(): FishingState {
  return { rod: 1, bait: null, bobber: null, book: {} };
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
    seed: Math.floor(Math.random() * 1e9),
    fishing: newFishing(),
    house: newHouse(),
  };
}

export const plotKey = (x: number, y: number) => `${x},${y}`;
