// Tes rumah, peti, akuarium, dekorasi, dapur, kayu. Jalankan: npm test
import { describe, expect, it } from 'vitest';
import { HOUSE, MAP, REGION_BY_ID } from '../src/data';
import { newGameState, type GameState } from '../src/core/state';
import { aquaPut, chestCap, chestPut, chestTake, maxEnergyFor, pickFurniture, placeFurniture, upgradeHouse, yardAt } from '../src/systems/HouseSystem';
import { cook } from '../src/systems/CookingSystem';
import { chop, refreshWood } from '../src/systems/WoodSystem';
import { countItem } from '../src/systems/InventorySystem';

function rich(): GameState {
  const s = newGameState();
  s.gold = 100000;
  s.inventory[10] = { id: 'wood', qty: 999 };
  s.inventory[11] = { id: 'ore_stone', qty: 999 };
  s.inventory[12] = { id: 'ore_iron', qty: 99 };
  s.inventory[13] = { id: 'ore_gold', qty: 99 };
  s.inventory[14] = { id: 'ore_gem', qty: 9 };
  return s;
}

describe('rumah', () => {
  it('upgrade butuh uang dan bahan, membuka peti & menambah energi', () => {
    const s = newGameState();
    expect(upgradeHouse(s)).toMatch(/Butuh/);
    const r = rich();
    expect(chestCap(r)).toBe(0);
    expect(upgradeHouse(r)).toBeNull();
    expect(r.house!.tier).toBe(1);
    expect(r.maxEnergy).toBe(maxEnergyFor(r));
    expect(chestCap(r)).toBe(HOUSE.tiers[1].chest);
    expect(countItem(r, 'wood')).toBe(999 - 60);
  });

  it('peti menyimpan dan mengembalikan barang (alat tidak bisa)', () => {
    const s = rich();
    upgradeHouse(s);
    expect(chestPut(s, 0)).toMatch(/Alat/);
    expect(chestPut(s, 10)).toBeNull();
    expect(countItem(s, 'wood')).toBe(0);
    expect(chestTake(s, 0)).toBeNull();
    expect(countItem(s, 'wood')).toBe(939);
  });

  it('furnitur dalam rumah: batas ruangan, tidak bertumpuk, karpet boleh di bawah', () => {
    const s = newGameState();
    s.inventory[10] = { id: 'furn_meja', qty: 2 };
    s.inventory[11] = { id: 'furn_karpet', qty: 1 };
    s.inventory[12] = { id: 'furn_bangku', qty: 1 };
    expect(placeFurniture(s, 'room', 10, 5, 0)).toMatch(/muat/); // lebar 2 di kolom terakhir (ruang 6)
    expect(placeFurniture(s, 'room', 10, 0, 0)).toBeNull();
    expect(placeFurniture(s, 'room', 10, 1, 0)).toMatch(/Sudah/);
    expect(placeFurniture(s, 'room', 11, 0, 0)).toBeNull();
    expect(placeFurniture(s, 'room', 12, 2, 2)).toMatch(/halaman/);
    expect(pickFurniture(s, 'room', 0)).toBeNull();
    expect(countItem(s, 'furn_meja')).toBe(2);
  });

  it('dekorasi halaman hanya di halaman rumah sendiri', () => {
    const s = newGameState();
    const y = REGION_BY_ID.main.yard;
    s.inventory[10] = { id: 'furn_potbunga', qty: 2 };
    expect(placeFurniture(s, 'yard', 10, 30, 30)).toMatch(/halaman/);
    expect(placeFurniture(s, 'yard', 10, y.x, y.y)).toBeNull();
    expect(yardAt(s.house, y.x, y.y)).toBe(0);
  });

  it('akuarium terbuka di Rumah Batu; dapur memasak dari bahan termurah', () => {
    const s = rich();
    s.inventory[15] = { id: 'fish_arwana', qty: 1 };
    s.inventory[16] = { id: 'fish_teri', qty: 1 };
    expect(aquaPut(s, 15)).toMatch(/Rumah Batu/);
    upgradeHouse(s);
    upgradeHouse(s);
    expect(aquaPut(s, 15)).toBeNull();
    expect(s.house!.aquarium).toEqual(['arwana']);
    s.inventory[15] = { id: 'fish_arwana', qty: 1 };
    expect(cook(s, 'ikanbakar')).toBeNull();
    expect(countItem(s, 'fish_teri')).toBe(0); // teri lebih murah, dipakai duluan
    expect(countItem(s, 'fish_arwana')).toBe(1);
    expect(countItem(s, 'food_ikanbakar')).toBe(1);
  });
});

describe('kayu', () => {
  it('tunggul dipotong kapak beberapa kali lalu memberi kayu', () => {
    const s = newGameState();
    refreshWood(s);
    const p = MAP.objects.stumps[0];
    for (let i = 0; i < HOUSE.wood.hp - 1; i++) expect(chop(s, p.x, p.y, () => 0).ok).toBe(true);
    const r = chop(s, p.x, p.y, () => 0);
    expect(r.ok && r.broke).toBe(true);
    expect(countItem(s, 'wood')).toBe(HOUSE.wood.drop[0]);
    expect(chop(s, p.x, p.y, () => 0).ok).toBe(false);
  });
});
