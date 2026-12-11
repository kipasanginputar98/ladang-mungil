// Rumah: tingkat, furnitur (dalam & halaman), peti, akuarium, izin kunjungan. Logika murni (client & server).
import { BALANCE, FISH_BY_ID, FURN_BY_ID, HOUSE, ITEMS, REGION_BY_ID, REGIONS, type HouseTier } from '../data';
import { newHouse, type GameState, type HouseState, type Placed } from '../core/state';
import { addItem, canFit, countItem, removeAt } from './InventorySystem';
import { myRegionId } from './RegionSystem';

export function house(s: GameState): HouseState {
  if (!s.house) s.house = newHouse();
  return s.house;
}

export function tierOf(s: GameState): HouseTier {
  return HOUSE.tiers[Math.max(0, Math.min(HOUSE.tiers.length - 1, s.house?.tier ?? 0))];
}

export function nextTier(s: GameState): HouseTier | null {
  return HOUSE.tiers[tierOf(s).tier + 1] ?? null;
}

export function has(s: GameState, feature: string): boolean {
  for (const t of HOUSE.tiers) if (t.tier <= tierOf(s).tier && t.unlocks.includes(feature)) return true;
  return false;
}

export function chestCap(s: GameState): number {
  const h = house(s);
  let cap = tierOf(s).chest;
  if (cap > 0) for (let i = 0; i < h.chestLv; i++) cap += HOUSE.chestUpgrades[i]?.slots ?? 0;
  return cap;
}

/** Energi maksimal sesuai kenyamanan kamar tidur. */
export function maxEnergyFor(s: GameState): number {
  return BALANCE.maxEnergy + tierOf(s).energy;
}

/** Cek & bayar biaya (uang + bahan). null = berhasil. */
export function pay(s: GameState, price: number, cost: Record<string, number> = {}): string | null {
  if (s.gold < price) return `Butuh ${price}G.`;
  for (const [id, n] of Object.entries(cost)) if (countItem(s, id) < n) return `Butuh ${n} ${ITEMS[id]?.name ?? id} (punya ${countItem(s, id)}).`;
  s.gold -= price;
  for (const [id, n] of Object.entries(cost)) {
    let left = n;
    for (let i = 0; i < s.inventory.length && left > 0; i++) {
      const sl = s.inventory[i];
      if (!sl || sl.id !== id) continue;
      const take = Math.min(left, sl.qty);
      sl.qty -= take;
      left -= take;
      if (sl.qty <= 0) s.inventory[i] = null;
    }
  }
  return null;
}

export function upgradeHouse(s: GameState): string | null {
  const next = nextTier(s);
  if (!next) return 'Rumah sudah paling besar.';
  const err = pay(s, next.price ?? 0, next.cost);
  if (err) return err;
  const h = house(s);
  h.tier = next.tier;
  resizeChest(s);
  s.maxEnergy = maxEnergyFor(s);
  s.energy = Math.min(s.maxEnergy, s.energy + next.energy);
  return null;
}

function resizeChest(s: GameState): void {
  const h = house(s);
  const cap = chestCap(s);
  while (h.chest.length < cap) h.chest.push(null);
}

export function nextChestUpgrade(s: GameState) {
  if (tierOf(s).chest <= 0) return null;
  return HOUSE.chestUpgrades[house(s).chestLv] ?? null;
}

export function upgradeChest(s: GameState): string | null {
  const up = nextChestUpgrade(s);
  if (!up) return tierOf(s).chest <= 0 ? 'Peti terbuka di Rumah Kayu.' : 'Peti sudah paling besar.';
  const err = pay(s, up.price, up.cost);
  if (err) return err;
  house(s).chestLv += 1;
  resizeChest(s);
  return null;
}

/** Pindahkan satu tumpukan dari tas ke peti. */
export function chestPut(s: GameState, inv: number): string | null {
  if (chestCap(s) <= 0) return 'Peti terbuka di Rumah Kayu.';
  const h = house(s);
  resizeChest(s);
  const sl = s.inventory[inv];
  if (!sl) return 'Slot kosong.';
  if (ITEMS[sl.id]?.kind === 'tool') return 'Alat tidak bisa disimpan di peti.';
  const def = ITEMS[sl.id];
  let j = def?.stackable ? h.chest.findIndex((c) => c?.id === sl.id) : -1;
  if (j < 0) j = h.chest.findIndex((c) => !c);
  if (j < 0) return 'Peti penuh.';
  if (h.chest[j]) h.chest[j]!.qty += sl.qty;
  else h.chest[j] = { ...sl };
  s.inventory[inv] = null;
  return null;
}

export function chestTake(s: GameState, j: number): string | null {
  const h = house(s);
  const sl = h.chest[j];
  if (!sl) return 'Slot kosong.';
  if (!canFit(s, sl.id, sl.qty)) return 'Tas penuh!';
  addItem(s, sl.id, sl.qty);
  h.chest[j] = null;
  return null;
}

export function roomSize(s: GameState): [number, number] {
  return tierOf(s).room;
}

/** Furnitur menempati petak (x..x+w-1, y). Karpet (floor) boleh ditumpuk benda lain. */
function overlaps(list: Placed[], id: string, x: number, y: number, skip = -1): boolean {
  const f = FURN_BY_ID[id];
  return list.some((p, i) => {
    if (i === skip || p.y !== y) return false;
    const g = FURN_BY_ID[p.id];
    if (!g || !!g.floor !== !!f.floor) return false;
    return x < p.x + g.w && p.x < x + f.w;
  });
}

export function yardRect(s: GameState) {
  return (REGION_BY_ID[myRegionId(s)] ?? REGIONS[0]).yard;
}

/** Taruh furnitur dari tas. where = 'room' (koordinat ruangan) atau 'yard' (koordinat dunia). */
export function placeFurniture(s: GameState, where: 'room' | 'yard', inv: number, x: number, y: number): string | null {
  const sl = s.inventory[inv];
  if (!sl || !sl.id.startsWith('furn_')) return 'Pilih perabot dulu.';
  const id = sl.id.slice(5);
  const f = FURN_BY_ID[id];
  if (!f) return 'Perabot tidak dikenal.';
  if (where === 'room' && f.place === 'out') return `${f.name} hanya untuk halaman.`;
  if (where === 'yard' && f.place === 'in') return `${f.name} hanya untuk dalam rumah.`;
  x = Math.floor(x);
  y = Math.floor(y);
  const h = house(s);
  if (where === 'room') {
    const [w, hh] = roomSize(s);
    if (x < 0 || y < 0 || x + f.w > w || y >= hh) return 'Tidak muat di situ.';
    if (h.room.length >= w * hh) return 'Ruangan penuh.';
    if (overlaps(h.room, id, x, y)) return 'Sudah ada perabot di situ.';
    h.room.push({ id, x, y });
  } else {
    const r = yardRect(s);
    if (x < r.x || y < r.y || x + f.w > r.x + r.w || y >= r.y + r.h) return 'Hanya di halaman rumahmu.';
    if (h.yard.length >= 20) return 'Halaman penuh (maks. 20).';
    if (overlaps(h.yard, id, x, y)) return 'Sudah ada dekorasi di situ.';
    h.yard.push({ id, x, y });
  }
  removeAt(s, inv, 1);
  return null;
}

export function pickFurniture(s: GameState, where: 'room' | 'yard', idx: number): string | null {
  const h = house(s);
  const list = where === 'room' ? h.room : h.yard;
  const p = list[idx];
  if (!p) return 'Tidak ada perabot.';
  if (!canFit(s, `furn_${p.id}`, 1)) return 'Tas penuh!';
  list.splice(idx, 1);
  addItem(s, `furn_${p.id}`, 1);
  return null;
}

/** Furnitur halaman di petak dunia ini (indeks), atau -1. */
export function yardAt(h: HouseState | undefined, x: number, y: number): number {
  if (!h) return -1;
  return h.yard.findIndex((p) => {
    const f = FURN_BY_ID[p.id];
    return !f?.floor && p.y === y && x >= p.x && x < p.x + (f?.w ?? 1);
  });
}

export function aquaCap(s: GameState): number {
  return tierOf(s).aquarium;
}

export function aquaPut(s: GameState, inv: number): string | null {
  const cap = aquaCap(s);
  if (cap <= 0) return 'Akuarium terbuka di Rumah Batu.';
  const sl = s.inventory[inv];
  if (!sl || !sl.id.startsWith('fish_') || !FISH_BY_ID[sl.id.slice(5)]) return 'Pilih ikan dulu.';
  const h = house(s);
  if (h.aquarium.length >= cap) return 'Akuarium penuh.';
  h.aquarium.push(sl.id.slice(5));
  removeAt(s, inv, 1);
  return null;
}

export function aquaTake(s: GameState, k: number): string | null {
  const h = house(s);
  const id = h.aquarium[k];
  if (!id) return 'Tidak ada ikan.';
  if (!canFit(s, `fish_${id}`, 1)) return 'Tas penuh!';
  h.aquarium.splice(k, 1);
  addItem(s, `fish_${id}`, 1);
  return null;
}
