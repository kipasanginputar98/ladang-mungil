export const TILE = 16;
export const GAME_TITLE = 'Ladang Mungil';
export const SAVE_VERSION = 4;
export const SAVE_SLOTS = 3;

/** Indeks tile di tileset yang digenerate (lihat art/generate.ts). */
export const T = {
  GRASS: 0,
  GRASS_FLOWER: 1,
  GRASS_TALL: 2,
  PATH: 3,
  FIELD: 4,
  TILLED: 5,
  TILLED_WET: 6,
  WATER: 7,
  FENCE_H: 8,
  FENCE_V: 9,
  CAVE: 10,
  ROCK: 11,
  SAND: 12,
  DEEP: 13,
  PLANK: 14,
} as const;
export const TILE_COUNT = 15;

export const CHAR_TO_TILE: Record<string, number> = {
  '.': T.GRASS,
  ',': T.GRASS_FLOWER,
  '"': T.GRASS_TALL,
  '=': T.PATH,
  D: T.FIELD,
  '~': T.WATER,
  '-': T.FENCE_H,
  '|': T.FENCE_V,
  T: T.GRASS,
  c: T.CAVE,
  R: T.ROCK,
  ':': T.SAND,
  W: T.DEEP,
  b: T.PLANK,
};

export const DEPTH = {
  GROUND: 0,
  SOIL_FX: 5,
  WORLD: 10, // + y untuk sorting
  FX: 100000,
};
