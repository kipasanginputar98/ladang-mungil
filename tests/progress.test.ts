import { describe, expect, it } from 'vitest';
import { newGameState } from '../src/core/state';
import { claimQuest, deliver, gainXp, levelOf, nearBoard, perk, quests, sellMult, skillLv, track, unitPrice } from '../src/systems/ProgressSystem';
import { sellAt } from '../src/systems/EconomySystem';
import { toolEnergy } from '../src/systems/CraftSystem';
import { isBlocked } from '../src/systems/ActionSystem';
import { PROGRESS } from '../src/data';

describe('skill', () => {
  it('level dari XP', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(PROGRESS.levels[4])).toBe(5);
    expect(levelOf(1e9)).toBe(10);
  });
  it('naik level memberi tahu level baru, perk aktif', () => {
    const s = newGameState();
    expect(gainXp(s, 'bertani', 10)).toBeNull();
    expect(gainXp(s, 'bertani', PROGRESS.levels[4])).toBe(5);
    expect(perk(s, 'bertani', 5)).toBe(true);
    expect(toolEnergy(s, 'hoe', 2)).toBe(1);
    expect(perk(s, 'bertani', 10)).toBe(false);
  });
  it('perk level 10 menaikkan harga jual kategori itu saja', () => {
    const s = newGameState();
    gainXp(s, 'bertani', 1e6);
    expect(skillLv(s, 'bertani')).toBe(10);
    expect(sellMult(s, 'crop_jagung')).toBe(1.1);
    expect(sellMult(s, 'telur')).toBe(1);
    expect(unitPrice(s, 'crop_jagung')).toBe(132);
    s.inventory[5] = { id: 'crop_jagung', qty: 2 };
    expect(sellAt(s, 5, 2)).toBe(264);
  });
});

describe('quest harian', () => {
  it('sama untuk hari & dunia yang sama, ganti saat hari berganti', () => {
    const a = newGameState();
    a.seed = 42;
    const b = newGameState();
    b.seed = 42;
    expect(JSON.stringify(quests(a))).toBe(JSON.stringify(quests(b)));
    expect(quests(a).list.length).toBe(PROGRESS.quests.perDay);
    const before = quests(a).day;
    a.day += 1;
    expect(quests(a).day).not.toBe(before);
  });
  it('hadiah hanya sekali dan hanya kalau selesai', () => {
    const s = newGameState();
    const q = quests(s).list[0];
    expect(claimQuest(s, 0)).toMatch(/Belum/);
    track(s, q.type as never, q.n + 50);
    expect(quests(s).list[0].progress).toBe(q.n);
    const g = s.gold;
    expect(claimQuest(s, 0)).toBeNull();
    expect(s.gold).toBe(g + q.reward);
    expect(claimQuest(s, 0)).toMatch(/sudah/);
    expect(claimQuest(s, 99)).toMatch(/tidak ada/);
  });
  it('permintaan warga: butuh barang cukup, dibayar sekali', () => {
    const s = newGameState();
    const r = quests(s).requests[0];
    expect(deliver(s, 0)).toMatch(/Butuh/);
    const id = r.item === 'fish_any' ? 'fish_mujair' : r.item === 'wild_any' ? 'wild_bunga' : r.item;
    s.inventory[8] = { id, qty: r.n + 1 };
    const g = s.gold;
    expect(deliver(s, 0)).toBeNull();
    expect(s.gold).toBe(g + r.reward);
    expect(s.inventory[8]?.qty).toBe(1);
    expect(deliver(s, 0)).toMatch(/sudah/);
  });
  it('papan ada di peta dan menghalangi jalan', () => {
    const b = PROGRESS.quests.board;
    expect(isBlocked(b.x, b.y)).toBe(true);
    expect(nearBoard(b.x, b.y + 1)).toBe(true);
    expect(nearBoard(b.x + 5, b.y)).toBe(false);
  });
});
