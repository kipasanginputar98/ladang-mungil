// Pembuat src/data/map.json. Jalankan: node scripts/genmap.mjs
// Peta v3: tiap kavling punya rumah sendiri tepat di atas kebun & kandangnya,
// sungai di timur, pantai + laut di selatan, pos fast travel.
import { writeFileSync } from 'node:fs';

const W = 48;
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
const GH = 12; // tinggi satu grup: jalan + rumah(3) + halaman(1) + kebun/kandang(7)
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
// garis pohon pemisah desa / kavling (celah jalan di kolom 19-20)
for (let x = 0; x < W; x++) set(x, 29, x === 19 || x === 20 ? '=' : 'T');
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
const RIVER_X = 41;
const RIVER_W = 3;
for (let y = 1; y < ROAD_END + 4; y++) fill(RIVER_X, y, RIVER_W, 1, '~');
// tepi timur: rumput + sedikit bunga
for (let y = 1; y < ROAD_END + 1; y++)
  for (let x = RIVER_X + RIVER_W; x < W - 1; x++) set(x, y, (x * 7 + y * 13) % 11 === 0 ? ',' : (x * 5 + y * 3) % 17 === 0 ? '"' : '.');
fill(39, 1, 2, 28, '.');
set(39, 4, 'T');
set(40, 12, 'T');
set(39, 20, 'T');
set(46, 6, 'T');
set(45, 17, 'T');
set(46, 25, 'T');

// jembatan di jalan desa
fill(39, 8, 2, 1, '=');
fill(RIVER_X, 8, RIVER_W, 1, 'b');
fill(RIVER_X + RIVER_W, 8, 2, 1, '=');

// ---- grup kavling ----
const regions = [];
const houses = [];
const blockRow = (y, cols) => cols.forEach(([x, s]) => s.split('').forEach((c, i) => set(x + i, y, c)));
const BLOCK_TOP = '|---=---||-==-|';
const BLOCK_MID = '|DDDDDDD||....|';
const BLOCK_BOT = '|-------||----|';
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
    set(19, y, '=');
    set(20, y, '=');
  }
  const sides = gi === GROUPS - 1 ? [2] : [2, 22];
  for (const bx of sides) {
    const id = `a${aIndex++}`;
    const top = R + 5;
    blockRow(top, [[bx, BLOCK_TOP]]);
    for (let y = top + 1; y <= top + 5; y++) blockRow(y, [[bx, BLOCK_MID]]);
    blockRow(top + 6, [[bx, BLOCK_BOT]]);
    const house = { x: bx + 1, y: R + 1, w: 4, h: 3, door: { x: bx + 3, y: R + 3 } };
    const bin = { x: bx + 6, y: R + 3 };
    // jalan setapak dari pintu ke gerbang ladang
    set(bx + 3, R + 4, '=');
    set(bx + 4, R + 4, '=');
    regions.push({
      id,
      field: { x: bx + 1, y: top + 1, w: 7, h: 5 },
      pen: {
        x: bx + 9,
        y: top,
        w: 6,
        h: 7,
        gate: { x: bx + 11, y: top },
        trough: { x: bx + 10, y: top + 1, w: 2 },
        roam: { x: bx + 10, y: top + 2, w: 4, h: 4 },
      },
      label: { x: bx + 4, y: top },
      house,
      bin,
      yard: { x: bx + 5, y: R + 1, w: 10, h: 3 },
    });
    houses.push(house);
  }
  posts.push({ id: `kavling${gi + 1}`, name: `Kavling ${gi * 2 + 1}${gi < GROUPS - 1 ? `-${gi * 2 + 2}` : ''}`, x: 18, y: R + 1 });
}
// gua di grup terakhir sisi kanan
const CR = GROUP0 + (GROUPS - 1) * GH;
const cave = { x: 26, y: CR + 4, w: 13, h: 6 };
fill(cave.x, cave.y, cave.w, cave.h, 'R');
fill(cave.x + 1, cave.y + 1, cave.w - 2, cave.h - 2, 'c');
set(cave.x, cave.y + 2, 'c');
set(cave.x, cave.y + 3, 'c');
for (let x = 21; x < cave.x; x++) {
  set(x, cave.y + 2, '=');
}
const spots = [];
for (let x = cave.x + 1; x < cave.x + cave.w - 1; x += 2) spots.push({ x, y: cave.y + 1 });
for (let x = cave.x + 1; x < cave.x + cave.w - 1; x += 2) spots.push({ x, y: cave.y + 4 });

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
];
for (const d of docks) for (let y = d.y; y < d.y + d.h; y++) set(d.x, y, 'b');

// tunggul pohon untuk kapak (kayu), muncul lagi tiap pagi
const stumps = [
  [2, 3], [14, 2], [24, 3], [36, 9], [37, 17], [24, 26], [33, 27],
  [45, 4], [45, 12], [46, 21], [45, 35], [46, 47], [45, 59], [46, 71],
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
      { id: 'padang', name: 'Padang bunga', rects: [{ x: 30, y: 1, w: 9, h: 7 }] },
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
