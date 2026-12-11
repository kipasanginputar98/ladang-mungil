// Kendaraan & pos perjalanan cepat (logika murni, dipakai client offline dan server).
// Kendaraan tidak pernah ditaruh di dunia: saat turun, kendaraan "disimpan" pemiliknya,
// jadi tidak bisa dicuri. Perahu hanya bisa dinaiki dari dermaga/jembatan dan bergerak di air.
import { ITEMS, MAP, VEHICLES, VEHICLE_BY_ID, type VehicleDef } from '../data';
import { newVehicles, type GameState, type VehicleState } from '../core/state';
import { isBlocked } from './ActionSystem';
import { addItem, canFit } from './InventorySystem';
import { pay } from './HouseSystem';

export function vehicles(s: GameState): VehicleState {
  if (!s.vehicles) s.vehicles = newVehicles();
  return s.vehicles;
}

export const riding = (s: GameState): VehicleDef | null => {
  const r = s.vehicles?.riding;
  return r ? VEHICLE_BY_ID[r] ?? null : null;
};

/** Pengali kecepatan saat ini (1 = jalan kaki). */
export const speedMul = (s: GameState): number => riding(s)?.speed ?? 1;

/** Tile yang bisa dilewati perahu: air dangkal, laut dalam, dan di bawah jembatan/dermaga. */
export function boatable(tx: number, ty: number): boolean {
  const ch = MAP.ground[ty]?.[tx];
  return ch === '~' || ch === 'W' || ch === 'b';
}

/** Tile terhalang untuk pemain dengan kendaraan sekarang (perahu: kebalikan dari darat). */
export function blockedFor(s: GameState, tx: number, ty: number): boolean {
  return riding(s)?.water ? !boatable(tx, ty) : isBlocked(tx, ty);
}

export function buyVehicle(s: GameState, id: string): string | null {
  const v = VEHICLE_BY_ID[id];
  if (!v) return 'Kendaraan tidak dikenal.';
  const st = vehicles(s);
  if (st.owned[id]) return `Kamu sudah punya ${v.name}.`;
  const err = pay(s, v.price, v.cost);
  if (err) return err;
  st.owned[id] = { color: 0 };
  if (v.storage > 0) while (st.cart.length < v.storage) st.cart.push(null);
  return null;
}

export function paint(s: GameState, id: string, color: number): string | null {
  const st = vehicles(s);
  const own = st.owned[id];
  if (!own) return 'Kamu belum punya kendaraan itu.';
  if (!Number.isInteger(color) || color < 0 || color >= VEHICLES.colors.length) return 'Warna tidak dikenal.';
  if (own.color === color) return 'Warnanya sudah itu.';
  if (s.gold < VEHICLES.paintPrice) return `Butuh ${VEHICLES.paintPrice}G.`;
  s.gold -= VEHICLES.paintPrice;
  own.color = color;
  return null;
}

const FRONT: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export interface MountResult {
  err: string | null;
  /** Tile baru pemain (naik/turun perahu memindahkan pemain satu tile). */
  to?: { x: number; y: number };
}

/** Naik kendaraan. tile = tile kaki pemain, facing = arah hadap. */
export function mount(s: GameState, id: string, tile: { x: number; y: number }, facing: string): MountResult {
  const st = vehicles(s);
  const v = VEHICLE_BY_ID[id];
  if (!v || !st.owned[id]) return { err: 'Kamu belum punya kendaraan itu.' };
  if (st.riding) return { err: 'Turun dulu dari kendaraanmu.' };
  if (MAP.ground[tile.y]?.[tile.x] === 'c') return { err: 'Kendaraan tidak bisa masuk gua.' };
  if (!v.water) {
    st.riding = id;
    return { err: null };
  }
  const [dx, dy] = FRONT[facing] ?? [0, 1];
  const fx = tile.x + dx;
  const fy = tile.y + dy;
  const ch = MAP.ground[tile.y]?.[tile.x];
  const fch = MAP.ground[fy]?.[fx];
  if (ch !== 'b' || (fch !== '~' && fch !== 'W')) return { err: 'Naik perahu dari dermaga, menghadap ke air.' };
  st.riding = id;
  return { err: null, to: { x: fx, y: fy } };
}

export function dismount(s: GameState, tile: { x: number; y: number }, facing: string): MountResult {
  const st = vehicles(s);
  const v = riding(s);
  if (!v) return { err: 'Kamu tidak sedang naik kendaraan.' };
  if (!v.water) {
    st.riding = null;
    return { err: null };
  }
  const [dx, dy] = FRONT[facing] ?? [0, 1];
  const fx = tile.x + dx;
  const fy = tile.y + dy;
  const fch = MAP.ground[fy]?.[fx];
  if (!fch || fch === '~' || fch === 'W' || isBlocked(fx, fy)) return { err: 'Turun dari perahu di dermaga atau pantai: hadapkan perahu ke daratan.' };
  st.riding = null;
  return { err: null, to: { x: fx, y: fy } };
}

// ---------- bak gerobak ----------
export function cartCap(s: GameState): number {
  return vehicles(s).owned.gerobak ? VEHICLE_BY_ID.gerobak.storage : 0;
}

export function cartPut(s: GameState, inv: number): string | null {
  if (riding(s)?.id !== 'gerobak') return 'Naik gerobak dulu.';
  const st = vehicles(s);
  while (st.cart.length < cartCap(s)) st.cart.push(null);
  const sl = s.inventory[inv];
  if (!sl) return 'Slot kosong.';
  const def = ITEMS[sl.id];
  if (def?.kind === 'tool') return 'Alat tidak bisa ditaruh di bak.';
  let j = def?.stackable ? st.cart.findIndex((c) => c?.id === sl.id) : -1;
  if (j < 0) j = st.cart.findIndex((c) => !c);
  if (j < 0) return 'Bak gerobak penuh.';
  if (st.cart[j]) st.cart[j]!.qty += sl.qty;
  else st.cart[j] = { ...sl };
  s.inventory[inv] = null;
  return null;
}

export function cartTake(s: GameState, j: number): string | null {
  if (riding(s)?.id !== 'gerobak') return 'Naik gerobak dulu.';
  const st = vehicles(s);
  const sl = st.cart[j];
  if (!sl) return 'Slot kosong.';
  if (!canFit(s, sl.id, sl.qty)) return 'Tas penuh!';
  addItem(s, sl.id, sl.qty);
  st.cart[j] = null;
  return null;
}

// ---------- pos perjalanan cepat ----------
export const POSTS = MAP.objects.posts;

export function ownedPosts(s: GameState): string[] {
  const own = new Set([...VEHICLES.posts.free, ...(s.posts ?? [])]);
  return POSTS.filter((p) => own.has(p.id)).map((p) => p.id);
}

/** Harga pos: makin jauh dari desa makin mahal (dibulatkan). */
export function postPrice(id: string): number {
  const p = POSTS.find((x) => x.id === id);
  if (!p || VEHICLES.posts.free.includes(id)) return 0;
  const home = POSTS.find((x) => x.id === VEHICLES.posts.free[0]) ?? p;
  const d = Math.abs(p.x - home.x) + Math.abs(p.y - home.y);
  const { base, perTile, round } = VEHICLES.posts;
  return Math.round((base + d * perTile) / round) * round;
}

/** Pos yang sedang didekati (berdiri dalam 1 tile dari tiang). */
export function postNear(tx: number, ty: number) {
  return POSTS.find((p) => Math.abs(p.x - tx) <= 1 && Math.abs(p.y - ty) <= 1) ?? null;
}

export const isPost = (tx: number, ty: number) => POSTS.some((p) => p.x === tx && p.y === ty);

export function buyPost(s: GameState, id: string): string | null {
  const p = POSTS.find((x) => x.id === id);
  if (!p) return 'Pos tidak dikenal.';
  if (ownedPosts(s).includes(id)) return 'Pos itu sudah kamu miliki.';
  const price = postPrice(id);
  if (s.gold < price) return `Butuh ${price}G.`;
  s.gold -= price;
  s.posts = [...(s.posts ?? []), id];
  return null;
}

/**
 * Pindah ke pos lain. from = tile pemain sekarang (harus dekat pos milik sendiri).
 * Mengembalikan tile tujuan (di bawah tiang pos).
 */
export function travel(s: GameState, from: { x: number; y: number }, id: string): MountResult {
  const here = postNear(from.x, from.y);
  const own = ownedPosts(s);
  if (!here || !own.includes(here.id)) return { err: 'Berdiri di dekat pos milikmu dulu.' };
  if (here.id === id) return { err: 'Kamu sudah di pos ini.' };
  const to = POSTS.find((p) => p.id === id);
  if (!to) return { err: 'Pos tidak dikenal.' };
  if (!own.includes(id)) return { err: `Beli pos ${to.name} dulu.` };
  if (riding(s)?.water) return { err: 'Turun dari perahu dulu.' };
  return { err: null, to: { x: to.x, y: to.y + 1 } };
}
