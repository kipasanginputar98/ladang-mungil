// Tes tambang dan tanaman liar. Jalankan: npm test
import { describe, expect, it } from 'vitest';
import { FORAGE, MAP, MINING } from '../src/data';
import { newGameState } from '../src/core/state';
import { mineHit, refreshMine, spotAt, upgradePickaxe } from '../src/systems/MiningSystem';
import { eatSelected, pickForage, refreshForage } from '../src/systems/ForageSystem';
import { countItem } from '../src/systems/InventorySystem';

const fixed = (v: number) => () => v;
const spot = MAP.objects.cave.spots[0];

describe('tambang', () => {
  it('membuat batu di semua titik dan tidak mengulang di hari yang sama', () => {
    const s = newGameState();
    expect(refreshMine(s, fixed(0))).toBe(true);
    expect(Object.keys(s.mine!.nodes)).toHaveLength(MAP.objects.cave.spots.length);
    expect(s.mine!.nodes[0].ore).toBe('stone');
    expect(refreshMine(s, fixed(0.99))).toBe(false);
    s.day += 1;
    expect(refreshMine(s, fixed(0.99))).toBe(true);
    expect(s.mine!.nodes[0].ore).toBe('gem');
  });

  it('memukul memakai energi dan memecah batu sesuai HP', () => {
    const s = newGameState();
    refreshMine(s, fixed(0)); // batu biasa, HP 2
    expect(spotAt(spot.x, spot.y)).toBe(0);
    const r1 = mineHit(s, spot.x, spot.y, fixed(0));
    expect(r1.ok && !r1.broke).toBe(true);
    expect(s.energy).toBe(100 - MINING.energyPerHit);
    const r2 = mineHit(s, spot.x, spot.y, fixed(0));
    expect(r2.ok && r2.broke).toBe(true);
    expect(countItem(s, 'ore_stone')).toBe(1);
    expect(s.mine!.nodes[0]).toBeUndefined();
  });

  it('bijih butuh level beliung yang cukup', () => {
    const s = newGameState();
    refreshMine(s, fixed(0.99)); // permata, level 3
    const r = mineHit(s, spot.x, spot.y, fixed(0));
    expect(r.ok).toBe(false);
    expect(s.energy).toBe(100);
  });

  it('tidak bisa memukul saat energi habis', () => {
    const s = newGameState();
    refreshMine(s, fixed(0));
    s.energy = 1;
    expect(mineHit(s, spot.x, spot.y, fixed(0)).ok).toBe(false);
  });

  it('upgrade beliung butuh uang dan bijih', () => {
    const s = newGameState();
    s.gold = 5000;
    expect(upgradePickaxe(s)).toMatch(/Butuh 10/);
    s.inventory[10] = { id: 'ore_copper', qty: 12 };
    expect(upgradePickaxe(s)).toBeNull();
    expect(s.pickaxe).toBe(2);
    expect(s.gold).toBe(4000);
    expect(countItem(s, 'ore_copper')).toBe(2);
  });
});

describe('tanaman liar', () => {
  it('muncul sesuai musim, maksimal per area', () => {
    const s = newGameState();
    s.season = 3; // dingin: jamur, herbal
    const f = refreshForage(s, undefined, Math.random);
    const ids = Object.values(f.items);
    expect(ids.length).toBeLessThanOrEqual(FORAGE.perArea * MAP.objects.forage.length);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(['jamur', 'herbal']).toContain(id);
    expect(refreshForage(s, f, Math.random)).toBe(f);
  });

  it('siapa cepat dia dapat', () => {
    const a = newGameState();
    const b = newGameState();
    const shared = refreshForage(a, undefined, fixed(0));
    a.forage = shared;
    b.forage = shared;
    const [k] = Object.keys(shared.items);
    const [x, y] = k.split(',').map(Number);
    expect(pickForage(a, x, y).ok).toBe(true);
    expect(pickForage(b, x, y).ok).toBe(false);
  });

  it('daun herbal menambah energi saat dimakan', () => {
    const s = newGameState();
    s.energy = 50;
    s.inventory[0] = { id: 'wild_herbal', qty: 2 };
    s.selected = 0;
    const r = eatSelected(s);
    expect(r?.ok).toBe(true);
    expect(s.energy).toBe(65);
    expect(s.inventory[0]?.qty).toBe(1);
  });
});
