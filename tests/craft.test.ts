import { describe, expect, it } from 'vitest';
import { newGameState } from '../src/core/state';
import { absMinute, addBuff, buildMachine, collectMachine, craft, hasBuff, machines, startMachine, toolEnergy, upgradeTool, canCapacity } from '../src/systems/CraftSystem';
import { eatSelected } from '../src/systems/ForageSystem';
import { dailyCap } from '../src/systems/EconomySystem';
import { CRAFT, ITEMS } from '../src/data';

const st = () => {
  const s = newGameState();
  s.gold = 50000;
  s.inventory[9] = { id: 'wood', qty: 200 };
  s.inventory[10] = { id: 'ore_stone', qty: 100 };
  s.inventory[11] = { id: 'ore_copper', qty: 40 };
  s.inventory[12] = { id: 'susu', qty: 2 };
  return s;
};

describe('mesin pengolah', () => {
  it('bangun, isi, tunggu jam game, ambil', () => {
    const s = st();
    expect(buildMachine(s, 'pembuatkeju')).toBeNull();
    expect(startMachine(s, 0, 0)).toBeNull();
    expect(s.inventory[12]!.qty).toBe(1);
    expect(collectMachine(s, 0)).toMatch(/Belum/);
    s.minute += 360;
    expect(collectMachine(s, 0)).toBeNull();
    expect(s.inventory.some((x) => x?.id === 'art_keju')).toBe(true);
  });
  it('waktu absolut tetap urut melewati tengah malam dan ganti hari', () => {
    const s = newGameState();
    s.minute = 1500;
    const a = absMinute(s);
    s.day += 1;
    s.minute = 360;
    expect(absMinute(s)).toBeGreaterThan(a);
  });
  it('maksimal per jenis mesin dan bahan harus cukup', () => {
    const s = st();
    for (let i = 0; i < CRAFT.maxPerMachine; i++) expect(buildMachine(s, 'mesinmayo')).toBeNull();
    expect(buildMachine(s, 'mesinmayo')).toMatch(/Maksimal/);
    expect(startMachine(s, 0, 0)).toMatch(/Butuh/);
    expect(machines(s).length).toBe(CRAFT.maxPerMachine);
  });
  it('harga olahan ~1.2x bahan (tidak bisa dieksploitasi)', () => {
    for (const m of CRAFT.machines)
      for (const r of m.recipes) {
        const out = ITEMS[r.out].sellPrice;
        if (!out) continue;
        const inp = Object.entries(r.in).reduce((n, [k, q]) => n + (ITEMS[k]?.sellPrice ?? 0) * q, 0);
        expect(out / inp).toBeGreaterThan(1.05);
        expect(out / inp).toBeLessThan(1.35);
      }
    expect(dailyCap('art_kain')).toBe(6);
  });
});

describe('meja kerja & upgrade alat', () => {
  it('tungku -> batangan -> upgrade cangkul berantai', () => {
    const s = st();
    expect(upgradeTool(s, 'hoe')).not.toBeNull();
    buildMachine(s, 'tungku');
    for (let i = 0; i < 3; i++) {
      expect(startMachine(s, 0, 0)).toBeNull();
      s.minute += 120;
      expect(collectMachine(s, 0)).toBeNull();
    }
    expect(upgradeTool(s, 'hoe')).toBeNull();
    expect(toolEnergy(s, 'hoe', 2)).toBe(1);
    expect(upgradeTool(s, 'hoe')).toMatch(/Batangan Besi/);
    expect(canCapacity(s, 20)).toBe(20);
  });
  it('kerajinan pakai bahan "apa saja"', () => {
    const s = st();
    expect(craft(s, 'umpan')).toMatch(/Butuh/);
    s.inventory[13] = { id: 'wild_jamur', qty: 1 };
    expect(craft(s, 'umpan')).toBeNull();
    expect(s.inventory.find((x) => x?.id === 'bait_cacing')?.qty).toBe(5);
  });
});

describe('efek masakan', () => {
  it('makan memberi efek yang habis setelah waktunya', () => {
    const s = st();
    s.inventory[0] = { id: 'food_nasipadang', qty: 1 };
    s.selected = 0;
    s.energy = 10;
    const r = eatSelected(s);
    expect(r?.ok).toBe(true);
    expect(hasBuff(s, 'hemat')).toBe(true);
    expect(toolEnergy(s, 'hoe', 2)).toBe(1);
    s.minute += 400;
    expect(hasBuff(s, 'hemat')).toBe(false);
    addBuff(s, 'cepat', 10);
    expect(hasBuff(s, 'cepat')).toBe(true);
  });
});
