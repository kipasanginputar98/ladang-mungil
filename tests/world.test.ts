import { describe, expect, it } from 'vitest';
import { migrateWorld, newPlayer, newWorld, doorSpawn } from '../server/src/world';
import { REGION_BY_ID } from '../src/data';

describe('migrasi dunia lama -> v4 (kavling sama luas)', () => {
  it('dunia v2: kebun kavling ikut pindah sampai peta v4, pemain ke depan rumahnya', () => {
    const w = newWorld('ABCDEF', 'tes', false, 8, null) as unknown as Record<string, unknown> & ReturnType<typeof newWorld>;
    w.version = 2;
    w.plots = {
      '5,11': { watered: true, crop: null }, // ladang utama: tetap
      '3,32': { watered: false, crop: { id: 'lobak', stage: 2, daysInStage: 0, withered: false } }, // a0
      '24,57': { watered: false, crop: null }, // bukan ladang kavling, tetap
      '4,58': { watered: true, crop: null }, // a6
    };
    const p = newPlayer('AAAA-BBBB-CCCC-DDDD', 'Andi', 0, 'a2');
    p.x = 1;
    p.y = 1;
    w.players[p.id] = p;
    const m = migrateWorld(w);
    expect(m.version).toBe(4);
    expect(m.plots['5,11']).toBeTruthy();
    expect(m.plots['3,36']?.crop?.id).toBe('lobak');
    expect(m.plots['3,32']).toBeUndefined();
    expect(m.plots['4,89']).toBeTruthy();
    expect(m.plots['24,57']).toBeTruthy();
    const d = doorSpawn('a2');
    expect([m.players[p.id].x, m.players[p.id].y]).toEqual([d.x, d.y]);
  });

  it('dunia v3: kebun & dekorasi halaman digeser ke kavling baru', () => {
    const w = newWorld('ABCDEF', 'tes', false, 8, null) as unknown as Record<string, unknown> & ReturnType<typeof newWorld>;
    w.version = 3;
    w.plots = { '23,48': { watered: true, crop: { id: 'tomat', stage: 1, daysInStage: 0, withered: false } } }; // a3 (v3)
    const p = newPlayer('BBBB-CCCC-DDDD-EEEE', 'Budi', 0, 'a3');
    p.house!.yard = [{ id: 'potbunga', x: 28, y: 44 }];
    p.mine = { day: 'x', nodes: {} };
    w.players[p.id] = p;
    const m = migrateWorld(w);
    const f = REGION_BY_ID.a3.field;
    expect(m.plots[`${f.x},${f.y}`]?.crop?.id).toBe('tomat');
    const y = REGION_BY_ID.a3.yard;
    expect(m.players[p.id].house!.yard[0]).toEqual({ id: 'potbunga', x: y.x + 1, y: y.y + 1 });
    expect(m.players[p.id].mine).toBeUndefined();
  });

  it('semua kebun & kandang sama luas', () => {
    for (const r of Object.values(REGION_BY_ID)) {
      expect([r.field.w, r.field.h]).toEqual([14, 10]);
      expect([r.pen.w, r.pen.h]).toEqual([12, 6]);
      expect(r.pen.barn).toBeTruthy();
    }
  });

  it('rumah tiap kavling bersebelahan dengan kebunnya', () => {
    for (const r of Object.values(REGION_BY_ID)) {
      const gap = r.field.y - (r.house.y + r.house.h);
      expect(gap).toBeLessThanOrEqual(4);
      expect(Math.abs(r.house.door.x - (r.field.x + 2))).toBeLessThanOrEqual(4);
    }
  });
});
