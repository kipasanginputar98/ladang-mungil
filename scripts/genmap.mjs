// Pembuat src/data/map.json. Jalankan: node scripts/genmap.mjs
// Peta v4: semua kavling sama luas dengan ladang utama (kebun 14x10, kandang 12x6 + lumbung),
// rumah tepat di atas kebun, gua tambang besar, sungai di timur, pantai + laut di selatan.
import { writeFileSync } from 'node:fs';

const W = 70;
// Bagian atas (desa + ladang utama), lebar 40 dari peta lama; kolom 40-47 ditambahkan di bawah.
const TOP = [
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'T...........,......".................".',
  'T..................................,...',
  'T......,........,T....................,',
  'T.,....................".......".."..T.',
  'T............,..."..,T...,.............',
  'T......".."...................=....."..',
  'T,.............,..............=..,.....',
  'T..".==================================',
  'T".........==...."....=..........=.....',
  'T...|------==------|..=..........=.....',
  'T...|DDDDDDDDDDDDDD|..=.T...."...=..T..',
  'T..,|DDDDDDDDDDDDDD|,.=.....,....=.."..',
  'T.T.|DDDDDDDDDDDDDD|..=..........=.....',
  'T...|DDDDDDDDDDDDDD|..============..,..',
  'T...|DDDDDDDDDDDDDD|"..................',
  'T...|DDDDDDDDDDDDDD|"....,........,.T..',
  'T...|DDDDDDDDDDDDDD|...................',
  'T,..|DDDDDDDDDDDDDD|.......~~~~~~".....',
  'T...|DDDDDDDDDDDDDD|......~~~~~~~~.....',
  'T...|DDDDDDDDDDDDDD|.",...~~~~~~~~~."T.',
  'T...|--------------|.."",.~~~~~~~~~....',
  'T.""....==...".............~~~~~~~.,",.',
  'T..|----==----|.............~~~~~......',
  'T.T|..........|..".................T...',
  'T..|..........|.........T"........"....',
  'T,.|.,"..,....|T......"..,.,......."...',
  'T..|..........|....==..,......T........',
  'T..|----------|....==..................',
];
const GROUP0 = 30; // baris jalan grup kavling pertama
const GH = 17; // tinggi satu grup: jalan + rumah(3) + jalan setapak(1) + pagar kebun(12)
const GROUPS = 4;
const ROAD_END = GROUP0 + GROUPS * GH; // jalan pantai
const H = ROAD_END + 14;

const g = Array.from({ length: H }, () => Array(W).fill('.'));
const set = (x, y, c) => {
  if (x >= 0 && y >= 0 && x < W && y < H) g[y][x] = c;
};
const fill = (x, y, w, h, c) => {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, c);
};
TOP.forEach((row, y) => row.split('').forEach((ch, x) => set(x, y, ch)));
// garis pohon pemisah desa / kavling (celah jalan di kolom 19-20 dan jalan tengah 31-32)
for (let x = 0; x < W; x++) set(x, 29, x === 19 || x === 20 || x === 31 || x === 32 ? '=' : 'T');
for (let y = 24; y < 29; y++) {
  set(31, y, '=');
  set(32, y, '=');
}
// tepi peta
for (let y = 0; y < H; y++) {
  set(0, y, 'T');
  set(W - 1, y, 'T');
}
for (let x = 0; x < W; x++) set(x, 0, 'T');

// rumah ladang utama pindah ke dekat ladang (sebelah kiri atas pagar)
const mainHouse = { x: 6, y: 5, w: 4, h: 3, door: { x: 8, y: 7 } };
fill(mainHouse.x, mainHouse.y, mainHouse.w, mainHouse.h, '.');
const mainBin = { x: 11, y: 7 };

// ---- sungai di timur ----
const RIVER_X = W - 6;
const RIVER_W = 3;
for (let y = 1; y < ROAD_END + 4; y++) fill(RIVER_X, y, RIVER_W, 1, '~');
// tepi timur: rumput + sedikit bunga
for (let y = 1; y < ROAD_END + 1; y++)
  for (let x = RIVER_X + RIVER_W; x < W - 1; x++) set(x, y, (x * 7 + y * 13) % 11 === 0 ? ',' : (x * 5 + y * 3) % 17 === 0 ? '"' : '.');
// desa timur (kolom 40 sampai sungai): padang rumput dengan beberapa pohon
for (let y = 1; y < 29; y++)
  for (let x = 39; x < RIVER_X; x++) set(x, y, (x * 7 + y * 13) % 19 === 0 ? ',' : (x * 5 + y * 3) % 23 === 0 ? '"' : '.');
for (const [x, y] of [[42, 4], [47, 12], [55, 3], [60, 19], [44, 24], [52, 26], [58, 9], [39, 20]]) set(x, y, 'T');
fill(39, 8, RIVER_X - 39, 1, '=');
set(W - 2, 6, 'T');
set(W - 3, 17, 'T');
set(W - 2, 25, 'T');

// jembatan di jalan desa
fill(RIVER_X, 8, RIVER_W, 1, 'b');
fill(RIVER_X + RIVER_W, 8, 2, 1, '=');

// ---- grup kavling ----
const regions = [];
const houses = [];
const blockRow = (y, cols) => cols.forEach(([x, s]) => s.split('').forEach((c, i) => set(x + i, y, c)));
// pagar kebun 16 lebar (isi 14x10) dengan gerbang, kandang 12x6 dengan gerbang
const FIELD_TOP = '|--==----------|';
const FIELD_MID = '|DDDDDDDDDDDDDD|';
const FIELD_BOT = '|--------------|';
const PEN_TOP = '|----==----|';
const PEN_MID = '|..........|';
const PEN_BOT = '|----------|';
const MID = 31; // jalan tengah (2 kolom)
let aIndex = 0;
const posts = [];
for (let gi = 0; gi < GROUPS; gi++) {
  const R = GROUP0 + gi * GH;
  // jalan horizontal + jembatan
  fill(1, R, RIVER_X - 1, 1, '=');
  fill(RIVER_X, R, RIVER_W, 1, 'b');
  fill(RIVER_X + RIVER_W, R, 2, 1, '=');
  // jalan vertikal tengah
  for (let y = R; y < R + GH; y++) {
    set(MID, y, '=');
    set(MID + 1, y, '=');
  }
  const sides = gi === GROUPS - 1 ? [2] : [2, 34];
  for (const bx of sides) {
    const id = `a${aIndex++}`;
    const top = R + 5;
    blockRow(top, [[bx, FIELD_TOP]]);
    for (let y = top + 1; y <= top + 10; y++) blockRow(y, [[bx, FIELD_MID]]);
    blockRow(top + 11, [[bx, FIELD_BOT]]);
    const px = bx + 17;
    blockRow(top, [[px, PEN_TOP]]);
    for (let y = top + 1; y <= top + 4; y++) blockRow(y, [[px, PEN_MID]]);
    blockRow(top + 5, [[px, PEN_BOT]]);
    const house = { x: bx + 1, y: R + 1, w: 4, h: 3, door: { x: bx + 3, y: R + 3 } };
    const bin = { x: bx + 6, y: R + 3 };
    // jalan setapak dari pintu ke gerbang kebun, dan ke gerbang kandang
    set(bx + 3, R + 4, '=');
    set(bx + 4, R + 4, '=');
    for (let x = bx + 5; x <= px + 6; x++) set(x, R + 4, '=');
    regions.push({
      id,
      field: { x: bx + 1, y: top + 1, w: 14, h: 10 },
      pen: {
        x: px,
        y: top,
        w: 12,
        h: 6,
        gate: { x: px + 5, y: top },
        trough: { x: px + 1, y: top + 1, w: 2 },
        barn: { x: px + 8, y: top + 1, w: 3, h: 2 },
        roam: { x: px + 1, y: top + 2, w: 7, h: 3 },
      },
      label: { x: bx + 9, y: top },
      house,
      bin,
      yard: { x: bx + 7, y: R + 1, w: 10, h: 3 },
    });
    houses.push(house);
  }
  posts.push({ id: `kavling${gi + 1}`, name: `Kavling ${gi * 2 + 1}${gi < GROUPS - 1 ? `-${gi * 2 + 2}` : ''}`, x: MID - 1, y: R + 1 });
}
// gua di grup terakhir sisi kanan
const CR = GROUP0 + (GROUPS - 1) * GH;
const cave = { x: 36, y: CR + 2, w: 26, h: 14 };
fill(cave.x, cave.y, cave.w, cave.h, 'R');
fill(cave.x + 1, cave.y + 1, cave.w - 2, cave.h - 2, 'c');
set(cave.x, cave.y + 2, 'c');
set(cave.x, cave.y + 3, 'c');
for (let x = MID + 2; x < cave.x; x++) set(x, cave.y + 2, '=');
// 4 baris x 8 kolom batu urat dengan lorong di antaranya
const spots = [];
for (const dy of [2, 5, 8, 11]) for (let k = 0; k < 8; k++) spots.push({ x: cave.x + 3 + k * 3, y: cave.y + dy });

// ---- pantai & laut ----
fill(1, ROAD_END, RIVER_X - 1, 1, '=');
fill(RIVER_X, ROAD_END, RIVER_W, 1, 'b');
fill(RIVER_X + RIVER_W, ROAD_END, 2, 1, '=');
const SAND = ROAD_END + 1;
fill(1, SAND, W - 2, 3, ':');
fill(RIVER_X, SAND, RIVER_W, 3, '~');
const SEA = SAND + 3;
fill(1, SEA, W - 2, 4, '~');
const DEEP = SEA + 4;
fill(1, DEEP, W - 2, H - DEEP, 'W');
for (let x = 0; x < W; x++) set(x, H - 1, 'W');
for (let y = SAND; y < H; y++) {
  set(0, y, y < SEA ? 'T' : 'W');
  set(W - 1, y, y < SEA ? 'T' : 'W');
}
// dermaga kayu menjorok ke laut
const docks = [
  { x: 9, y: SEA, h: 3 },
  { x: 30, y: SEA, h: 3 },
  { x: 52, y: SEA, h: 3 },
];
for (const d of docks) for (let y = d.y; y < d.y + d.h; y++) set(d.x, y, 'b');

// tunggul pohon untuk kapak (kayu), muncul lagi tiap pagi
const stumps = [
  [2, 3], [14, 2], [24, 3], [36, 9], [37, 17], [24, 26], [35, 27],
  [W - 3, 4], [W - 3, 12], [W - 2, 21], [W - 3, 40], [W - 2, 56], [W - 3, 72], [W - 2, 88],
  [45, 15], [53, 21],
].map(([x, y]) => ({ x, y }));
for (const p of stumps) set(p.x, p.y, '.');

// pos fast travel tambahan
posts.unshift({ id: 'desa', name: 'Desa (kios)', x: 26, y: 7 });
posts.splice(1, 0, { id: 'danau', name: 'Danau', x: 25, y: 17 });
posts.push({ id: 'pantai', name: 'Pantai', x: 14, y: SAND });
posts.push({ id: 'sungai', name: 'Tepi sungai', x: RIVER_X + RIVER_W, y: 9 });
for (const p of posts) set(p.x, p.y, g[p.y][p.x] === 'T' ? '.' : g[p.y][p.x]);

const ground = g.map((r) => r.join(''));
const mainRegion = {
  id: 'main',
  field: { x: 5, y: 11, w: 14, h: 10 },
  pen: {
    x: 3,
    y: 23,
    w: 12,
    h: 6,
    gate: { x: 8, y: 23 },
    trough: { x: 4, y: 24, w: 2 },
    barn: { x: 11, y: 24, w: 3, h: 2 },
    roam: { x: 4, y: 25, w: 7, h: 3 },
  },
  label: { x: 11, y: 10 },
  house: mainHouse,
  bin: mainBin,
  yard: { x: 1, y: 1, w: 5, h: 7 },
};
const map = {
  width: W,
  height: H,
  legend: {
    '.': 'rumput',
    ',': 'rumput bunga',
    '"': 'rumput tinggi',
    '=': 'jalan',
    D: 'tanah ladang',
    '~': 'air dangkal',
    W: 'laut dalam (hanya perahu)',
    ':': 'pasir',
    b: 'jembatan/dermaga kayu',
    '-': 'pagar horizontal',
    '|': 'pagar vertikal',
    T: 'pohon',
    c: 'lantai gua',
    R: 'dinding batu',
  },
  ground,
  objects: {
    playerSpawn: { x: mainHouse.door.x, y: mainHouse.door.y + 1 },
    house: mainHouse,
    shop: { x: 28, y: 4, w: 3, h: 2, counter: { x: 29, y: 5 } },
    bin: mainBin,
    pen: mainRegion.pen,
    npc: {
      id: 'rimba',
      spawn: { x: 16, y: 8 },
      route: [
        { x: 16, y: 8 },
        { x: 22, y: 8 },
        { x: 22, y: 14 },
        { x: 33, y: 14 },
        { x: 33, y: 8 },
        { x: 22, y: 8 },
      ],
    },
    regions: [mainRegion, ...regions],
    cave: { ...cave, label: { x: cave.x + 3, y: cave.y - 1 }, spots },
    forage: [
      { id: 'padang', name: 'Padang bunga', rects: [{ x: 30, y: 1, w: 9, h: 7 }, { x: 40, y: 10, w: 22, h: 18 }] },
      { id: 'kolam', name: 'Tepi kolam', rects: [{ x: 22, y: 22, w: 17, h: 7 }] },
      { id: 'sungai', name: 'Tepi sungai', rects: [{ x: RIVER_X + RIVER_W, y: 1, w: 3, h: ROAD_END - 1 }] },
      { id: 'pantai', name: 'Pantai', rects: [{ x: 1, y: SAND, w: RIVER_X - 1, h: 3 }] },
    ],
    water: [
      { id: 'danau', name: 'Danau', rects: [{ x: 26, y: 18, w: 10, h: 6 }] },
      { id: 'sungai', name: 'Sungai', rects: [{ x: RIVER_X, y: 1, w: RIVER_W, h: SEA - 1 }] },
      { id: 'laut', name: 'Laut', rects: [{ x: 1, y: SEA, w: W - 2, h: 4 }] },
      { id: 'lautdalam', name: 'Laut dalam', rects: [{ x: 1, y: DEEP, w: W - 2, h: H - DEEP }] },
    ],
    posts,
    stumps,
  },
};
writeFileSync(new URL('../src/data/map.json', import.meta.url), JSON.stringify(map, null, 1) + '\n');
console.log(`map ${W}x${H}, regions ${map.objects.regions.length}, posts ${posts.length}`);
console.log(ground.map((r, i) => String(i).padStart(2) + ' ' + r).join('\n'));
