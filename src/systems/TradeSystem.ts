// Tukar barang antar pemain (online). Logika murni: server memvalidasi dan menukar sekaligus (atomik).
import { ITEMS } from '../data';
import type { GameState } from '../core/state';
import { addItem, canFit, countItem } from './InventorySystem';

export interface Offer {
  items: { id: string; qty: number }[];
  gold: number;
}

export const TRADE = { maxStacks: 6, maxGold: 20000, inviteMs: 30000 };

export const emptyOffer = (): Offer => ({ items: [], gold: 0 });

export function tradeable(id: string): boolean {
  const d = ITEMS[id];
  return !!d && d.kind !== 'tool';
}

/** Rapikan tawaran dari client: id dikenal, jumlah bulat positif, tidak dobel. */
export function cleanOffer(raw: unknown): Offer | null {
  const o = raw as { items?: unknown; gold?: unknown };
  if (!o || typeof o !== 'object') return null;
  const gold = Math.floor(Number(o.gold ?? 0));
  if (!Number.isFinite(gold) || gold < 0 || gold > TRADE.maxGold) return null;
  if (!Array.isArray(o.items) || o.items.length > TRADE.maxStacks) return null;
  const map = new Map<string, number>();
  for (const it of o.items as { id?: unknown; qty?: unknown }[]) {
    const id = typeof it?.id === 'string' ? it.id : '';
    const qty = Math.floor(Number(it?.qty));
    if (!tradeable(id) || !Number.isFinite(qty) || qty <= 0 || qty > 999) return null;
    map.set(id, (map.get(id) ?? 0) + qty);
  }
  return { items: [...map].map(([id, qty]) => ({ id, qty })), gold };
}

export function checkOffer(s: GameState, o: Offer): string | null {
  if (o.gold > s.gold) return 'Uang tidak cukup untuk tawaran ini.';
  for (const it of o.items) {
    if (!tradeable(it.id)) return `${ITEMS[it.id]?.name ?? it.id} tidak bisa ditukar.`;
    if (countItem(s, it.id) < it.qty) return `Barang tidak cukup: ${ITEMS[it.id].name}.`;
  }
  return null;
}

function take(s: GameState, id: string, qty: number): void {
  for (let i = s.inventory.length - 1; i >= 0 && qty > 0; i--) {
    const sl = s.inventory[i];
    if (!sl || sl.id !== id) continue;
    const n = Math.min(qty, sl.qty);
    sl.qty -= n;
    qty -= n;
    if (sl.qty <= 0) s.inventory[i] = null;
  }
}

function fits(s: GameState, items: Offer['items']): boolean {
  const sim = { ...s, inventory: s.inventory.map((x) => (x ? { ...x } : null)) } as GameState;
  for (const it of items) {
    if (!canFit(sim, it.id, it.qty)) return false;
    addItem(sim, it.id, it.qty);
  }
  return true;
}

/** Tukar dua arah: diperiksa semua dulu, baru diubah. null = berhasil. */
export function executeTrade(a: GameState, oa: Offer, b: GameState, ob: Offer): string | null {
  const ea = checkOffer(a, oa);
  if (ea) return ea;
  const eb = checkOffer(b, ob);
  if (eb) return eb;
  if (!oa.items.length && !ob.items.length && !oa.gold && !ob.gold) return 'Tawaran masih kosong.';
  // simulasikan: lepas barang sendiri lalu cek muat
  const simA = { ...a, inventory: a.inventory.map((x) => (x ? { ...x } : null)) } as GameState;
  const simB = { ...b, inventory: b.inventory.map((x) => (x ? { ...x } : null)) } as GameState;
  for (const it of oa.items) take(simA, it.id, it.qty);
  for (const it of ob.items) take(simB, it.id, it.qty);
  if (!fits(simA, ob.items)) return 'Tas pemain pertama penuh.';
  if (!fits(simB, oa.items)) return 'Tas pemain kedua penuh.';
  for (const it of oa.items) take(a, it.id, it.qty);
  for (const it of ob.items) take(b, it.id, it.qty);
  for (const it of ob.items) addItem(a, it.id, it.qty);
  for (const it of oa.items) addItem(b, it.id, it.qty);
  a.gold += ob.gold - oa.gold;
  b.gold += oa.gold - ob.gold;
  return null;
}

export function offerText(o: Offer): string {
  const parts = o.items.map((it) => `${ITEMS[it.id]?.name ?? it.id} x${it.qty}`);
  if (o.gold) parts.push(`${o.gold}G`);
  return parts.join(', ') || '(kosong)';
}
