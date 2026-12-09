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
}

export interface Plot {
  watered: boolean;
  crop: CropState | null;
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
  };
}

export const plotKey = (x: number, y: number) => `${x},${y}`;
