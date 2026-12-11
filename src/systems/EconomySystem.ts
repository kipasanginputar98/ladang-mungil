// Toko benih dan kotak penjualan.
import { CROPS, ITEMS, type ItemDef } from '../data';
import type { GameState } from '../core/state';
import { addItem, canFit, removeAt } from './InventorySystem';
import { seasonId } from './TimeSystem';
import { bus, EV } from '../core/events';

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

export function sellAt(s: GameState, index: number, qty = 1): number {
  const slot = s.inventory[index];
  if (!slot) return 0;
  const def = ITEMS[slot.id];
  if (!def || def.sellPrice <= 0) return 0;
  const taken = removeAt(s, index, qty);
  if (!taken) return 0;
  const earned = def.sellPrice * taken.qty;
  s.gold += earned;
  s.stats.earned += earned;
  bus.emit(EV.STATE_CHANGED);
  return earned;
}

/** Masukkan satu tumpukan ke kotak penjualan (dibayar besok pagi). */
export function ship(s: GameState, index: number): string {
  const slot = s.inventory[index];
  if (!slot) return 'Pilih hasil panen dulu, lalu masukkan ke kotak.';
  const def = ITEMS[slot.id];
  if (def.kind !== 'crop' && def.kind !== 'product' && def.kind !== 'ore' && def.kind !== 'forage') return 'Kotak ini untuk hasil panen, ternak, tambang, dan tanaman liar.';
  const taken = removeAt(s, index, slot.qty)!;
  const existing = s.shipping.find((x) => x.id === taken.id);
  if (existing) existing.qty += taken.qty;
  else s.shipping.push(taken);
  return `${taken.qty} ${def.name} masuk kotak. Dibayar besok pagi.`;
}

export function settleShipping(s: GameState): number {
  let total = 0;
  for (const sl of s.shipping) total += (ITEMS[sl.id]?.sellPrice ?? 0) * sl.qty;
  s.shipping = [];
  s.gold += total;
  s.stats.earned += total;
  return total;
}
