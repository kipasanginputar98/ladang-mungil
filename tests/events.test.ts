import { describe, expect, it } from 'vitest';
import { newGameState } from '../src/core/state';
import { eventFor, todayEvent } from '../src/systems/EventSystem';
import { achCount, checkAch, claimQuest, gainXp, quests, sellMult, track, xpOf } from '../src/systems/ProgressSystem';
import { settleShipping } from '../src/systems/EconomySystem';
import { EVENTS } from '../src/data';
import { defaultSettings, migrateWorld, newWorld } from '../server/src/world';

describe('festival & event', () => {
  it('festival di hari tetap tiap musim', () => {
    for (let season = 0; season < 4; season++) expect(eventFor(1, 1, season, EVENTS.festivalDay)?.festival).toBe(true);
  });
  it('event deterministik & kira-kira sesuai peluang', () => {
    expect(JSON.stringify(eventFor(9, 2, 1, 3))).toBe(JSON.stringify(eventFor(9, 2, 1, 3)));
    let n = 0;
    for (let d = 1; d <= 400; d++) if (d % 10 !== EVENTS.festivalDay && eventFor(123, 2 + Math.floor(d / 40), (d >> 3) % 4, d % 10 || 10)) n++;
    expect(n).toBeGreaterThan(60);
    expect(n).toBeLessThan(200);
  });
  it('Festival Ikan menaikkan harga ikan dan XP memancing', () => {
    const s = newGameState();
    s.season = 1;
    s.day = EVENTS.festivalDay;
    expect(todayEvent(s)?.id).toBe('festikan');
    expect(sellMult(s, 'fish_nila')).toBeCloseTo(1.2);
    expect(sellMult(s, 'crop_jagung')).toBe(1);
    gainXp(s, 'memancing', 10);
    expect(xpOf(s, 'memancing')).toBe(20);
  });
  it('kotak kirim dibayar dengan harga hari pengiriman', () => {
    const s = newGameState();
    s.season = 2;
    s.day = EVENTS.festivalDay; // panen raya: hasil kebun +20%
    s.shipping = [{ id: 'crop_jagung', qty: 10 }];
    expect(settleShipping(s)).toBe(1440);
  });
});

describe('pencapaian', () => {
  it('terbuka sekali, hadiah sekali', () => {
    const s = newGameState();
    const g = s.gold;
    track(s, 'harvest', 49);
    expect(achCount(s)).toBe(0);
    track(s, 'harvest', 1);
    expect(s.ach?.done).toContain('panen50');
    expect(s.gold).toBe(g + 200);
    expect(checkAch(s)).toEqual([]);
    expect(s.gold).toBe(g + 200);
  });
  it('quest yang diklaim dihitung', () => {
    const s = newGameState();
    const q = quests(s).list[0];
    track(s, q.type as never, q.n);
    claimQuest(s, 0);
    expect(s.ach?.c.quests).toBe(1);
  });
  it('level skill membuka pencapaian', () => {
    const s = newGameState();
    gainXp(s, 'menambang', 1e5);
    expect(s.ach?.done).toEqual(expect.arrayContaining(['skill5', 'skill10']));
  });
});

describe('opsi room', () => {
  it('papan peringkat aktif bawaan, dunia lama dimigrasi', () => {
    expect(defaultSettings(true).leaderboard).toBe(true);
    const w = newWorld('ABC123', 'x', true, 4, null) as unknown as Record<string, unknown>;
    w.settings = { allowSteal: false, exclusiveMin: 5 };
    const m = migrateWorld(JSON.parse(JSON.stringify(w)));
    expect(m.settings.leaderboard).toBe(true);
    expect(m.settings.exclusiveMin).toBe(5);
  });
});
