// Memuat data JSON dan membangun database item. Logika game hanya membaca dari sini.
import cropsJson from './crops.json';
import itemsJson from './items.json';
import balanceJson from './balance.json';
import npcJson from './npc.json';
import mapJson from './map.json';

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

export type ItemKind = 'tool' | 'seed' | 'crop';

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
}

export const CROPS: CropDef[] = cropsJson.crops as CropDef[];
export const CROP_BY_ID: Record<string, CropDef> = Object.fromEntries(CROPS.map((c) => [c.id, c]));

export const BALANCE = balanceJson;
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
export interface MapDef {
  width: number;
  height: number;
  ground: string[];
  objects: {
    playerSpawn: Pt;
    house: { x: number; y: number; w: number; h: number; door: Pt };
    shop: { x: number; y: number; w: number; h: number; counter: Pt };
    bin: Pt;
    npc: { id: string; spawn: Pt; route: Pt[] };
  };
}
export const MAP: MapDef = mapJson as MapDef;
