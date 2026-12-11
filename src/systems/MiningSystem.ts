// Menambang di gua: batu urat per pemain, muncul lagi tiap pagi, beliung bisa di-upgrade.
// Murni logika. Angka acak dari luar (server online / Math.random offline).
import { ITEMS, MAP, MINING, ORE_BY_ID, type PickaxeDef } from '../data';
import { toolEnergy } from './CraftSystem';
import type { GameState } from '../core/state';
import { addItem, canFit, countItem } from './InventorySystem';
import { gainXp, track } from './ProgressSystem';
import { PROGRESS } from '../data';

export type Rand = () => number;

export const dayKeyOf = (s: { year: number; season: number; day: number }) => `${s.year}-${s.season}-${s.day}`;

export function pickaxeLevel(s: GameState): number {
  return Math.max(1, Math.min(MINING.pickaxe.length, s.pickaxe ?? 1));
}

export function pickaxeDef(s: GameState): PickaxeDef {
  return MINING.pickaxe[pickaxeLevel(s) - 1];
}

/** Indeks titik batu di petak ini, atau -1. */
export function spotAt(x: number, y: number): number {
  return MAP.objects.cave.spots.findIndex((p) => p.x === x && p.y === y);
}

function pickOre(rand: Rand): string {
  const total = MINING.ores.reduce((a, o) => a + o.weight, 0);
  let r = rand() * total;
  for (const o of MINING.ores) {
    r -= o.weight;
    if (r < 0) return o.id;
  }
  return MINING.ores[0].id;
}

/** Buat batu urat baru kalau hari sudah berganti. true = dibuat ulang. */
export function refreshMine(s: GameState, rand: Rand): boolean {
  const day = dayKeyOf(s);
  if (s.mine && s.mine.day === day) return false;
  const nodes: Record<string, { ore: string; hp: number }> = {};
  MAP.objects.cave.spots.forEach((_, i) => {
    const ore = pickOre(rand);
    nodes[i] = { ore, hp: ORE_BY_ID[ore].hp };
  });
  s.mine = { day, nodes };
  return true;
}

export type MineResult =
  | { ok: false; msg: string }
  | { ok: true; hp: number; broke: boolean; drop?: { item: string; qty: number }; msg: string };

/** Satu pukulan beliung ke titik batu. */
export function mineHit(s: GameState, x: number, y: number, rand: Rand): MineResult {
  const i = spotAt(x, y);
  const node = i >= 0 ? s.mine?.nodes[i] : undefined;
  if (!node) return { ok: false, msg: '' };
  const ore = ORE_BY_ID[node.ore];
  const lv = pickaxeLevel(s);
  if (lv < ore.level) return { ok: false, msg: `${ore.name} butuh beliung level ${ore.level}. Upgrade di kios.` };
  if (node.hp <= lv) {
    // pecah: pastikan tas muat sebelum memakai energi
    const [a, b] = ore.drop;
    const qty = a + Math.floor(rand() * (b - a + 1));
    const item = `ore_${ore.id}`;
    if (!canFit(s, item, qty)) return { ok: false, msg: 'Tas penuh!' };
    if (s.energy < toolEnergy(s, 'pickaxe', MINING.energyPerHit)) return { ok: false, msg: 'Terlalu lelah... pulang dan tidur dulu.' };
    s.energy -= toolEnergy(s, 'pickaxe', MINING.energyPerHit);
    addItem(s, item, qty);
    delete s.mine!.nodes[i];
    gainXp(s, 'menambang', PROGRESS.xp.ore);
    track(s, 'ore', qty);
    return { ok: true, hp: 0, broke: true, drop: { item, qty }, msg: `+${qty} ${ITEMS[item].name}` };
  }
  if (s.energy < toolEnergy(s, 'pickaxe', MINING.energyPerHit)) return { ok: false, msg: 'Terlalu lelah... pulang dan tidur dulu.' };
  s.energy -= toolEnergy(s, 'pickaxe', MINING.energyPerHit);
  node.hp -= lv;
  return { ok: true, hp: node.hp, broke: false, msg: '' };
}

/** Upgrade beliung berikutnya, atau null kalau sudah maksimal. */
export function nextPickaxe(s: GameState): PickaxeDef | null {
  return MINING.pickaxe[pickaxeLevel(s)] ?? null;
}

/** Upgrade beliung: bayar uang + bijih. null = berhasil, string = alasan gagal. */
export function upgradePickaxe(s: GameState): string | null {
  const next = nextPickaxe(s);
  if (!next) return 'Beliung sudah level tertinggi.';
  const price = next.price ?? 0;
  const oreItem = next.ore ? `ore_${next.ore}` : null;
  const need = next.qty ?? 0;
  if (s.gold < price) return 'Uang tidak cukup.';
  if (oreItem && countItem(s, oreItem) < need) return `Butuh ${need} ${ITEMS[oreItem].name}.`;
  s.gold -= price;
  if (oreItem) {
    let left = need;
    for (let i = 0; i < s.inventory.length && left > 0; i++) {
      const sl = s.inventory[i];
      if (!sl || sl.id !== oreItem) continue;
      const take = Math.min(left, sl.qty);
      sl.qty -= take;
      left -= take;
      if (sl.qty <= 0) s.inventory[i] = null;
    }
  }
  s.pickaxe = next.level;
  return null;
}
