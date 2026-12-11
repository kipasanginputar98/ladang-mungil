import { describe, expect, it } from 'vitest';
import { newGameState } from '../src/core/state';
import { checkOffer, cleanOffer, executeTrade } from '../src/systems/TradeSystem';
import { countItem } from '../src/systems/InventorySystem';

const mk = () => {
  const s = newGameState();
  s.gold = 1000;
  return s;
};

describe('tukar barang', () => {
  it('membersihkan tawaran dari client', () => {
    expect(cleanOffer({ items: [{ id: 'wood', qty: 3 }, { id: 'wood', qty: 2 }], gold: 5 })).toEqual({ items: [{ id: 'wood', qty: 5 }], gold: 5 });
    expect(cleanOffer({ items: [{ id: 'hoe', qty: 1 }], gold: 0 })).toBeNull(); // alat tidak bisa ditukar
    expect(cleanOffer({ items: [{ id: 'xxx', qty: 1 }], gold: 0 })).toBeNull();
    expect(cleanOffer({ items: [{ id: 'wood', qty: -1 }], gold: 0 })).toBeNull();
    expect(cleanOffer({ items: [], gold: -5 })).toBeNull();
    expect(cleanOffer({ items: [], gold: 1e9 })).toBeNull();
    expect(cleanOffer({ items: Array(7).fill({ id: 'wood', qty: 1 }), gold: 0 })).toBeNull();
  });
  it('tidak bisa menawarkan yang tidak dimiliki', () => {
    const s = mk();
    expect(checkOffer(s, { items: [{ id: 'wood', qty: 1 }], gold: 0 })).toMatch(/tidak cukup/);
    expect(checkOffer(s, { items: [], gold: 5000 })).toMatch(/Uang/);
  });
  it('tukar dua arah sekaligus, total barang & uang tetap', () => {
    const a = mk();
    const b = mk();
    a.inventory[10] = { id: 'wood', qty: 20 };
    b.inventory[10] = { id: 'telur', qty: 4 };
    expect(executeTrade(a, { items: [{ id: 'wood', qty: 15 }], gold: 0 }, b, { items: [{ id: 'telur', qty: 4 }], gold: 100 })).toBeNull();
    expect(countItem(a, 'wood')).toBe(5);
    expect(countItem(b, 'wood')).toBe(15);
    expect(countItem(a, 'telur')).toBe(4);
    expect(countItem(b, 'telur')).toBe(0);
    expect(a.gold + b.gold).toBe(2000);
    expect(a.gold).toBe(1100);
  });
  it('gagal tanpa mengubah apa pun kalau tas penuh atau barang hilang', () => {
    const a = mk();
    const b = mk();
    a.inventory[10] = { id: 'wood', qty: 5 };
    b.inventory = b.inventory.map((_, i) => ({ id: `crop_lobak`, qty: 999 + i * 0 })) as typeof b.inventory;
    b.inventory = b.inventory.map(() => ({ id: 'ore_stone', qty: 999 }));
    const before = JSON.stringify([a.inventory, b.inventory, a.gold, b.gold]);
    expect(executeTrade(a, { items: [{ id: 'wood', qty: 5 }], gold: 0 }, b, { items: [], gold: 10 })).toMatch(/penuh/);
    expect(JSON.stringify([a.inventory, b.inventory, a.gold, b.gold])).toBe(before);
    expect(executeTrade(a, { items: [{ id: 'wood', qty: 9 }], gold: 0 }, b, { items: [], gold: 0 })).toMatch(/tidak cukup/);
  });
});
