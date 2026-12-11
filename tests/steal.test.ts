// Tes logika masa panen dan pencurian (mode online). Jalankan: npm test
import { describe, expect, it } from 'vitest';
import { ONLINE } from '../src/data';
import { newGameState, type CropState, type Plot } from '../src/core/state';
import { harvest } from '../src/systems/FarmSystem';
import {
  ageRipe,
  applySteal,
  baseYield,
  canSteal,
  exclusiveLeftMs,
  failChance,
  freshLog,
  gardenCap,
  markRipe,
  ripenAll,
  rollSteal,
  type StealCheck,
} from '../src/systems/StealSystem';

const MIN = 60_000;
const HOUR = 60 * MIN;
const ripe = (id = 'lobak'): CropState => ({ id, stage: 4, daysInStage: 0, withered: false });

function check(over: Partial<StealCheck> = {}): StealCheck {
  const now = 10 * HOUR;
  const crop = ripe();
  markRipe(crop, now - 20 * MIN); // matang 20 menit lalu
  return {
    now,
    rules: { allowSteal: true, exclusiveMin: 10 },
    crop,
    thiefId: 'pencuri',
    ownerId: 'pemilik',
    ownerJoinedAt: now - 2 * HOUR,
    ownerDefense: {},
    thiefLog: freshLog('1-0-1'),
    ownerLog: freshLog('1-0-1'),
    ...over,
  };
}

describe('masa panen', () => {
  it('menandai tanaman matang dengan hasil sesuai data', () => {
    const c = ripe('lobak');
    markRipe(c, 1000);
    expect(c.ripeAt).toBe(1000);
    expect(c.left).toBe(ONLINE.yields.lobak);
    expect(c.ripeDays).toBe(0);
  });

  it('tidak menandai ulang tanaman yang sudah matang', () => {
    const c = ripe();
    markRipe(c, 1000);
    markRipe(c, 5000);
    expect(c.ripeAt).toBe(1000);
  });

  it('kualitas turun setelah satu malam, lalu layu', () => {
    const plots: Record<string, Plot> = { '1,1': { watered: false, crop: ripe('lobak') } };
    markRipe(plots['1,1'].crop!, 0);
    ageRipe(plots);
    expect(plots['1,1'].crop!.left).toBe(Math.max(1, Math.floor(3 * ONLINE.ripe.qualityFactor)));
    expect(plots['1,1'].crop!.withered).toBe(false);
    ageRipe(plots);
    expect(plots['1,1'].crop!.withered).toBe(true);
  });

  it('ripenAll tidak menuakan tanaman yang baru matang malam ini', () => {
    const plots: Record<string, Plot> = { '1,1': { watered: false, crop: ripe('tomat') } };
    ripenAll(plots, 500);
    expect(plots['1,1'].crop!.ripeDays).toBe(0);
    expect(plots['1,1'].crop!.left).toBe(baseYield('tomat'));
  });

  it('masa eksklusif pemilik dihitung dari waktu matang', () => {
    const c = ripe();
    markRipe(c, 0);
    const rules = { allowSteal: true, exclusiveMin: 10 };
    expect(exclusiveLeftMs(c, rules, 4 * MIN)).toBe(6 * MIN);
    expect(exclusiveLeftMs(c, rules, 11 * MIN)).toBe(0);
  });

  it('panen pemilik mengambil semua sisa hasil; offline tetap 1', () => {
    const s = newGameState();
    s.plots['5,12'] = { watered: false, crop: ripe('lobak') };
    markRipe(s.plots['5,12'].crop!, 0);
    const r = harvest(s, 5, 12);
    expect(r.ok).toBe(true);
    expect(s.inventory.find((x) => x?.id === 'crop_lobak')?.qty).toBe(3);

    const off = newGameState();
    off.plots['5,12'] = { watered: false, crop: ripe('lobak') };
    harvest(off, 5, 12);
    expect(off.inventory.find((x) => x?.id === 'crop_lobak')?.qty).toBe(1);
  });

  it('tanaman berbuah ulang kembali tanpa data matang setelah dipanen', () => {
    const s = newGameState();
    s.plots['5,12'] = { watered: false, crop: ripe('tomat') };
    markRipe(s.plots['5,12'].crop!, 0);
    harvest(s, 5, 12);
    const c = s.plots['5,12'].crop!;
    expect(c.stage).toBe(3);
    expect(c.ripeAt).toBeUndefined();
    expect(c.left).toBeUndefined();
  });
});

describe('pencurian', () => {
  it('boleh mencuri setelah masa eksklusif lewat', () => {
    expect(canSteal(check())).toBeNull();
  });

  it('ditolak selama masa panen pemilik', () => {
    const c = check();
    c.crop!.ripeAt = c.now - 3 * MIN;
    expect(canSteal(c)).toMatch(/Masa panen pemilik: 7 menit/);
  });

  it('ditolak kalau room mematikan pencurian', () => {
    expect(canSteal(check({ rules: { allowSteal: false, exclusiveMin: 10 } }))).toMatch(/dimatikan/);
  });

  it('kebun pemain baru dilindungi 1 jam', () => {
    const c = check();
    c.ownerJoinedAt = c.now - 30 * MIN;
    expect(canSteal(c)).toMatch(/pemain baru/);
  });

  it('tidak pernah mengambil hasil terakhir', () => {
    const c = check();
    c.crop!.left = 1;
    expect(canSteal(c)).toMatch(/tinggal satu/);
  });

  it('tanaman belum matang atau layu tidak bisa diambil', () => {
    expect(canSteal(check({ crop: { id: 'lobak', stage: 2, daysInStage: 0, withered: false } }))).toMatch(/Belum ada/);
    expect(canSteal(check({ crop: { id: 'lobak', stage: 4, daysInStage: 0, withered: true } }))).toMatch(/Belum ada/);
  });

  it('jeda antar-percobaan per pemain', () => {
    const c = check();
    c.thiefLog.lastStealAt = c.now - 10_000;
    expect(canSteal(c)).toMatch(/Tunggu 20 detik/);
  });

  it('batas harian per pencuri per kebun', () => {
    const c = check();
    c.thiefLog.byOwner.pemilik = ONLINE.steal.perThiefPerGardenDaily;
    expect(canSteal(c)).toMatch(/terlalu sering/);
  });

  it('batas harian per kebun, lebih ketat dengan pagar kuat', () => {
    const c = check();
    c.ownerLog.lost = ONLINE.steal.perGardenDaily;
    expect(canSteal(c)).toMatch(/dijaga ketat/);
    const f = check({ ownerDefense: { fence: true } });
    f.ownerLog.lost = 6;
    expect(gardenCap({ fence: true })).toBe(6);
    expect(canSteal(f)).toMatch(/dijaga ketat/);
  });

  it('kavling tanpa pemilik dan kebun sendiri', () => {
    expect(canSteal(check({ ownerId: null }))).toMatch(/belum ada pemiliknya/);
    expect(canSteal(check({ ownerId: 'pencuri' }))).toBeNull();
  });

  it('catatan harian direset saat hari berganti', () => {
    const log = freshLog('1-0-1');
    log.byOwner.x = 3;
    log.lost = 5;
    log.lastStealAt = 99;
    expect(freshLog('1-0-1', log)).toBe(log);
    const next = freshLog('1-0-2', log);
    expect(next.byOwner).toEqual({});
    expect(next.lost).toBe(0);
    expect(next.lastStealAt).toBe(99);
  });

  it('tertangkap basah kalau pemilik dekat, apa pun pertahanannya', () => {
    expect(rollSteal({}, true, 0.99)).toBe('caught');
  });

  it('pertahanan menambah peluang gagal, maksimal 75%', () => {
    expect(failChance({})).toBe(0);
    expect(failChance({ scarecrow: true })).toBe(0.25);
    expect(failChance({ scarecrow: true, dog: true })).toBe(0.75);
    expect(rollSteal({ scarecrow: true }, false, 0.2)).toBe('blocked');
    expect(rollSteal({ scarecrow: true }, false, 0.3)).toBe('success');
    expect(rollSteal({}, false, 0)).toBe('success');
  });

  it('mencuri mengambil satu unit dan mencatatnya', () => {
    const c = check();
    applySteal(c.crop!, c.thiefLog, c.ownerLog, 'pemilik', c.now);
    expect(c.crop!.left).toBe(2);
    expect(c.thiefLog.byOwner.pemilik).toBe(1);
    expect(c.thiefLog.lastStealAt).toBe(c.now);
    expect(c.ownerLog.lost).toBe(1);
  });
});
