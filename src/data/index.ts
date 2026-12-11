// Memuat data JSON dan membangun database item. Logika game hanya membaca dari sini.
import cropsJson from './crops.json';
import itemsJson from './items.json';
import balanceJson from './balance.json';
import npcJson from './npc.json';
import mapJson from './map.json';
import animalsJson from './animals.json';
import onlineJson from './online.json';
import miningJson from './mining.json';
import forageJson from './forage.json';
import fishJson from './fish.json';
import fishingJson from './fishing.json';
import houseJson from './house.json';
import furnitureJson from './furniture.json';
import recipesJson from './recipes.json';
import vehiclesJson from './vehicles.json';
import craftingJson from './crafting.json';
import progressJson from './progress.json';
import eventsJson from './events.json';
import petsJson from './pets.json';

export type SeasonId = 'semi' | 'panas' | 'gugur' | 'dingin';

export interface CropArt {
  type: 'root' | 'vine' | 'stalk';
  leaf: string;
  fruit: string;
  accent: string;
}

export interface CropDef {
  id: string;
  name: string;
  seasons: SeasonId[];
  growDays: number[];
  regrowDays: number;
  seedPrice: number;
  sellPrice: number;
  art: CropArt;
}

export type ItemKind = 'tool' | 'seed' | 'crop' | 'product' | 'feed' | 'ore' | 'forage' | 'fish' | 'bait' | 'bobber' | 'junk' | 'material' | 'furniture' | 'food' | 'artisan';

export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  kind: ItemKind;
  stackable: boolean;
  /** Harga jual (0 = tidak bisa dijual). */
  sellPrice: number;
  /** Harga beli di kios (0 = tidak dijual di kios). */
  buyPrice: number;
  energy: number;
  capacity?: number;
  cropId?: string;
  /** Tambahan energi kalau dimakan (tanaman liar tertentu). */
  eatEnergy?: number;
}

export interface OreDef {
  id: string;
  name: string;
  sellPrice: number;
  weight: number;
  hp: number;
  level: number;
  drop: [number, number];
  color: string;
  shine: string;
}
export interface PickaxeDef {
  level: number;
  name: string;
  price?: number;
  ore?: string;
  qty?: number;
}
export const MINING = miningJson as unknown as { energyPerHit: number; ores: OreDef[]; pickaxe: PickaxeDef[] };
export const ORE_BY_ID: Record<string, OreDef> = Object.fromEntries(MINING.ores.map((o) => [o.id, o]));

export interface ForageDef {
  id: string;
  name: string;
  sellPrice: number;
  seasons: SeasonId[];
  energy?: number;
  color: string;
  accent: string;
}
export const FORAGE = forageJson as unknown as { perArea: number; items: ForageDef[] };

export type Rarity = 'umum' | 'jarang' | 'langka' | 'legenda';
export type ZoneId = 'danau' | 'sungai' | 'laut' | 'lautdalam';
export type Weather = 'cerah' | 'hujan' | 'badai';
export type TimeSlot = 'pagi' | 'siang' | 'sore' | 'malam';
export interface FishDef {
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  size: [number, number];
  habitat: ZoneId[];
  seasons?: SeasonId[];
  weather?: Weather[];
  time?: TimeSlot[];
  diff: number;
  move: 'tenang' | 'lincah' | 'melesat' | 'tenggelam';
  color: string;
  fin: string;
}
export interface RodDef {
  level: number;
  name: string;
  price?: number;
  ore?: string;
  qty?: number;
  bar: number;
  rare: number;
  energy: number;
}
export interface BaitDef {
  id: string;
  name: string;
  price: number;
  wait: number;
  rare: number;
  legend?: number;
  zones?: ZoneId[];
  desc: string;
}
export interface BobberDef {
  id: string;
  name: string;
  price: number;
  rod: number;
  bar?: number;
  calm?: number;
  treasure?: number;
  desc: string;
}
export const FISH: FishDef[] = fishJson.fish as FishDef[];
export const FISH_BY_ID: Record<string, FishDef> = Object.fromEntries(FISH.map((f) => [f.id, f]));
export const FISHING = fishingJson as unknown as {
  rarityWeight: Record<Rarity, number>;
  rarityName: Record<Rarity, string>;
  dailySellCap: Partial<Record<Rarity, number>>;
  biteMs: [number, number];
  hookWindowMs: number;
  latencyMs: number;
  maxReelMs: number;
  junkChance: number;
  minigame: { start: number; fill: number; drain: number; gravity: number; lift: number };
  rods: RodDef[];
  baits: BaitDef[];
  bobbers: BobberDef[];
  junk: { id: string; name: string; price: number }[];
};

export interface HouseTier {
  tier: number;
  name: string;
  price?: number;
  cost?: Record<string, number>;
  energy: number;
  room: [number, number];
  chest: number;
  aquarium: number;
  unlocks: string[];
}
export const HOUSE = houseJson as unknown as {
  tiers: HouseTier[];
  chestUpgrades: { slots: number; price: number; cost: Record<string, number> }[];
  wood: { energy: number; hp: number; drop: [number, number] };
};
export interface FurnitureDef {
  id: string;
  name: string;
  price: number;
  place: 'in' | 'out' | 'both';
  w: number;
  color: string;
  accent: string;
  floor?: boolean;
}
export const FURNITURE: FurnitureDef[] = furnitureJson.items as FurnitureDef[];
export const FURN_BY_ID: Record<string, FurnitureDef> = Object.fromEntries(FURNITURE.map((f) => [f.id, f]));
export interface RecipeDef {
  id: string;
  name: string;
  need: Record<string, number>;
  energy: number;
  sell: number;
  buff?: { id: BuffId; minutes: number };
}
export type BuffId = 'cepat' | 'hemat' | 'hoki';
export interface MachineRecipe {
  in: Record<string, number>;
  out: string;
  minutes: number;
}
export interface MachineDef {
  id: string;
  name: string;
  cost: Record<string, number>;
  recipes: MachineRecipe[];
}
export interface ToolUpgrade {
  lv: number;
  name: string;
  price: number;
  bar: string;
  qty: number;
  energy?: number;
  capacity?: number;
  power?: number;
}
export const CRAFT = craftingJson as unknown as {
  maxPerMachine: number;
  artisan: { id: string; name: string; price: number; cap: number }[];
  bars: { id: string; name: string }[];
  machines: MachineDef[];
  workbench: { id: string; name: string; out: string; qty: number; need: Record<string, number> }[];
  buffs: Record<BuffId, { name: string; desc: string }>;
  toolUpgrades: Record<string, ToolUpgrade[]>;
};
export type SkillId = 'bertani' | 'memancing' | 'menambang' | 'beternak';
export type QuestType = 'harvest' | 'fish' | 'ore' | 'product' | 'earn' | 'chop';
export const PROGRESS = progressJson as unknown as {
  levels: number[];
  skills: { id: SkillId; name: string; perk5: string; perk10: string }[];
  xp: Record<string, number>;
  quests: {
    perDay: number;
    pool: { type: QuestType; label: string; n: [number, number]; reward: number }[];
    requestsPerDay: number;
    requests: { item: string; n: [number, number] }[];
    requestBonus: number;
    board: { x: number; y: number };
  };
};
export interface WorldEventDef {
  id: string;
  name: string;
  desc: string;
  sell?: Record<string, number>;
  xp?: Record<string, number>;
}
export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  stat: string;
  n: number;
  reward: number;
}
export const EVENTS = eventsJson as unknown as {
  festivalDay: number;
  festivals: Record<string, WorldEventDef>;
  eventChance: number;
  events: WorldEventDef[];
  achievements: AchievementDef[];
};
export interface PetKindDef {
  id: string;
  name: string;
  price: number;
  gifts: string[];
}
export const PETS = petsJson as unknown as {
  kinds: PetKindDef[];
  colors: { name: string; hex: string }[];
  loveMax: number;
  lovePet: number;
  loveDecay: number;
  giftLove: number;
  giftChance: number;
  nameMax: number;
};
export const PET_BY_ID: Record<string, PetKindDef> = Object.fromEntries(PETS.kinds.map((k) => [k.id, k]));
export const MACHINE_BY_ID: Record<string, MachineDef> = Object.fromEntries(CRAFT.machines.map((m) => [m.id, m]));
export const RECIPES = recipesJson as unknown as { cooking: RecipeDef[] };

export interface VehicleDef {
  id: string;
  name: string;
  price: number;
  cost: Record<string, number>;
  speed: number;
  water: boolean;
  storage: number;
  desc: string;
}
export const VEHICLES = vehiclesJson as unknown as {
  vehicles: VehicleDef[];
  colors: { name: string; hex: string }[];
  paintPrice: number;
  posts: { base: number; perTile: number; round: number; free: string[] };
};
export const VEHICLE_BY_ID: Record<string, VehicleDef> = Object.fromEntries(VEHICLES.vehicles.map((v) => [v.id, v]));

export const CROPS: CropDef[] = cropsJson.crops as CropDef[];
export const CROP_BY_ID: Record<string, CropDef> = Object.fromEntries(CROPS.map((c) => [c.id, c]));

export const BALANCE = balanceJson;

export interface AnimalDef {
  id: string;
  name: string;
  price: number;
  produceDays: number;
  product: { id: string; name: string; price: number };
  speed: number;
  art: { type: 'chicken' | 'cow' | 'sheep'; body: string; shade: string; accent: string };
}
export const ANIMALS: AnimalDef[] = animalsJson.animals as AnimalDef[];
export const ANIMAL_BY_ID: Record<string, AnimalDef> = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));
export const FEED = animalsJson.feed;
export const PEN_LEVELS = animalsJson.pen.levels;
export const HAPPY = animalsJson.happiness;
export const SEASONS = balanceJson.seasons as { id: SeasonId; name: string }[];

function buildItems(): Record<string, ItemDef> {
  const db: Record<string, ItemDef> = {};
  for (const t of itemsJson.tools) {
    db[t.id] = {
      id: t.id,
      name: t.name,
      desc: t.desc,
      kind: 'tool',
      stackable: false,
      sellPrice: 0,
      buyPrice: 0,
      energy: t.energy,
      capacity: (t as { capacity?: number }).capacity,
    };
  }
  for (const c of CROPS) {
    const seasonNames = c.seasons.map((s) => SEASONS.find((x) => x.id === s)?.name ?? s).join(', ');
    const total = c.growDays.reduce((a, b) => a + b, 0);
    db[`seed_${c.id}`] = {
      id: `seed_${c.id}`,
      name: `Benih ${c.name}`,
      desc: `Musim: ${seasonNames}. Tumbuh ${total} hari.`,
      kind: 'seed',
      stackable: true,
      sellPrice: Math.floor(c.seedPrice / 2),
      buyPrice: c.seedPrice,
      energy: 0,
      cropId: c.id,
    };
    db[`crop_${c.id}`] = {
      id: `crop_${c.id}`,
      name: c.name,
      desc: `Harga jual ${c.sellPrice}G.`,
      kind: 'crop',
      stackable: true,
      sellPrice: c.sellPrice,
      buyPrice: 0,
      energy: 0,
      cropId: c.id,
    };
  }
  for (const a of ANIMALS) {
    const p = a.product;
    db[p.id] = {
      id: p.id,
      name: p.name,
      desc: `Dari ${a.name.toLowerCase()}. Harga jual ${p.price}G.`,
      kind: 'product',
      stackable: true,
      sellPrice: p.price,
      buyPrice: 0,
      energy: 0,
    };
  }
  for (const o of MINING.ores) {
    db[`ore_${o.id}`] = {
      id: `ore_${o.id}`,
      name: o.name,
      desc: `Dari gua. Harga jual ${o.sellPrice}G.`,
      kind: 'ore',
      stackable: true,
      sellPrice: o.sellPrice,
      buyPrice: 0,
      energy: 0,
    };
  }
  for (const f of FORAGE.items) {
    db[`wild_${f.id}`] = {
      id: `wild_${f.id}`,
      name: f.name,
      desc: f.energy ? `Tanaman liar. Makan untuk +${f.energy} energi. Harga jual ${f.sellPrice}G.` : `Tanaman liar. Harga jual ${f.sellPrice}G.`,
      kind: 'forage',
      stackable: true,
      sellPrice: f.sellPrice,
      buyPrice: 0,
      energy: 0,
      eatEnergy: f.energy,
    };
  }
  for (const f of FISH) {
    db[`fish_${f.id}`] = {
      id: `fish_${f.id}`,
      name: f.name,
      desc: `${FISHING.rarityName[f.rarity]}. ${f.size[0]}-${f.size[1]} cm. Harga jual ${f.price}G.`,
      kind: 'fish',
      stackable: true,
      sellPrice: f.price,
      buyPrice: 0,
      energy: 0,
    };
  }
  for (const b of FISHING.baits) {
    db[`bait_${b.id}`] = { id: `bait_${b.id}`, name: b.name, desc: `${b.desc} Pilih lalu tekan aksi untuk memasang di joran.`, kind: 'bait', stackable: true, sellPrice: 0, buyPrice: b.price, energy: 0 };
  }
  for (const b of FISHING.bobbers) {
    db[`bobber_${b.id}`] = { id: `bobber_${b.id}`, name: b.name, desc: `${b.desc} Butuh joran level ${b.rod}. Pilih lalu tekan aksi untuk memasang.`, kind: 'bobber', stackable: false, sellPrice: 0, buyPrice: b.price, energy: 0 };
  }
  for (const j of FISHING.junk) {
    db[`junk_${j.id}`] = { id: `junk_${j.id}`, name: j.name, desc: 'Tersangkut di kail.', kind: 'junk', stackable: true, sellPrice: j.price, buyPrice: 0, energy: 0 };
  }
  for (const a of CRAFT.artisan)
    db[a.id] = { id: a.id, name: a.name, desc: `Barang olahan mesin. Jual ${a.price}G.`, kind: 'artisan', stackable: true, sellPrice: a.price, buyPrice: 0, energy: 0 };
  for (const b of CRAFT.bars)
    db[b.id] = { id: b.id, name: b.name, desc: 'Hasil tungku lebur. Bahan upgrade alat dan kerajinan.', kind: 'material', stackable: true, sellPrice: 0, buyPrice: 0, energy: 0 };
  db.wood = { id: 'wood', name: 'Kayu', desc: 'Dari tunggul pohon (pakai kapak). Bahan rumah dan peti.', kind: 'material', stackable: true, sellPrice: 2, buyPrice: 0, energy: 0 };
  for (const f of FURNITURE) {
    const where = f.place === 'in' ? 'dalam rumah' : f.place === 'out' ? 'halaman' : 'rumah atau halaman';
    db[`furn_${f.id}`] = { id: `furn_${f.id}`, name: f.name, desc: `Perabot untuk ${where}. Taruh lewat menu rumah > Dekorasi.`, kind: 'furniture', stackable: true, sellPrice: 0, buyPrice: f.price, energy: 0 };
  }
  for (const r of RECIPES.cooking) {
    db[`food_${r.id}`] = { id: `food_${r.id}`, name: r.name, desc: `Masakan. Makan untuk +${r.energy} energi.`, kind: 'food', stackable: true, sellPrice: r.sell, buyPrice: 0, energy: 0, eatEnergy: r.energy };
  }
  db[FEED.id] = {
    id: FEED.id,
    name: FEED.name,
    desc: FEED.desc,
    kind: 'feed',
    stackable: true,
    sellPrice: 0,
    buyPrice: FEED.price,
    energy: 0,
  };
  return db;
}

export const ITEMS = buildItems();

export interface DialogCond {
  ifFlag?: string;
  ifNotFlag?: string;
  ifSeason?: SeasonId;
  ifToday?: boolean;
}
export interface DialogEffects {
  give?: { item: string; qty: number };
  gold?: number;
  setFlag?: string;
  friendship?: number;
}
export interface DialogChoice extends DialogCond {
  text: string;
  next: string;
}
export interface DialogNode {
  text: string;
  effects?: DialogEffects;
  choices: DialogChoice[];
}
export interface NpcDef {
  id: string;
  name: string;
  entry: (DialogCond & { node: string })[];
  nodes: Record<string, DialogNode>;
}
export const NPC: NpcDef = npcJson as unknown as NpcDef;

export interface Pt {
  x: number;
  y: number;
}
export interface PenDef {
  x: number;
  y: number;
  w: number;
  h: number;
  gate: Pt;
  trough: { x: number; y: number; w: number };
  barn?: { x: number; y: number; w: number; h: number };
  roam: { x: number; y: number; w: number; h: number };
}

/** Kavling: ladang + kandang milik satu pemain ('main' = ladang utama; a0..a6 = kavling online). */
export interface HouseRect {
  x: number;
  y: number;
  w: number;
  h: number;
  door: Pt;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface RegionDef {
  id: string;
  field: Rect;
  pen: PenDef;
  label: Pt;
  /** Rumah pemilik kavling, tepat di sebelah kebunnya. */
  house: HouseRect;
  /** Kotak kirim milik kavling. */
  bin: Pt;
  /** Halaman untuk dekorasi. */
  yard: Rect;
}
export interface WaterZone {
  id: 'danau' | 'sungai' | 'laut' | 'lautdalam';
  name: string;
  rects: Rect[];
}
export interface PostDef {
  id: string;
  name: string;
  x: number;
  y: number;
}

export interface MapDef {
  width: number;
  height: number;
  ground: string[];
  objects: {
    playerSpawn: Pt;
    house: { x: number; y: number; w: number; h: number; door: Pt };
    shop: { x: number; y: number; w: number; h: number; counter: Pt };
    bin: Pt;
    pen: PenDef & { barn: { x: number; y: number; w: number; h: number } };
    npc: { id: string; spawn: Pt; route: Pt[] };
    regions: RegionDef[];
    cave: { x: number; y: number; w: number; h: number; label: Pt; spots: Pt[] };
    forage: { id: string; name: string; rects: { x: number; y: number; w: number; h: number }[] }[];
    water: WaterZone[];
    posts: PostDef[];
    stumps: Pt[];
  };
}
export const MAP: MapDef = mapJson as MapDef;
export const REGIONS: RegionDef[] = MAP.objects.regions;
export const REGION_BY_ID: Record<string, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

// ---------- aturan mode online ----------

export interface DefenseDef {
  id: 'scarecrow' | 'fence' | 'dog';
  name: string;
  price: number;
  failChance?: number;
  gardenCap?: number;
  desc: string;
}

export const ONLINE = onlineJson as unknown as {
  yields: Record<string, number>;
  ripe: { qualityDropDays: number; qualityFactor: number; witherDays: number };
  steal: {
    defaultExclusiveMin: number;
    maxExclusiveMin: number;
    cooldownMs: number;
    perThiefPerGardenDaily: number;
    perGardenDaily: number;
    newPlayerImmunityMs: number;
    catchRadiusTiles: number;
    fine: number;
    maxFailChance: number;
  };
  defense: DefenseDef[];
  logSize: number;
};
