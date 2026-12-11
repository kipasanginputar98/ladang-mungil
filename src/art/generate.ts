// Membuat semua tekstur game lewat kode (tanpa file gambar eksternal).
import Phaser from 'phaser';
import { PixelCanvas, rng, SheetBuilder } from './PixelCanvas';
import { P } from './palette';
import { ANIMALS, CROPS, FISH, FISHING, FORAGE, FURNITURE, MINING, RECIPES, VEHICLES, CRAFT, type FurnitureDef, type AnimalDef, type CropDef, type FishDef, type ForageDef, type OreDef } from '../data';
import { TILE, TILE_COUNT } from '../config';

type Facing = 'down' | 'up' | 'left' | 'right';
export const FACINGS: Facing[] = ['down', 'up', 'left', 'right'];

// ---------- Tile ----------
function speckle(pc: PixelCanvas, seed: number, colors: string[], count: number) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) pc.set(r() * pc.w, r() * pc.h, colors[Math.floor(r() * colors.length)]);
}

function grassTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill(P.grass);
  speckle(pc, seed, [P.grassDark, P.grassDark, P.grassLight], 22);
  return pc;
}

function tileFlowers(): PixelCanvas {
  const pc = grassTile(2);
  const flowers: [number, number, string][] = [
    [3, 4, '#fff6e0'],
    [11, 6, '#f7d04a'],
    [6, 11, '#f39ac0'],
    [13, 13, '#fff6e0'],
  ];
  for (const [x, y, c] of flowers) {
    pc.set(x, y - 1, c).set(x - 1, y, c).set(x + 1, y, c).set(x, y + 1, c).set(x, y, '#f0a830');
  }
  return pc;
}

function tileTall(): PixelCanvas {
  const pc = grassTile(3);
  const blades = [2, 5, 8, 11, 13];
  blades.forEach((x, i) => {
    const h = 3 + (i % 3);
    const by = 9 + (i % 2) * 4;
    for (let j = 0; j < h; j++) pc.set(x + (j > 2 ? 1 : 0), by - j, j === h - 1 ? P.grassLight : P.grassDeep);
  });
  return pc;
}

function tilePath(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill(P.path);
  speckle(pc, 4, [P.pathDark, P.pathDark, P.pathLight], 20);
  const r = rng(44);
  for (let i = 0; i < 3; i++) {
    const x = 2 + r() * 11;
    const y = 2 + r() * 11;
    pc.rect(x, y, 2, 1, P.pathLight).set(x, y + 1, P.pathDark).set(x + 1, y + 1, P.pathDark);
  }
  return pc;
}

function tileField(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill(P.dirt);
  speckle(pc, 5, [P.dirtDark, P.dirtDark, P.grassDark, P.pathDark], 26);
  return pc;
}

function tileTilled(base: string, dark: string, light: string, seed: number): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill(base);
  for (let y = 2; y < TILE; y += 4) {
    for (let x = 1; x < TILE - 1; x++) {
      pc.set(x, y, dark);
      pc.set(x, y + 1, light);
    }
  }
  speckle(pc, seed, [dark], 6);
  // tepi agar petak terlihat
  for (let i = 0; i < TILE; i++) {
    pc.set(i, 0, dark).set(i, TILE - 1, dark).set(0, i, dark).set(TILE - 1, i, dark);
  }
  return pc;
}

function tileWater(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill(P.water);
  speckle(pc, 7, [P.waterDark], 10);
  const waves: [number, number][] = [
    [2, 3],
    [9, 6],
    [4, 11],
    [11, 13],
  ];
  for (const [x, y] of waves) pc.rect(x, y, 3, 1, P.waterLight).set(x + 3, y + 1, P.waterLight);
  return pc;
}

function tileFence(vertical: boolean): PixelCanvas {
  const pc = grassTile(8 + (vertical ? 1 : 0));
  if (!vertical) {
    pc.rect(0, 5, 16, 2, P.wood).rect(0, 7, 16, 1, P.woodDark);
    pc.rect(0, 10, 16, 2, P.wood).rect(0, 12, 16, 1, P.woodDark);
    pc.rect(6, 2, 4, 12, P.woodLight).rect(9, 2, 1, 12, P.woodDark).rect(6, 14, 4, 1, P.outline);
    pc.rect(6, 2, 4, 1, P.cream);
  } else {
    pc.rect(6, 0, 4, 16, P.wood).rect(9, 0, 1, 16, P.woodDark).rect(6, 0, 1, 16, P.woodLight);
    pc.rect(5, 3, 6, 2, P.woodLight).rect(5, 5, 6, 1, P.woodDark);
    pc.rect(5, 11, 6, 2, P.woodLight).rect(5, 13, 6, 1, P.woodDark);
  }
  return pc;
}

function tileCave(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill('#4a4250');
  speckle(pc, 21, ['#3c3442', '#3c3442', '#5a5262'], 24);
  return pc;
}

function tileRock(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill('#2c2532');
  pc.rect(1, 2, 7, 6, '#5d5468').rect(1, 2, 7, 1, '#7a7086').rect(9, 1, 6, 5, '#544b5e').rect(9, 1, 6, 1, '#71687c');
  pc.rect(3, 9, 9, 6, '#5d5468').rect(3, 9, 9, 1, '#7a7086').rect(12, 8, 3, 7, '#4c4456');
  speckle(pc, 22, ['#2c2532'], 8);
  return pc;
}

function tileSand(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill('#e8d49a');
  speckle(pc, 31, ['#d6be82', '#d6be82', '#f4e6b8', '#c9ad70'], 26);
  return pc;
}

function tileDeep(): PixelCanvas {
  const pc = new PixelCanvas(TILE, TILE).fill('#2a5d9a');
  speckle(pc, 32, ['#234f86', '#234f86'], 14);
  const waves: [number, number][] = [
    [3, 4],
    [10, 9],
    [5, 13],
  ];
  for (const [x, y] of waves) pc.rect(x, y, 3, 1, '#4a7fbc').set(x + 3, y + 1, '#4a7fbc');
  return pc;
}

function tilePlank(): PixelCanvas {
  const pc = tileWater();
  for (let y = 0; y < TILE; y += 4) {
    pc.rect(0, y, 16, 3, P.woodLight).rect(0, y + 3, 16, 1, P.woodDark);
    pc.set((y * 5) % 13 + 1, y + 1, P.woodDark);
  }
  pc.rect(0, 0, 1, 16, P.woodDark).rect(15, 0, 1, 16, P.woodDark);
  return pc;
}

function makeTiles(): HTMLCanvasElement {
  const tiles = [
    grassTile(1),
    tileFlowers(),
    tileTall(),
    tilePath(),
    tileField(),
    tileTilled(P.tilled, P.tilledDark, P.tilledLight, 6),
    tileTilled(P.wet, P.wetDark, P.wetLight, 6),
    tileWater(),
    tileFence(false),
    tileFence(true),
    tileCave(),
    tileRock(),
    tileSand(),
    tileDeep(),
    tilePlank(),
  ];
  const canvas = document.createElement('canvas');
  canvas.width = TILE * TILE_COUNT;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  tiles.forEach((t, i) => t.drawTo(ctx, i * TILE, 0));
  return canvas;
}

// ---------- Karakter ----------
interface CharPalette {
  hat: string | null;
  hatDark: string;
  hair: string;
  shirt: string;
  shirtDark: string;
  pants: string;
  shoes: string;
  beard?: string;
}

function character(pal: CharPalette, facing: Facing, frame: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  const step = frame === 0 ? 0 : frame === 1 ? 1 : -1;
  const bob = frame === 0 ? 0 : 1;
  const oy = 1 - bob + 1; // badan sedikit naik turun saat jalan

  // kaki
  const legY = 11 + oy;
  const lUp = step === 1 ? 1 : 0;
  const rUp = step === -1 ? 1 : 0;
  if (facing === 'left' || facing === 'right') {
    const fwd = facing === 'right' ? 1 : -1;
    pc.rect(6 + (step !== 0 ? fwd : 0), legY, 2, 3 - lUp, pal.pants).set(6 + (step !== 0 ? fwd : 0), legY + 2 - lUp, pal.shoes);
    pc.rect(8 - (step !== 0 ? fwd : 0), legY, 2, 3 - rUp, pal.pants).set(9 - (step !== 0 ? fwd : 0), legY + 2 - rUp, pal.shoes);
  } else {
    pc.rect(5, legY, 2, 3 - lUp, pal.pants).rect(5, legY + 2 - lUp, 2, 1, pal.shoes);
    pc.rect(9, legY, 2, 3 - rUp, pal.pants).rect(9, legY + 2 - rUp, 2, 1, pal.shoes);
    pc.rect(7, legY, 2, 1, pal.pants);
  }

  // badan
  const bodyY = 7 + oy;
  pc.rect(4, bodyY, 8, 4, pal.shirt).rect(4, bodyY + 3, 8, 1, pal.shirtDark);
  // lengan berayun
  const armSwing = facing === 'down' || facing === 'up' ? step : 0;
  if (facing === 'left' || facing === 'right') {
    const ax = facing === 'right' ? 7 + step : 7 - step;
    pc.rect(ax, bodyY + 1, 2, 3, pal.shirtDark).set(ax, bodyY + 3, P.skin).set(ax + 1, bodyY + 3, P.skin);
  } else {
    pc.rect(3, bodyY + armSwing, 1, 3, pal.shirtDark).set(3, bodyY + 3 + armSwing, P.skin);
    pc.rect(12, bodyY - armSwing, 1, 3, pal.shirtDark).set(12, bodyY + 3 - armSwing, P.skin);
  }

  // kepala
  const headY = 2 + oy;
  pc.rect(5, headY, 6, 5, P.skin).rect(5, headY + 4, 6, 1, P.skinDark);
  if (facing === 'down') {
    pc.set(6, headY + 2, P.outline).set(9, headY + 2, P.outline);
    pc.rect(5, headY, 6, 1, pal.hair);
    if (pal.beard) pc.rect(6, headY + 3, 4, 2, pal.beard).set(7, headY + 3, P.skin).set(8, headY + 3, P.skin);
    else pc.set(7, headY + 3, P.skinDark).set(8, headY + 3, P.skinDark);
  } else if (facing === 'up') {
    pc.rect(5, headY, 6, 4, pal.hair);
  } else {
    const back = facing === 'right' ? 5 : 9;
    const eye = facing === 'right' ? 9 : 6;
    pc.rect(5, headY, 6, 1, pal.hair).rect(back, headY, 2, 4, pal.hair);
    pc.set(eye, headY + 2, P.outline);
    if (pal.beard) pc.rect(facing === 'right' ? 8 : 6, headY + 3, 3, 2, pal.beard);
  }

  // topi
  if (pal.hat) {
    pc.rect(3, headY, 10, 1, pal.hatDark);
    pc.rect(5, headY - 2, 6, 2, pal.hat).rect(5, headY - 1, 6, 1, pal.hatDark);
    pc.rect(6, headY - 2, 4, 1, pal.hat);
  } else {
    pc.rect(5, headY - 1, 6, 1, pal.hair);
  }

  pc.outline(P.outline);
  return pc;
}

const PLAYER_PAL: CharPalette = {
  hat: '#e8c25a',
  hatDark: '#b8913a',
  hair: '#6b3f22',
  shirt: '#4f8fd6',
  shirtDark: '#3a6ead',
  pants: '#5a4a7a',
  shoes: '#3a2a20',
};
// Variasi warna untuk pemain lain di mode online (skin 1..3; skin 0 = PLAYER_PAL)
const SKIN_PALS: CharPalette[] = [
  { ...PLAYER_PAL, hat: '#e86a5a', hatDark: '#b4473b', shirt: '#f0e6d2', shirtDark: '#c9bfa8', hair: '#2a1d16' },
  { ...PLAYER_PAL, hat: '#7fcf6a', hatDark: '#5a9e48', shirt: '#d65fa0', shirtDark: '#a8437b', hair: '#d9a441' },
  { ...PLAYER_PAL, hat: null, shirt: '#f2a23a', shirtDark: '#c47d22', hair: '#1c1c2a', pants: '#3a5a7a' },
];
export const SKIN_COUNT = SKIN_PALS.length + 1;
/** Awalan nama frame karakter untuk skin tertentu. */
export const skinPrefix = (skin: number) => (skin > 0 && skin < SKIN_COUNT ? `player${skin}` : 'player');

const NPC_PAL: CharPalette = {
  hat: null,
  hatDark: '#000',
  hair: '#c9c4bc',
  shirt: '#5e8f4a',
  shirtDark: '#466e37',
  pants: '#7a5a3a',
  shoes: '#3a2a20',
  beard: '#e2ddd4',
};

// ---------- Objek dunia ----------
function tree(): PixelCanvas {
  const pc = new PixelCanvas(28, 36);
  pc.rect(11, 22, 6, 13, P.trunk).rect(15, 22, 2, 13, P.trunkDark).rect(10, 33, 8, 2, P.trunk);
  pc.disc(14, 12, 11, P.leaf).disc(7, 17, 6.5, P.leaf).disc(21, 17, 6.5, P.leaf);
  // bayangan bawah tajuk
  for (let x = 0; x < 28; x++)
    for (let y = 15; y < 26; y++) if (pc.get(x, y) === P.leaf && (x + y) % 2 === 0) pc.set(x, y, P.leafDark);
  pc.disc(10, 8, 4, P.leafLight).disc(15, 6, 2.5, P.leafLight);
  const r = rng(9);
  for (let i = 0; i < 18; i++) {
    const x = Math.floor(r() * 28);
    const y = Math.floor(r() * 24);
    if (pc.get(x, y) === P.leaf) pc.set(x, y, i % 2 ? P.leafLight : P.leafDark);
  }
  pc.outline(P.outlineSoft);
  return pc;
}

const HOUSE_STYLE = [
  { wall: '#b08a5a', wallDark: '#8a6a40', roof: '#d8b860', roofDark: '#a88a3c', roofLight: '#f0d888', chimney: false, H: 58, floors: 1 },
  { wall: P.wall, wallDark: P.wallDark, roof: P.roof, roofDark: P.roofDark, roofLight: P.roofLight, chimney: true, H: 64, floors: 1 },
  { wall: '#a8a8b4', wallDark: '#7a7a88', roof: '#4a6aa8', roofDark: '#344c80', roofLight: '#6a8ac8', chimney: true, H: 68, floors: 1 },
  { wall: '#e8dcc8', wallDark: '#b8a890', roof: '#3f8a52', roofDark: '#2c6a3c', roofLight: '#5aaa6c', chimney: true, H: 84, floors: 2 },
];
function house(tier = 1): PixelCanvas {
  const st = HOUSE_STYLE[tier] ?? HOUSE_STYLE[1];
  const W = 64;
  const H = st.H;
  const pc = new PixelCanvas(W, H);
  const wallTop = H - 36 - (st.floors - 1) * 18;
  // dinding
  pc.rect(2, wallTop, W - 4, H - wallTop, st.wall);
  if (tier === 2) {
    for (let y = wallTop + 2; y < H; y += 5) for (let x = 2 + ((y / 5) % 2 ? 0 : 4); x < W - 2; x += 8) pc.rect(x, y, 1, 4, st.wallDark).rect(x, y + 4, 8, 1, st.wallDark);
  } else for (let y = wallTop + 3; y < H; y += 4) pc.rect(2, y, W - 4, 1, st.wallDark);
  pc.rect(2, wallTop, 2, H - wallTop, st.wallDark).rect(W - 4, wallTop, 2, H - wallTop, st.wallDark);
  // atap
  for (let y = 0; y < wallTop + 2; y++) {
    const inset = Math.max(0, 12 - Math.floor(y / 2));
    pc.rect(inset, y + 2, W - inset * 2, 1, y % 4 === 3 ? st.roofDark : st.roof);
  }
  pc.rect(0, wallTop, W, 2, st.roofDark);
  for (let y = 4; y < wallTop; y += 4) for (let x = (y / 4) % 2 ? 3 : 7; x < W; x += 8) pc.set(x, y + 2, st.roofLight);
  if (st.chimney) pc.rect(46, 0, 7, 10, '#9b8f86').rect(46, 0, 7, 2, '#6f655e').rect(51, 2, 2, 8, '#7d726b');
  // pintu (kolom tile ke-3, x 32..47)
  pc.rect(34, H - 20, 12, 20, P.woodDark).rect(35, H - 19, 10, 19, P.wood);
  pc.rect(39, H - 19, 2, 19, P.woodDark).set(43, H - 9, P.gold).set(43, H - 8, P.gold);
  pc.rect(33, H - 22, 14, 2, P.woodDark);
  // jendela
  const win = (x: number, y: number) => {
    pc.rect(x, y, 16, 12, P.cream).rect(x + 2, y + 2, 12, 8, P.glass).rect(x + 7, y + 2, 2, 8, P.cream).rect(x + 2, y + 5, 12, 1, P.cream);
    pc.rect(x + 2, y + 2, 4, 2, P.white);
  };
  if (tier === 0) pc.rect(10, H - 26, 12, 9, P.woodDark).rect(12, H - 24, 8, 5, P.glass);
  else {
    win(8, H - 28);
    pc.rect(7, H - 16, 18, 2, P.woodDark);
    pc.rect(9, H - 14, 14, 3, P.roofDark).set(11, H - 15, '#f39ac0').set(15, H - 15, '#f7d04a').set(19, H - 15, '#f39ac0');
  }
  if (st.floors > 1) {
    win(8, wallTop + 4);
    win(40, wallTop + 4);
    pc.rect(2, wallTop + 18, W - 4, 2, st.wallDark);
  }
  pc.outline(P.outline);
  return pc;
}

function shop(): PixelCanvas {
  const pc = new PixelCanvas(48, 48);
  // tiang
  pc.rect(3, 16, 3, 30, P.woodDark).rect(42, 16, 3, 30, P.woodDark);
  // dinding belakang
  pc.rect(5, 18, 38, 14, P.woodDark);
  for (let x = 7; x < 42; x += 5) pc.rect(x, 18, 1, 14, P.trunkDark);
  // rak isi barang
  const goods = ['#e2483b', '#f5c542', '#f2ecf0', '#e2483b', '#7cb342', '#f5c542', '#d9577a'];
  goods.forEach((c, i) => pc.disc(9 + i * 5, 24, 2, c));
  // konter
  pc.rect(2, 32, 44, 14, P.wood).rect(2, 32, 44, 2, P.woodLight).rect(2, 44, 44, 2, P.woodDark);
  for (let x = 2; x < 46; x += 6) pc.rect(x, 34, 1, 10, P.woodDark);
  // atap tenda bergaris
  for (let x = 0; x < 48; x++) {
    const stripe = Math.floor(x / 6) % 2 === 0 ? '#e9e2d0' : '#d0544a';
    pc.rect(x, 4, 1, 12, stripe);
    const scallop = (x % 6 === 2 || x % 6 === 3) ? 2 : 1;
    pc.rect(x, 16, 1, scallop, stripe);
  }
  pc.rect(0, 3, 48, 1, '#8c3430');
  // papan nama
  pc.rect(14, 0, 20, 6, P.cream).rect(14, 5, 20, 1, P.wallDark);
  pc.rect(17, 2, 3, 2, '#7cb342').rect(22, 2, 3, 2, '#e2483b').rect(27, 2, 3, 2, '#f5c542');
  pc.outline(P.outline);
  return pc;
}

function shippingBin(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(1, 6, 14, 9, P.wood).rect(1, 6, 14, 1, P.woodLight);
  for (let y = 9; y < 15; y += 3) pc.rect(1, y, 14, 1, P.woodDark);
  pc.rect(0, 3, 16, 3, P.woodLight).rect(0, 5, 16, 1, P.woodDark);
  pc.rect(6, 4, 4, 3, '#cfcfd6').rect(7, 5, 2, 1, '#8c8c96');
  pc.outline(P.outline);
  return pc;
}

// ---------- Tanaman ----------
function cropFrame(c: CropDef, stage: number): PixelCanvas {
  const pc = new PixelCanvas(16, 32);
  const { leaf, fruit, accent } = c.art;
  const ground = 29;
  const leafDark = P.leafDark;
  if (stage === 0) {
    pc.rect(5, ground - 1, 6, 2, P.tilledDark).set(6, ground - 2, '#e8d9a8').set(9, ground - 2, '#e8d9a8');
    return pc;
  }
  if (stage === 1) {
    pc.rect(7, ground - 4, 1, 4, leafDark);
    pc.rect(4, ground - 6, 3, 2, leaf).rect(8, ground - 7, 3, 2, leaf);
    pc.outline(P.outlineSoft);
    return pc;
  }
  if (c.art.type === 'root') {
    const h = stage === 2 ? 6 : stage === 3 ? 9 : 10;
    for (let i = 0; i < 5; i++) {
      const x = 3 + i * 2 + (i > 2 ? 1 : 0);
      const lh = h - Math.abs(2 - i) * 2;
      pc.rect(x, ground - lh, 2, lh, i % 2 ? leaf : leafDark);
    }
    if (stage >= 3) pc.rect(5, ground - 1, 6, 2, fruit);
    if (stage === 4) pc.rect(5, ground - 3, 6, 3, fruit).rect(5, ground - 3, 6, 1, accent).rect(6, ground, 4, 1, fruit);
  } else if (c.art.type === 'vine') {
    const h = stage === 2 ? 10 : 16;
    pc.rect(7, ground - h - 2, 2, h + 2, P.trunk);
    for (let y = ground - h; y < ground; y += 3) {
      pc.rect(4, y, 3, 2, leaf).rect(9, y + 1, 3, 2, leafDark);
    }
    if (stage === 3) {
      pc.set(5, ground - h + 2, '#f7d04a').set(11, ground - h + 6, '#f7d04a').set(4, ground - 4, '#f7d04a');
    }
    if (stage === 4) {
      for (const [x, y] of [[4, ground - h + 3], [10, ground - h + 6], [4, ground - 6], [10, ground - 3]] as const) {
        pc.disc(x + 1, y + 1, 1.8, fruit).set(x, y, accent);
      }
    }
  } else {
    const h = stage === 2 ? 12 : stage === 3 ? 22 : 25;
    pc.rect(7, ground - h, 2, h, leafDark);
    for (let y = ground - h + 3; y < ground - 1; y += 4) {
      const left = (y / 4) % 2 < 1;
      if (left) pc.rect(3, y, 4, 1, leaf).set(2, y - 1, leaf);
      else pc.rect(9, y, 4, 1, leaf).set(13, y - 1, leaf);
    }
    if (stage >= 3) pc.rect(6, ground - h - 2, 4, 2, accent).set(5, ground - h - 3, accent).set(10, ground - h - 3, accent);
    if (stage === 4) {
      pc.rect(9, ground - 14, 3, 6, fruit).rect(9, ground - 14, 1, 6, accent).rect(10, ground - 8, 2, 2, leaf);
      pc.rect(4, ground - 19, 3, 6, fruit).rect(6, ground - 19, 1, 6, accent).rect(4, ground - 13, 2, 2, leaf);
    }
  }
  pc.outline(P.outlineSoft);
  return pc;
}

function witheredFrame(): PixelCanvas {
  const pc = new PixelCanvas(16, 32);
  pc.rect(7, 22, 2, 7, '#8a6a3a').rect(3, 23, 4, 1, '#a07c45').rect(9, 25, 4, 1, '#a07c45').set(2, 24, '#a07c45');
  pc.outline(P.outlineSoft);
  return pc;
}


// ---------- Ternak ----------
function animalFrame(a: AnimalDef, frame: number): PixelCanvas {
  const { body, shade, accent } = a.art;
  const step = frame === 1 ? 1 : 0;
  if (a.art.type === 'chicken') {
    const pc = new PixelCanvas(14, 14);
    const by = 4 + (frame === 1 ? 1 : 0);
    pc.rect(3, by + 2, 8, 5, body).rect(2, by + 3, 1, 3, body).rect(4, by + 6, 6, 1, shade);
    pc.rect(1, by + 2, 2, 2, body); // ekor
    pc.rect(8, by - 1, 4, 4, body).set(10, by, P.outline); // kepala
    pc.rect(12, by + 1, 2, 1, '#f2a33a'); // paruh
    pc.rect(9, by - 2, 2, 1, accent).set(11, by + 2, accent);
    pc.rect(5, by + 3, 3, 2, shade);
    pc.set(6 - step, 12, '#f2a33a').set(6 - step, 13, '#f2a33a').set(8 + step, 12, '#f2a33a').set(8 + step, 13, '#f2a33a');
    pc.outline(P.outline);
    return pc;
  }
  if (a.art.type === 'sheep') {
    const pc = new PixelCanvas(20, 16);
    for (const [x, y, r] of [[6, 7, 3.5], [10, 6, 4], [14, 7, 3.5], [8, 9, 3.5], [12, 9, 3.5]] as const) pc.disc(x, y, r, body);
    for (const [x, y] of [[7, 5], [11, 4], [14, 6], [9, 9]] as const) pc.set(x, y, '#ffffff');
    for (const [x, y] of [[5, 10], [12, 11], [15, 9]] as const) pc.set(x, y, shade);
    pc.rect(15, 4, 4, 5, accent).set(18, 5, '#ffffff').rect(14, 4, 2, 2, body); // kepala
    const lx = [6, 9, 12, 14];
    lx.forEach((x, i) => pc.rect(x + (i % 2 === 0 ? step : -step), 12, 1, 3, accent));
    pc.outline(P.outline);
    return pc;
  }
  // sapi
  const pc = new PixelCanvas(24, 18);
  pc.rect(3, 5, 15, 8, body).rect(2, 6, 1, 4, body);
  pc.rect(5, 6, 4, 3, shade).rect(11, 9, 4, 3, shade).rect(14, 5, 3, 2, shade);
  pc.rect(17, 3, 5, 6, body).rect(18, 3, 2, 2, shade).set(20, 5, P.outline);
  pc.rect(20, 7, 3, 3, accent).set(21, 8, '#b06070');
  pc.set(18, 2, '#e8dcc0').set(21, 2, '#e8dcc0');
  pc.rect(9, 13, 3, 1, accent); // ambing
  pc.rect(1, 6, 1, 5, shade); // ekor
  const lx = [4, 7, 13, 16];
  lx.forEach((x, i) => pc.rect(x + (i % 2 === 0 ? step : -step), 13, 2, 4, i % 2 ? body : shade).set(x + (i % 2 === 0 ? step : -step), 16, P.outline));
  pc.outline(P.outline);
  return pc;
}

/** Peliharaan menghadap kanan, warna terang supaya bisa diwarnai (tint). */
function petFrame(kind: string, frame: number): PixelCanvas {
  const pc = new PixelCanvas(14, 12);
  const b = '#f4efe6';
  const sh = '#d6cdbf';
  const st = frame === 1 ? 1 : 0;
  if (kind === 'kelinci') {
    const by = 5 - st;
    pc.disc(6, by + 3, 3.5, b).rect(3, by + 4, 7, 2, b).set(2, by + 4, '#ffffff');
    pc.disc(10, by + 1, 2.5, b).rect(9, by - 4, 1, 4, b).rect(11, by - 4, 1, 4, b).set(9, by - 3, '#f0b0c0').set(11, by - 3, '#f0b0c0');
    pc.set(11, by + 1, P.outline).set(12, by + 2, '#e07080');
    pc.rect(4 + st, 10, 2, 1, sh).rect(8 - st, 10, 2, 1, sh);
  } else {
    const dog = kind === 'anjing';
    pc.rect(3, 5, 7, 4, b).rect(4, 8, 5, 1, sh);
    pc.rect(9, 2, 4, 4, b).set(11, 3, P.outline).set(13, 4, P.outline);
    if (dog) pc.rect(9, 2, 2, 3, sh).rect(12, 5, 2, 1, b);
    else pc.set(9, 1, b).set(12, 1, b).set(9, 0, sh).set(12, 0, sh);
    // ekor
    if (dog) pc.set(2, 4 - st, b).set(1, 3 - st, b);
    else pc.set(2, 5, b).set(1, 4, b).set(1, 3 - st, b).set(2, 2 - st, b);
    const lx = [3, 5, 7, 9];
    lx.forEach((x, i) => pc.rect(x + (i % 2 === 0 ? st : -st), 9, 1, 2, i % 2 ? b : sh));
  }
  pc.outline(P.outline);
  return pc;
}

function iconProduct(a: AnimalDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  if (a.art.type === 'chicken') {
    pc.disc(8, 9, 4.5, '#f6ead0').rect(6, 4, 4, 2, '#f6ead0').set(6, 7, '#ffffff').set(6, 8, '#ffffff').rect(5, 12, 6, 1, '#d8c7a0');
  } else if (a.art.type === 'cow') {
    pc.rect(5, 6, 6, 8, '#ffffff').rect(6, 3, 4, 3, '#ffffff').rect(6, 2, 4, 1, '#5aa7d6').rect(5, 9, 6, 2, '#5aa7d6').rect(6, 7, 1, 6, '#e6eef5');
  } else {
    pc.disc(8, 9, 5, a.art.body).disc(6, 7, 2, '#ffffff');
    for (let i = 0; i < 4; i++) pc.set(5 + i * 2, 12 - (i % 2), a.art.shade);
    pc.rect(12, 12, 3, 1, a.art.shade);
  }
  pc.outline(P.outline);
  return pc;
}

function iconFeed(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(3, 5, 10, 9, '#c9a65a').rect(3, 5, 10, 1, '#e8cf86').rect(3, 13, 10, 1, '#9b7a3a');
  pc.rect(4, 2, 8, 3, '#e8cf86');
  for (let x = 4; x < 12; x += 2) pc.set(x, 1, '#d9bd6e').set(x + 1, 3, '#b8963f');
  pc.rect(7, 7, 2, 4, '#7cb342');
  pc.outline(P.outline);
  return pc;
}

function trough(full: boolean): PixelCanvas {
  const pc = new PixelCanvas(32, 14);
  pc.rect(1, 4, 30, 8, P.woodDark).rect(2, 5, 28, 5, full ? '#d9bd6e' : P.trunkDark);
  if (full) for (let x = 3; x < 29; x += 3) pc.set(x, 4, '#e8cf86').set(x + 1, 5, '#b8963f');
  pc.rect(1, 10, 30, 2, P.wood).rect(2, 12, 2, 2, P.woodDark).rect(28, 12, 2, 2, P.woodDark);
  pc.outline(P.outline);
  return pc;
}

function barn(): PixelCanvas {
  const pc = new PixelCanvas(48, 44);
  const red = '#b5473f';
  const redDark = '#8c3430';
  pc.rect(3, 18, 42, 26, red);
  for (let x = 5; x < 44; x += 4) pc.rect(x, 18, 1, 26, redDark);
  for (let y = 0; y < 18; y++) {
    const inset = Math.max(0, 18 - y) + 1;
    pc.rect(inset, y + 2, 48 - inset * 2, 1, y % 3 === 0 ? '#6e5a50' : '#857066');
  }
  pc.rect(1, 18, 46, 2, '#5a4840');
  pc.rect(17, 26, 14, 18, P.cream).rect(19, 28, 10, 16, redDark).rect(19, 28, 10, 1, P.cream);
  for (let i = 0; i < 10; i++) pc.set(19 + i, 28 + Math.floor(i * 1.6), P.cream).set(28 - i, 28 + Math.floor(i * 1.6), P.cream);
  pc.rect(20, 8, 8, 6, P.cream).rect(21, 9, 6, 4, '#3a2a28');
  pc.outline(P.outline);
  return pc;
}

// ---------- Ikon item ----------
function iconHoe(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  for (let i = 0; i < 10; i++) pc.set(4 + i, 13 - i, P.woodLight).set(5 + i, 13 - i, P.woodDark);
  pc.rect(9, 2, 5, 3, '#aeb4c0').rect(12, 2, 2, 5, '#aeb4c0').rect(9, 2, 5, 1, '#e6e9ef').rect(13, 5, 1, 2, '#7a808c');
  pc.outline(P.outline);
  return pc;
}
function iconCan(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(3, 6, 8, 7, '#5aa7d6').rect(3, 6, 8, 1, '#9fd3ef').rect(3, 12, 8, 1, '#3a7aa6');
  pc.rect(10, 8, 2, 2, '#5aa7d6').rect(12, 6, 1, 3, '#5aa7d6').rect(13, 5, 2, 2, '#9fd3ef');
  pc.rect(4, 3, 6, 1, '#3a7aa6').set(4, 4, '#3a7aa6').set(9, 4, '#3a7aa6').set(4, 5, '#3a7aa6').set(9, 5, '#3a7aa6');
  pc.outline(P.outline);
  return pc;
}
function iconBasket(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(2, 7, 12, 7, P.woodLight);
  for (let y = 8; y < 14; y += 2) for (let x = 2 + ((y / 2) % 2); x < 14; x += 2) pc.set(x, y, P.wood);
  pc.rect(2, 7, 12, 1, P.woodDark);
  pc.disc(5.5, 6, 2, '#e2483b').disc(9.5, 6, 2, '#f5c542');
  for (let x = 4; x < 12; x++) pc.set(x, x < 8 ? 7 - (x - 3) : 7 - (12 - x), P.woodDark);
  pc.outline(P.outline);
  return pc;
}
function iconSeed(c: CropDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(4, 4, 8, 10, '#e2cfa0').rect(4, 4, 8, 1, '#c9b07a').rect(5, 2, 6, 2, '#c9b07a');
  pc.rect(5, 7, 6, 5, P.cream).disc(8, 9.5, 2, c.art.fruit).set(8, 7, c.art.leaf).set(9, 7, c.art.leaf);
  pc.rect(4, 13, 8, 1, '#b39a66');
  pc.outline(P.outline);
  return pc;
}
function iconCrop(c: CropDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  const { leaf, fruit, accent } = c.art;
  if (c.art.type === 'root') {
    pc.disc(8, 10, 4, fruit).rect(7, 13, 2, 2, fruit).set(8, 15, fruit);
    pc.rect(5, 7, 6, 2, accent);
    pc.rect(6, 2, 1, 5, leaf).rect(8, 1, 1, 6, P.leafDark).rect(10, 3, 1, 4, leaf);
  } else if (c.art.type === 'vine') {
    pc.disc(8, 9.5, 5, fruit).set(5, 7, accent).set(6, 6, accent);
    pc.rect(6, 4, 5, 1, leaf).rect(8, 2, 1, 3, P.leafDark);
  } else {
    pc.rect(6, 3, 5, 10, fruit);
    for (let y = 4; y < 13; y += 2) pc.set(7, y, accent).set(9, y + 1, accent);
    pc.rect(4, 8, 2, 6, leaf).rect(11, 8, 2, 6, leaf).rect(7, 13, 3, 2, leaf);
  }
  pc.outline(P.outline);
  return pc;
}

// ---------- Tambang & tanaman liar ----------
function oreNode(o: OreDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.disc(8, 10, 6, '#6e6578').rect(3, 10, 11, 5, '#6e6578').disc(7, 8, 3, '#8a8194');
  pc.rect(3, 14, 11, 1, '#4c4456');
  if (o.id !== 'stone') {
    const spots: [number, number][] = [[5, 9], [10, 8], [8, 12], [11, 12], [6, 13]];
    for (const [x, y] of spots) pc.rect(x, y, 2, 2, o.color).set(x, y, o.shine);
  } else pc.set(6, 7, '#b4acbe').set(10, 11, '#4c4456');
  pc.outline(P.outline);
  return pc;
}
function iconOre(o: OreDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  if (o.id === 'gem') {
    pc.rect(5, 4, 6, 2, o.shine).rect(4, 6, 8, 3, o.color).rect(5, 9, 6, 2, o.color).rect(6, 11, 4, 1, o.color).rect(7, 12, 2, 1, o.color);
    pc.set(6, 7, '#ffffff').set(7, 6, '#ffffff');
  } else {
    pc.disc(8, 9, 5, o.id === 'stone' ? o.color : '#7a7086').disc(7, 8, 2, o.id === 'stone' ? o.shine : '#9a90a6');
    if (o.id !== 'stone') pc.rect(5, 8, 2, 2, o.color).rect(9, 7, 2, 2, o.color).rect(8, 11, 2, 2, o.color).set(9, 7, o.shine);
  }
  pc.outline(P.outline);
  return pc;
}
function iconPickaxe(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  for (let i = 0; i < 10; i++) pc.set(3 + i, 13 - i, P.woodLight).set(4 + i, 13 - i, P.woodDark);
  for (let i = 0; i < 7; i++) pc.set(6 + i, 2 + Math.floor(i * 0.3), '#aeb4c0').set(6 + i, 3 + Math.floor(i * 0.3), '#7a808c');
  pc.rect(12, 3, 2, 6, '#aeb4c0').set(13, 9, '#7a808c').rect(5, 2, 2, 2, '#e6e9ef');
  pc.outline(P.outline);
  return pc;
}
function iconRod(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  for (let i = 0; i < 12; i++) pc.set(2 + i, 14 - i, i < 4 ? P.woodDark : P.woodLight);
  pc.rect(3, 11, 2, 2, '#5a5a66');
  for (let y = 3; y < 12; y++) pc.set(13, y, '#e6e9ef');
  pc.rect(12, 12, 3, 2, '#e05050').set(13, 12, '#ffffff');
  pc.outline(P.outline);
  return pc;
}
function iconFish(f: FishDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  if (f.id === 'cumi') {
    pc.rect(6, 2, 4, 8, f.color).rect(5, 4, 6, 4, f.color).set(7, 6, P.outline).set(8, 6, P.outline);
    for (let i = 0; i < 4; i++) pc.rect(5 + i * 1.4, 10, 1, 4 - (i % 2), f.fin);
  } else if (f.id === 'belut' || f.id === 'sidat') {
    for (let i = 0; i < 12; i++) pc.rect(2 + i, 7 + Math.round(Math.sin(i * 0.8) * 2), 2, 3, f.color);
    pc.set(13, 7, P.outline);
  } else {
    const long = f.size[1] >= 150;
    pc.disc(7, 8, long ? 3.5 : 4.5, f.color).rect(3, 6, 8, 5, f.color);
    pc.rect(11, 6, 1, 5, f.color).rect(12, 5, 2, 7, f.fin).rect(14, 4, 1, 2, f.fin).rect(14, 10, 1, 2, f.fin);
    pc.rect(5, 4, 3, 2, f.fin).rect(5, 11, 2, 1, f.fin);
    pc.set(4, 7, '#ffffff').set(4, 8, P.outline);
    if (long) pc.rect(0, 7, 3, 1, f.fin);
    pc.rect(6, 9, 4, 1, '#ffffff44');
  }
  pc.outline(P.outline);
  return pc;
}
function iconBait(i: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  const c = ['#d07a8a', '#f0a070', '#b070f0'][i] ?? '#d07a8a';
  pc.rect(4, 6, 8, 7, '#a07850').rect(4, 6, 8, 1, '#c09a70').rect(5, 4, 6, 2, '#7a5a3a');
  pc.disc(8, 9, 2, c).set(7, 8, '#ffffff');
  pc.outline(P.outline);
  return pc;
}
function iconBobber(i: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  const top = ['#e05050', '#4a4a5a', '#e8b83a'][i] ?? '#e05050';
  pc.rect(7, 2, 2, 3, '#e6e9ef').disc(8, 8, 4, '#ffffff').rect(4, 5, 9, 4, top).disc(8, 6, 3, top);
  pc.rect(7, 12, 2, 2, '#5a5a66');
  pc.outline(P.outline);
  return pc;
}
function iconJunk(i: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  if (i === 0) pc.rect(5, 4, 6, 9, '#9aa0a8').rect(5, 4, 6, 1, '#c8ccd2').rect(5, 8, 6, 2, '#c05a4a');
  else for (let k = 0; k < 10; k++) pc.set(3 + k, 12 - Math.floor(k * 0.8), '#6a5030').set(4 + k, 12 - Math.floor(k * 0.8), '#4a3820');
  pc.outline(P.outline);
  return pc;
}
function stumpFrame(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(3, 8, 10, 6, P.wood).rect(3, 8, 10, 2, '#d8b080').rect(5, 8, 6, 1, '#b08858').set(8, 9, '#a07040');
  pc.rect(3, 13, 10, 1, P.woodDark).rect(2, 12, 2, 2, P.woodDark).rect(12, 12, 2, 2, P.woodDark);
  pc.set(4, 11, P.woodDark).set(10, 12, P.woodDark).rect(12, 6, 2, 2, '#4fae52').set(13, 5, '#7be36a');
  pc.outline(P.outline);
  return pc;
}

// ---------- kendaraan (dua lapis: dasar + cat putih yang diwarnai dengan tint) ----------
const PW = '#ffffff';
const PS = '#c4c4c4';
function vehicleShape(id: string, side: boolean): PixelCanvas {
  const wheel = (pc: PixelCanvas, x: number, y: number, r: number) => pc.disc(x, y, r, '#3a3040').disc(x, y, Math.max(0.6, r - 1.6), '#9a9aa6').set(Math.round(x), Math.round(y), '#3a3040');
  let pc: PixelCanvas;
  if (id === 'sepeda') {
    if (side) {
      pc = new PixelCanvas(22, 14);
      wheel(pc, 5, 10, 3.5); wheel(pc, 16, 10, 3.5);
      for (let i = 0; i < 9; i++) pc.set(6 + i, 7, PW);
      for (let i = 0; i < 4; i++) pc.set(5 + Math.floor(i / 2), 9 - i, PW).set(15 - Math.floor(i / 3), 9 - i, PS);
      pc.rect(7, 5, 4, 1, '#3a3040').rect(14, 4, 3, 1, '#3a3040').set(15, 5, PW);
    } else {
      pc = new PixelCanvas(10, 14);
      pc.rect(4, 6, 2, 8, '#3a3040').rect(4, 7, 2, 2, '#9a9aa6');
      pc.rect(1, 4, 8, 1, PW).rect(3, 5, 4, 1, PS).rect(0, 4, 1, 1, '#3a3040').rect(9, 4, 1, 1, '#3a3040');
    }
  } else if (id === 'gerobak') {
    if (side) {
      pc = new PixelCanvas(24, 14);
      pc.rect(2, 3, 16, 7, PW).rect(2, 3, 16, 1, PS).rect(2, 9, 16, 1, PS);
      for (const x of [6, 10, 14]) pc.rect(x, 4, 1, 5, PS);
      pc.rect(18, 7, 6, 1, P.woodDark);
      wheel(pc, 10, 10, 3.5);
    } else {
      pc = new PixelCanvas(18, 14);
      pc.rect(1, 2, 16, 8, PW).rect(1, 2, 16, 2, PS).rect(3, 4, 12, 4, '#8a6a4a');
      wheel(pc, 2, 11, 2.5); wheel(pc, 15, 11, 2.5);
    }
  } else if (id === 'kuda') {
    if (side) {
      pc = new PixelCanvas(22, 16);
      pc.rect(4, 5, 12, 6, PW).rect(4, 10, 12, 1, PS);
      pc.rect(15, 1, 3, 6, PW).rect(17, 2, 4, 3, PW).rect(20, 3, 1, 2, PS).set(18, 2, '#3a3040');
      pc.rect(14, 1, 2, 5, '#3a2e2a').rect(2, 5, 2, 4, '#3a2e2a').set(1, 8, '#3a2e2a');
      for (const x of [5, 7, 13, 15]) pc.rect(x, 11, 1, 4, PS).set(x, 15, '#3a3040');
      pc.rect(8, 4, 5, 2, '#a0402e');
    } else {
      pc = new PixelCanvas(12, 16);
      pc.rect(3, 4, 6, 8, PW).rect(4, 0, 4, 5, PW).rect(4, 0, 4, 1, '#3a2e2a').set(4, 2, '#3a3040').set(7, 2, '#3a3040');
      pc.rect(3, 6, 6, 2, '#a0402e');
      for (const x of [3, 8]) pc.rect(x, 12, 1, 4, PS);
    }
  } else {
    if (side) {
      pc = new PixelCanvas(26, 12);
      pc.rect(2, 4, 22, 4, PW).rect(4, 8, 18, 2, PS).rect(0, 3, 3, 2, PW).rect(23, 3, 3, 2, PW);
      pc.rect(3, 4, 20, 1, P.woodDark).rect(10, 5, 6, 2, P.wood);
    } else {
      pc = new PixelCanvas(14, 22);
      pc.rect(2, 3, 10, 16, PW).rect(4, 1, 6, 2, PW).rect(5, 19, 4, 2, PS).rect(3, 4, 8, 14, P.wood).rect(3, 10, 8, 2, P.woodDark);
    }
  }
  pc.outline(P.outline);
  return pc;
}
function splitPaint(pc: PixelCanvas, paint: boolean): PixelCanvas {
  const o = new PixelCanvas(pc.w, pc.h);
  for (let y = 0; y < pc.h; y++)
    for (let x = 0; x < pc.w; x++) {
      const c = pc.get(x, y);
      const isPaint = c === PW || c === PS;
      if (c && isPaint === paint) o.set(x, y, c);
    }
  return o;
}
function iconVehicle(id: string, hex: string): PixelCanvas {
  const big = vehicleShape(id, true);
  const ic = new PixelCanvas(16, 16);
  const k = Math.max(big.w, big.h) / 16;
  const shade = (c: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.78).toString(16).padStart(2, '0')).join('');
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const c = big.get(Math.floor(x * k), Math.floor(y * k) - Math.round((16 - big.h / k) / 2 * k));
      if (c) ic.set(x, y, c === PW ? hex : c === PS ? shade(hex) : c);
    }
  return ic;
}
function iconArtisan(id: string): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  if (id === 'art_tepung') pc.rect(4, 5, 8, 9, '#f2ead8').rect(5, 3, 6, 2, '#d8cdb4').rect(4, 13, 8, 1, '#c8bca0').rect(6, 8, 4, 3, '#e8b83a');
  else if (id === 'art_keju') {
    for (let y = 0; y < 7; y++) pc.rect(3 + Math.floor(y / 2), 6 + y, 11 - Math.floor(y / 2) * 2 + 0, 1, '#f2c84a');
    pc.rect(3, 6, 10, 1, '#ffe08a').set(7, 9, '#d8a830').set(10, 8, '#d8a830').set(6, 11, '#d8a830');
  } else if (id === 'art_mayones') pc.rect(5, 5, 6, 9, '#fff6d8').rect(5, 3, 6, 2, '#4f8fd6').rect(5, 8, 6, 3, '#e8d090').rect(6, 6, 1, 6, '#ffffff');
  else pc.rect(3, 4, 10, 9, '#e8e0f0').rect(3, 4, 10, 2, '#c8b8e0').rect(3, 11, 10, 2, '#c8b8e0').rect(7, 4, 2, 9, '#a090c8');
  pc.outline(P.outline);
  return pc;
}
function iconBar(color: string, shine: string): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(3, 8, 10, 4, color).rect(4, 6, 8, 2, shine).rect(2, 12, 12, 1, color).rect(5, 6, 3, 1, '#ffffff');
  pc.outline(P.outline);
  return pc;
}
function postFrame(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(7, 4, 2, 11, P.woodDark).rect(2, 3, 12, 5, P.wood).rect(2, 3, 12, 1, P.woodLight).rect(13, 4, 2, 3, P.wood).set(15, 5, P.wood);
  pc.rect(4, 5, 7, 1, '#f2e6c9').rect(4, 6, 4, 1, '#f2e6c9').rect(6, 14, 4, 1, '#5a4a3a');
  pc.outline(P.outline);
  return pc;
}
function boardFrame(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(2, 9, 2, 6, P.woodDark).rect(12, 9, 2, 6, P.woodDark);
  pc.rect(1, 2, 14, 9, P.wood).rect(1, 2, 14, 1, P.woodLight).rect(1, 10, 14, 1, P.woodDark);
  pc.rect(3, 4, 4, 4, '#f2e6c9').rect(8, 3, 5, 3, '#f7f0d8').rect(9, 7, 4, 3, '#e8dcc0');
  pc.set(5, 4, '#e2483b').set(10, 3, '#3d7fd0').set(11, 7, '#4fae52');
  pc.rect(4, 6, 2, 1, '#8a7a6a').rect(9, 5, 3, 1, '#8a7a6a');
  pc.outline(P.outline);
  return pc;
}
function iconWood(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  for (const [x, y] of [[2, 8], [6, 4], [8, 9]]) {
    pc.rect(x, y, 7, 4, P.wood).rect(x, y, 7, 1, P.woodLight).disc(x + 6.5, y + 2, 2, '#d8b080').set(x + 6, y + 2, '#a07040');
  }
  pc.outline(P.outline);
  return pc;
}
function iconAxe(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  for (let i = 0; i < 10; i++) pc.set(4 + i, 13 - i, P.woodLight).set(5 + i, 13 - i, P.woodDark);
  pc.rect(9, 2, 4, 6, '#aeb4c0').rect(8, 3, 1, 4, '#aeb4c0').rect(9, 2, 4, 1, '#e6e9ef').rect(12, 3, 1, 5, '#7a808c');
  pc.outline(P.outline);
  return pc;
}
function iconFood(i: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  pc.rect(2, 10, 12, 3, '#f4f0e6').rect(3, 13, 10, 1, '#c8c0b0');
  const tops = ['#c86a3a', '#4fae52', '#7be36a', '#f7d04a', '#e8a060', '#d0905a'];
  const c = tops[i % tops.length];
  pc.disc(8, 8, 4, c).rect(4, 9, 8, 2, c);
  pc.set(6, 6, '#ffffff').set(10, 8, '#ffffff99');
  if (i === 0) pc.rect(4, 7, 8, 1, '#5a3a22');
  pc.outline(P.outline);
  return pc;
}
/** Furnitur: 16 px per petak lebar, tinggi 16 (karpet rata lantai). */
function furniture(f: FurnitureDef): PixelCanvas {
  const W = 16 * f.w;
  const pc = new PixelCanvas(W, 16);
  const c = f.color;
  const a = f.accent;
  switch (f.id) {
    case 'kasur':
      pc.rect(1, 4, W - 2, 11, P.woodDark).rect(2, 5, W - 4, 9, c).rect(2, 5, 9, 9, '#ffffff').rect(12, 6, W - 14, 8, a).rect(12, 6, W - 14, 1, '#7a9ad8');
      break;
    case 'meja':
      pc.rect(1, 5, W - 2, 4, c).rect(1, 5, W - 2, 1, '#c09060').rect(2, 9, 2, 6, a).rect(W - 4, 9, 2, 6, a);
      break;
    case 'kursi':
      pc.rect(4, 2, 8, 6, c).rect(4, 8, 8, 2, a).rect(4, 10, 2, 5, a).rect(10, 10, 2, 5, a).rect(5, 3, 6, 1, '#c09060');
      break;
    case 'lampu':
      pc.rect(7, 8, 2, 6, a).rect(4, 14, 8, 1, a).rect(4, 3, 8, 5, c).rect(5, 2, 6, 1, c).rect(5, 4, 2, 2, '#fff8d0');
      break;
    case 'karpet':
      pc.rect(1, 3, W - 2, 11, c).rect(3, 5, W - 6, 7, a).rect(5, 7, W - 10, 3, c);
      break;
    case 'tanamanpot':
    case 'potbunga':
      pc.rect(5, 10, 6, 5, a).rect(4, 10, 8, 1, '#d08a5c');
      if (f.id === 'tanamanpot') pc.disc(8, 6, 4, c).disc(5, 7, 2, '#3f8a42').disc(11, 5, 2, '#7be36a');
      else pc.disc(8, 7, 3, '#4fae52').set(6, 5, c).set(10, 6, c).set(8, 4, '#f7d04a').set(5, 8, c);
      break;
    case 'rak':
      pc.rect(2, 1, 12, 14, c).rect(3, 2, 10, 3, '#3c2818').rect(3, 7, 10, 3, '#3c2818').rect(3, 12, 10, 2, '#3c2818');
      for (let i = 0; i < 5; i++) pc.rect(3 + i * 2, 2, 1, 3, ['#d06a5a', '#5a8ad0', '#e8c070', '#4fae52', '#b070f0'][i]).rect(4 + i * 2, 7, 1, 3, ['#5a8ad0', '#e8c070', '#d06a5a', '#b070f0', '#4fae52'][i]);
      break;
    case 'lemari':
      pc.rect(1, 0, W - 2, 15, c).rect(2, 1, W / 2 - 3, 13, '#a06a3a').rect(W / 2 + 1, 1, W / 2 - 3, 13, '#a06a3a').set(W / 2 - 2, 8, a).set(W / 2 + 1, 8, a);
      break;
    case 'bangku':
      pc.rect(1, 6, W - 2, 3, c).rect(1, 6, W - 2, 1, '#c09060').rect(1, 2, W - 2, 2, c).rect(2, 9, 2, 6, a).rect(W - 4, 9, 2, 6, a).rect(2, 3, 1, 4, a).rect(W - 3, 3, 1, 4, a);
      break;
    case 'pagarhias':
      pc.rect(0, 7, 16, 2, c).rect(0, 11, 16, 2, c).rect(3, 3, 3, 12, c).rect(10, 3, 3, 12, c).rect(3, 3, 3, 1, a).rect(10, 3, 3, 1, a);
      break;
    case 'lampupos':
      pc.rect(7, 4, 2, 11, c).rect(5, 14, 6, 1, c).rect(5, 0, 6, 5, c).rect(6, 1, 4, 3, a);
      break;
    default:
      pc.rect(2, 2, W - 4, 12, c);
  }
  pc.outline(P.outline);
  return pc;
}
function bobberFrame(): PixelCanvas {
  const pc = new PixelCanvas(8, 8);
  pc.disc(4, 5, 2.5, '#ffffff').rect(2, 2, 5, 3, '#e05050').set(4, 0, '#e6e9ef').set(4, 1, '#e6e9ef');
  pc.outline(P.outline);
  return pc;
}
function exclaimFrame(): PixelCanvas {
  const pc = new PixelCanvas(8, 12);
  pc.rect(3, 0, 3, 7, '#ffe14a').rect(3, 9, 3, 3, '#ffe14a');
  pc.outline(P.outline);
  return pc;
}
function forageSprite(f: ForageDef): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  if (f.id === 'jamur') {
    pc.rect(7, 9, 2, 5, f.accent).disc(8, 8, 4, f.color).rect(4, 8, 9, 1, f.color);
    pc.set(6, 6, f.accent).set(9, 7, f.accent);
    pc.rect(11, 11, 1, 3, f.accent).disc(11.5, 10.5, 2, f.color);
  } else if (f.id === 'beri') {
    pc.disc(8, 9, 5, P.leafDark).disc(7, 8, 3, '#3f9a45');
    for (const [x, y] of [[5, 8], [9, 7], [10, 11], [6, 11]] as [number, number][]) pc.rect(x, y, 2, 2, f.color).set(x, y, f.accent);
  } else if (f.id === 'herbal') {
    for (let i = 0; i < 5; i++) pc.rect(4 + i * 2, 6 + (i % 2) * 2, 2, 8 - (i % 2) * 2, i % 2 ? f.accent : f.color);
  } else {
    pc.rect(7, 8, 1, 6, '#3f9a45').rect(10, 9, 1, 5, '#3f9a45').rect(4, 10, 1, 4, '#3f9a45');
    for (const [x, y] of [[7, 7], [10, 8], [4, 9]] as [number, number][])
      pc.set(x, y - 1, f.color).set(x - 1, y, f.color).set(x + 1, y, f.color).set(x, y + 1, f.color).set(x, y, f.accent);
  }
  pc.outline(P.outline);
  return pc;
}

// ---------- UI & efek ----------
function slotFrame(selected: boolean): PixelCanvas {
  const pc = new PixelCanvas(20, 20);
  pc.fill(selected ? '#f7c948' : '#1a1424');
  pc.rect(1, 1, 18, 18, selected ? '#fff1b8' : '#5a4a78');
  pc.rect(2, 2, 16, 16, selected ? '#6b5590' : '#3a2e52');
  pc.rect(2, 2, 16, 1, selected ? '#7d68a3' : '#45385f');
  return pc;
}
function cursorFrame(): PixelCanvas {
  const pc = new PixelCanvas(16, 16);
  const c = '#ffffff';
  for (const [x, y, dx, dy] of [[0, 0, 1, 1], [15, 0, -1, 1], [0, 15, 1, -1], [15, 15, -1, -1]] as const) {
    pc.set(x, y, c).set(x + dx, y, c).set(x + 2 * dx, y, c).set(x, y + dy, c).set(x, y + 2 * dy, c);
  }
  return pc;
}
function solid(w: number, h: number, c = '#ffffff'): PixelCanvas {
  return new PixelCanvas(w, h).fill(c);
}
function dropFrame(): PixelCanvas {
  return new PixelCanvas(3, 4).set(1, 0, '#ffffff').rect(0, 1, 3, 2, '#ffffff').set(1, 3, '#ffffff');
}
function heartFrame(): PixelCanvas {
  return new PixelCanvas(7, 6).pattern(0, 0, [' r r ', 'rrrrr', 'rrrrr', ' rrr ', '  r  '].map((s) => ' ' + s + ' '), { r: '#e2483b' }).outline(P.outline);
}
function zzzFrame(): PixelCanvas {
  return new PixelCanvas(6, 6).pattern(0, 0, ['wwwww', '   w ', '  w  ', ' w   ', 'wwwww'], { w: '#ffffff' });
}

// ---------- Registrasi ke Phaser ----------
export function generateTextures(scene: Phaser.Scene): void {
  const tex = scene.textures;
  if (tex.exists('tiles')) return;
  tex.addCanvas('tiles', makeTiles());
  const grass = document.createElement('canvas');
  grass.width = grass.height = TILE;
  grassTile(1).drawTo(grass.getContext('2d')!, 0, 0);
  tex.addCanvas('grass', grass);

  const sheet = new SheetBuilder(1024, 1024);
  const chars: [string, CharPalette][] = [['player', PLAYER_PAL], ['npc', NPC_PAL], ...SKIN_PALS.map((p, i): [string, CharPalette] => [`player${i + 1}`, p])];
  for (const [prefix, pal] of chars)
    for (const f of FACINGS) for (let i = 0; i < 3; i++) sheet.add(`${prefix}_${f}_${i}`, character(pal, f, i));

  sheet.add('tree', tree());
  sheet.add('house', house(1));
  for (let t = 0; t < 4; t++) sheet.add(`house_${t}`, house(t));
  sheet.add('shop', shop());
  sheet.add('bin', shippingBin());
  for (const c of CROPS) {
    for (let s = 0; s <= 4; s++) sheet.add(`crop_${c.id}_${s}`, cropFrame(c, s));
    sheet.add(`icon_seed_${c.id}`, iconSeed(c));
    sheet.add(`icon_crop_${c.id}`, iconCrop(c));
  }
  sheet.add('crop_withered', witheredFrame());
  for (const a of ANIMALS) {
    for (let f = 0; f < 2; f++) sheet.add(`animal_${a.id}_${f}`, animalFrame(a, f));
    sheet.add(`icon_${a.product.id}`, iconProduct(a));
  }
  for (const k of ['kucing', 'anjing', 'kelinci']) for (let f = 0; f < 2; f++) sheet.add(`pet_${k}_${f}`, petFrame(k, f));
  sheet.add('icon_pakan', iconFeed());
  sheet.add('trough_empty', trough(false));
  sheet.add('trough_full', trough(true));
  sheet.add('barn', barn());
  sheet.add('icon_hoe', iconHoe());
  sheet.add('icon_can', iconCan());
  sheet.add('icon_basket', iconBasket());
  sheet.add('icon_pickaxe', iconPickaxe());
  for (const o of MINING.ores) {
    sheet.add(`node_${o.id}`, oreNode(o));
    sheet.add(`icon_ore_${o.id}`, iconOre(o));
  }
  for (const f of FORAGE.items) {
    sheet.add(`wild_${f.id}`, forageSprite(f));
    sheet.add(`icon_wild_${f.id}`, forageSprite(f));
  }
  sheet.add('icon_rod', iconRod());
  for (const f of FISH) sheet.add(`icon_fish_${f.id}`, iconFish(f));
  FISHING.baits.forEach((b, i) => sheet.add(`icon_bait_${b.id}`, iconBait(i)));
  FISHING.bobbers.forEach((b, i) => sheet.add(`icon_bobber_${b.id}`, iconBobber(i)));
  FISHING.junk.forEach((j, i) => sheet.add(`icon_junk_${j.id}`, iconJunk(i)));
  sheet.add('bobber', bobberFrame());
  sheet.add('stump', stumpFrame());
  sheet.add('icon_wood', iconWood());
  sheet.add('icon_axe', iconAxe());
  sheet.add('post', postFrame());
  sheet.add('board', boardFrame());
  for (const a of CRAFT.artisan) sheet.add(`icon_${a.id}`, iconArtisan(a.id));
  for (const b of CRAFT.bars) {
    const ore = MINING.ores.find((o) => `bar_${o.id}` === b.id);
    sheet.add(`icon_${b.id}`, iconBar(ore?.color ?? '#aaaaaa', ore?.shine ?? '#ffffff'));
  }
  for (const v of VEHICLES.vehicles) {
    for (const side of [true, false]) {
      const shape = vehicleShape(v.id, side);
      const k = side ? 'h' : 'v';
      sheet.add(`veh_${v.id}_${k}`, splitPaint(shape, false));
      sheet.add(`veh_${v.id}_${k}_paint`, splitPaint(shape, true));
    }
    sheet.add(`icon_veh_${v.id}`, iconVehicle(v.id, VEHICLES.colors[0].hex));
  }
  RECIPES.cooking.forEach((r, i) => sheet.add(`icon_food_${r.id}`, iconFood(i)));
  for (const f of FURNITURE) {
    sheet.add(`furn_${f.id}`, furniture(f));
    // ikon tas: furnitur lebar diperkecil ke 16 px
    if (f.w === 1) sheet.add(`icon_furn_${f.id}`, furniture(f));
    else {
      const big = furniture(f);
      const ic = new PixelCanvas(16, 16);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) ic.set(x, 4 + Math.floor(y / 2), big.get(x * 2, y));
      sheet.add(`icon_furn_${f.id}`, ic);
    }
  }
  sheet.add('exclaim', exclaimFrame());
  sheet.add('slot', slotFrame(false));
  sheet.add('slot_sel', slotFrame(true));
  sheet.add('cursor', cursorFrame());
  sheet.add('px', solid(2, 2));
  sheet.add('drop', dropFrame());
  sheet.add('heart', heartFrame());
  sheet.add('zzz', zzzFrame());
  sheet.add('shadow', new PixelCanvas(10, 4).rect(1, 0, 8, 4, '#00000055').rect(0, 1, 10, 2, '#00000055'));

  const atlas = tex.addCanvas('atlas', sheet.canvas)!;
  for (const f of sheet.frames) atlas.add(f.name, 0, f.x, f.y, f.w, f.h);
}

/** Buat animasi jalan/diam untuk karakter (player & npc). */
export function createAnimations(scene: Phaser.Scene): void {
  for (const who of ['player', 'npc', ...SKIN_PALS.map((_, i) => `player${i + 1}`)]) {
    for (const f of FACINGS) {
      const key = `${who}_walk_${f}`;
      if (scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: [1, 0, 2, 0].map((i) => ({ key: 'atlas', frame: `${who}_${f}_${i}` })),
        frameRate: 8,
        repeat: -1,
      });
    }
  }
  for (const a of ANIMALS) {
    const key = `animal_walk_${a.id}`;
    if (scene.anims.exists(key)) continue;
    scene.anims.create({
      key,
      frames: [0, 1].map((i) => ({ key: 'atlas', frame: `animal_${a.id}_${i}` })),
      frameRate: 5,
      repeat: -1,
    });
  }
}

export function itemIcon(id: string): string {
  if (id.startsWith('seed_')) return `icon_seed_${id.slice(5)}`;
  if (id.startsWith('crop_')) return `icon_crop_${id.slice(5)}`;
  return `icon_${id}`;
}
