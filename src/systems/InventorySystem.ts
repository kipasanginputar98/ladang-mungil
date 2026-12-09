// Inventory: hotbar (slot 0..8) + tas. Fungsi murni di atas GameState.
import { BALANCE, ITEMS } from '../data';
import type { GameState, Slot } from '../core/state';
import { bus, EV } from '../core/events';

export const HOTBAR = BALANCE.hotbarSize;

function changed() {
  bus.emit(EV.INVENTORY_CHANGED);
}

/** Tambah item; mengembalikan jumlah yang tidak muat. */
export function addItem(s: GameState, id: string, qty: number): number {
  const def = ITEMS[id];
  if (!def) return qty;
  let left = qty;
  if (def.stackable) {
    for (const slot of s.inventory) {
      if (left <= 0) break;
      if (slot && slot.id === id && slot.qty < BALANCE.maxStack) {
        const n = Math.min(left, BALANCE.maxStack - slot.qty);
        slot.qty += n;
        left -= n;
      }
    }
  }
  for (let i = 0; i < s.inventory.length && left > 0; i++) {
    if (!s.inventory[i]) {
      const n = def.stackable ? Math.min(left, BALANCE.maxStack) : 1;
      s.inventory[i] = { id, qty: n };
      left -= n;
    }
  }
  changed();
  return left;
}

export function canFit(s: GameState, id: string, qty: number): boolean {
  const def = ITEMS[id];
  if (!def) return false;
  let room = 0;
  for (const slot of s.inventory) {
    if (!slot) room += def.stackable ? BALANCE.maxStack : 1;
    else if (def.stackable && slot.id === id) room += BALANCE.maxStack - slot.qty;
    if (room >= qty) return true;
  }
  return false;
}

export function removeAt(s: GameState, index: number, qty = 1): Slot | null {
  const slot = s.inventory[index];
  if (!slot) return null;
  const n = Math.min(qty, slot.qty);
  slot.qty -= n;
  if (slot.qty <= 0) s.inventory[index] = null;
  changed();
  return { id: slot.id, qty: n };
}

export function countItem(s: GameState, id: string): number {
  return s.inventory.reduce((a, sl) => a + (sl && sl.id === id ? sl.qty : 0), 0);
}

export function selectedSlot(s: GameState): Slot | null {
  return s.inventory[s.selected] ?? null;
}

export function select(s: GameState, i: number): void {
  s.selected = ((i % HOTBAR) + HOTBAR) % HOTBAR;
  changed();
}

export function swap(s: GameState, a: number, b: number): void {
  const A = s.inventory[a];
  const B = s.inventory[b];
  if (A && B && A.id === B.id && ITEMS[A.id]?.stackable) {
    const n = Math.min(A.qty, BALANCE.maxStack - B.qty);
    B.qty += n;
    A.qty -= n;
    s.inventory[a] = A.qty > 0 ? A : null;
  } else {
    s.inventory[a] = B;
    s.inventory[b] = A;
  }
  changed();
}
