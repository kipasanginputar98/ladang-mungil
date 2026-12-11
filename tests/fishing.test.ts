// Tes memancing, cuaca, dan batas jual harian. Jalankan: npm test
import { describe, expect, it } from 'vitest';
import { FISHING } from '../src/data';
import { newGameState, type GameState } from '../src/core/state';
import { available, castLine, equipTackle, hookFish, minReelMs, reelFish, upgradeRod, zoneAt } from '../src/systems/FishingSystem';
import { newMinigame, stepMinigame } from '../src/systems/FishMinigame';
import { capLeft, sellAt, ship } from '../src/systems/EconomySystem';
import { countItem } from '../src/systems/InventorySystem';
import { rainWater, timeSlot, weatherFor } from '../src/systems/WeatherSystem';

const fixed = (v: number) => () => v;
// danau: berdiri di (25,20) menghadap air (26,20)
const LAKE = { x: 26, y: 20 };
const FEET = { x: 25, y: 20 };

function angler(): GameState {
  const s = newGameState();
  s.selected = s.inventory.findIndex((x) => x?.id === 'rod');
  s.seed = 1;
  return s;
}

describe('zona air', () => {
  it('mengenali danau, sungai, laut, dan laut dalam', () => {
    expect(zoneAt(LAKE.x, LAKE.y)).toBe('danau');
    expect(zoneAt(65, 40)).toBe('sungai');
    expect(zoneAt(10, 103)).toBe('laut');
    expect(zoneAt(10, 108)).toBe('lautdalam');
    expect(zoneAt(5, 5)).toBeNull();
  });
});

describe('memancing', () => {
  it('lempar butuh joran, air yang dekat, dan energi', () => {
    const s = angler();
    expect(castLine(s, LAKE.x, LAKE.y, { x: 20, y: 20 }, 0, fixed(0.5)).ok).toBe(false);
    expect(castLine(s, 10, 88, { x: 10, y: 87 }, 0, fixed(0.5)).ok).toBe(false); // laut dalam tanpa perahu
    s.selected = 0;
    expect(castLine(s, LAKE.x, LAKE.y, FEET, 0, fixed(0.5)).ok).toBe(false);
    s.selected = s.inventory.findIndex((x) => x?.id === 'rod');
    const e0 = s.energy;
    const r = castLine(s, LAKE.x, LAKE.y, FEET, 1000, fixed(0.5));
    expect(r.ok).toBe(true);
    expect(s.energy).toBe(e0 - FISHING.rods[0].energy);
  });

  it('memeriksa waktu gigit dan durasi minigame (anti curang)', () => {
    const s = angler();
    const r = castLine(s, LAKE.x, LAKE.y, FEET, 0, fixed(0.5));
    if (!r.ok) throw new Error(r.msg);
    const sess = r.session;
    expect(hookFish(s, { ...sess }, sess.biteAt - 2000).ok).toBe(false); // terlalu cepat
    expect(hookFish(s, { ...sess }, sess.biteAt + 5000).ok).toBe(false); // terlambat
    expect(hookFish(s, sess, sess.biteAt + 200).ok).toBe(true);
    // menang "instan" ditolak
    const tooFast = reelFish(s, { ...sess }, true, sess.hookAt! + 300, fixed(0.5));
    expect(tooFast.ok).toBe(false);
    const good = reelFish(s, sess, true, sess.hookAt! + minReelMs() + 100, fixed(0.5));
    expect(good.ok).toBe(true);
    expect(countItem(s, good.item!)).toBe(1);
    if (!sess.catch.startsWith('junk_')) expect(s.fishing!.book[sess.catch].n).toBe(1);
  });

  it('minigame tidak bisa dimenangkan lebih cepat dari batas server', () => {
    const g = newMinigame({ diff: 1, move: 'tenang', rarity: 'umum', bar: 1 }, fixed(0.5));
    let t = 0;
    while (!g.done && t < 30) {
      stepMinigame(g, 0.016, true, fixed(0.5));
      t += 0.016;
    }
    expect(g.done).toBe('won');
    expect(t * 1000).toBeGreaterThanOrEqual(minReelMs() * 0.85 - 150);
  });

  it('ikan tergantung musim, cuaca, dan jam', () => {
    const s = angler();
    s.minute = 8 * 60; // pagi
    expect(available(s, 'danau').some((f) => f.id === 'lele')).toBe(false);
    s.minute = 21 * 60; // malam
    expect(available(s, 'danau').some((f) => f.id === 'lele')).toBe(true);
    expect(timeSlot(21 * 60)).toBe('malam');
  });

  it('umpan dipasang dan habis satu per lempar; joran bisa di-upgrade', () => {
    const s = angler();
    const rod = s.selected;
    s.inventory[8] = { id: 'bait_cacing', qty: 2 };
    s.selected = 8;
    expect(equipTackle(s).ok).toBe(true);
    s.selected = rod;
    castLine(s, LAKE.x, LAKE.y, FEET, 0, fixed(0.5));
    expect(countItem(s, 'bait_cacing')).toBe(1);
    expect(upgradeRod(s)).toMatch(/Uang|Butuh/);
    s.gold = 5000;
    s.inventory[9] = { id: 'ore_copper', qty: 5 };
    expect(upgradeRod(s)).toBeNull();
    expect(s.fishing!.rod).toBe(2);
    expect(countItem(s, 'ore_copper')).toBe(0);
  });
});

describe('batas jual harian', () => {
  it('ikan legenda dibatasi per hari, besok jatah kembali', () => {
    const s = newGameState();
    s.inventory[8] = { id: 'fish_arwana', qty: 5 };
    expect(capLeft(s, 'fish_arwana')).toBe(2);
    expect(sellAt(s, 8, 5)).toBe(2 * 600);
    expect(capLeft(s, 'fish_arwana')).toBe(0);
    expect(sellAt(s, 8, 1)).toBe(0);
    expect(ship(s, 8)).toMatch(/Batas/);
    s.day += 1;
    expect(capLeft(s, 'fish_arwana')).toBe(2);
    expect(capLeft(s, 'fish_mujair')).toBe(Infinity);
  });
});

describe('cuaca', () => {
  it('deterministik dan hari pertama cerah; hujan menyiram ladang', () => {
    expect(weatherFor(5, 1, 0, 1)).toBe('cerah');
    expect(weatherFor(5, 1, 0, 9)).toBe(weatherFor(5, 1, 0, 9));
    const s = newGameState();
    s.plots['5,11'] = { watered: false, crop: null };
    let found = false;
    for (let d = 2; d < 28 && !found; d++) {
      s.day = d;
      if (weatherFor(s.seed!, s.year, s.season, d) !== 'cerah') found = rainWater(s);
    }
    expect(found).toBe(true);
    expect(s.plots['5,11'].watered).toBe(true);
  });
});
