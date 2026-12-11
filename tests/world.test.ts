import { describe, expect, it } from 'vitest';
import { migrateWorld, newPlayer, newWorld, doorSpawn } from '../server/src/world';
import { REGION_BY_ID } from '../src/data';

describe('migrasi dunia v2 -> v3 (rumah per kavling)', () => {
  it('menggeser kebun kavling ke posisi baru dan memindahkan pemain ke depan rumahnya', () => {
    const w = newWorld('ABCDEF', 'tes', false, 8, null) as unknown as Record<string, unknown> & ReturnType<typeof newWorld>;
    w.version = 2;
    w.plots = {
      '5,11': { watered: true, crop: null }, // ladang utama: tetap
      '3,32': { watered: false, crop: { id: 'lobak', stage: 2, daysInStage: 0, withered: false } }, // a0
      '24,57': { watered: false, crop: null }, // bukan ladang a6 (x di luar), tetap
      '4,58': { watered: true, crop: null }, // a6
    };
    const p = newPlayer('AAAA-BBBB-CCCC-DDDD', 'Andi', 0, 'a2');
    p.x = 1;
    p.y = 1;
    w.players[p.id] = p;
    const m = migrateWorld(w);
    expect(m.version).toBe(3);
    expect(m.plots['5,11']).toBeTruthy();
    expect(m.plots['3,36']?.crop?.id).toBe('lobak');
    expect(m.plots['3,32']).toBeUndefined();
    expect(m.plots['4,74']).toBeTruthy();
    expect(m.plots['24,57']).toBeTruthy();
    const d = doorSpawn('a2');
    expect([m.players[p.id].x, m.players[p.id].y]).toEqual([d.x, d.y]);
  });

  it('rumah tiap kavling bersebelahan dengan kebunnya', () => {
    for (const r of Object.values(REGION_BY_ID)) {
      const gap = r.field.y - (r.house.y + r.house.h);
      expect(gap).toBeLessThanOrEqual(4);
      expect(Math.abs(r.house.door.x - (r.field.x + 2))).toBeLessThanOrEqual(4);
    }
  });
});
