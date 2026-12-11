// Toko benih dan kotak penjualan.
import { CROPS, FISH_BY_ID, FISHING, ITEMS, type ItemDef } from '../data';
import { CRAFT } from '../data';
import type { GameState } from '../core/state';
import { addItem, canFit, removeAt } from './InventorySystem';
import { seasonId } from './TimeSystem';
import { bus, EV } from '../core/events';
import { checkAch, track, unitPrice } from './ProgressSystem';

/** Benih yang dijual hari ini (hanya yang cocok dengan musim). */
export function shopStock(s: GameState): ItemDef[] {
  const season = seasonId(s);
  return CROPS.filter((c) => c.seasons.includes(season)).map((c) => ITEMS[`seed_${c.id}`]);
}

export function buy(s: GameState, id: string, qty = 1): string | null {
  const def = ITEMS[id];
  const cost = def.buyPrice * qty;
  if (s.gold < cost) return 'Uang tidak cukup.';
  if (!canFit(s, id, qty)) return 'Tas penuh!';
  s.gold -= cost;
  addItem(s, id, qty);
  bus.emit(EV.STATE_CHANGED);
  return null;
}

/** Batas jual harian (ikan langka/legenda, dsb). Infinity = tanpa batas. */
export function dailyCap(id: string): number {
  if (id.startsWith('fish_')) {
    const f = FISH_BY_ID[id.slice(5)];
    const cap = f ? FISHING.dailySellCap[f.rarity] : undefined;
    if (cap !== undefined) return cap;
  }
  const art = CRAFT.artisan.find((a) => a.id === id);
  if (art?.cap) return art.cap;
  return Infinity;
}

/** Sisa jatah jual hari ini untuk item ini. */
export function capLeft(s: GameState, id: string): number {
  const cap = dailyCap(id);
  if (cap === Infinity) return Infinity;
  const day = `${s.year}-${s.season}-${s.day}`;
  if (s.dailySold?.day !== day) s.dailySold = { day, counts: {} };
  return Math.max(0, cap - (s.dailySold.counts[id] ?? 0));
}

function recordSold(s: GameState, id: string, qty: number): void {
  if (dailyCap(id) === Infinity) return;
  capLeft(s, id);
  s.dailySold!.counts[id] = (s.dailySold!.counts[id] ?? 0) + qty;
}

export function sellAt(s: GameState, index: number, qty = 1): number {
  const slot = s.inventory[index];
  if (!slot) return 0;
  const def = ITEMS[slot.id];
  if (!def || def.sellPrice <= 0) return 0;
  qty = Math.min(qty, capLeft(s, slot.id));
  if (qty <= 0) return 0;
  const taken = removeAt(s, index, qty);
  if (!taken) return 0;
  recordSold(s, taken.id, taken.qty);
  const earned = unitPrice(s, taken.id) * taken.qty;
  track(s, 'earn', earned);
  s.gold += earned;
  s.stats.earned += earned;
  bus.emit(EV.STATE_CHANGED);
  return earned;
}

export const SHIPPABLE: ItemDef['kind'][] = ['crop', 'product', 'ore', 'forage', 'fish', 'junk', 'artisan'];

/** Masukkan satu tumpukan ke kotak penjualan (dibayar besok pagi). */
export function ship(s: GameState, index: number): string {
  const slot = s.inventory[index];
  if (!slot) return 'Pilih hasil panen dulu, lalu masukkan ke kotak.';
  const def = ITEMS[slot.id];
  if (!SHIPPABLE.includes(def.kind)) return 'Kotak ini untuk hasil panen, ternak, tambang, ikan, dan tanaman liar.';
  const left = capLeft(s, slot.id);
  if (left <= 0) return `Batas jual ${def.name} hari ini sudah habis (${dailyCap(slot.id)}/hari).`;
  const taken = removeAt(s, index, Math.min(slot.qty, left))!;
  recordSold(s, taken.id, taken.qty);
  const existing = s.shipping.find((x) => x.id === taken.id);
  if (existing) existing.qty += taken.qty;
  else s.shipping.push(taken);
  return `${taken.qty} ${def.name} masuk kotak. Dibayar besok pagi.`;
}

export function settleShipping(s: GameState): number {
  let total = 0;
  for (const sl of s.shipping) total += unitPrice(s, sl.id) * sl.qty;
  s.shipping = [];
  s.gold += total;
  s.stats.earned += total;
  checkAch(s);
  return total;
}
