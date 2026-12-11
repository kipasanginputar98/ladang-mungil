// Tunggul pohon: dipotong dengan kapak untuk kayu. Per pemain, muncul lagi tiap pagi (seperti batu di gua).
import { HOUSE, MAP } from '../data';
import { axePower, toolEnergy } from './CraftSystem';
import type { GameState } from '../core/state';
import { addItem, canFit } from './InventorySystem';
import { dayKeyOf, type Rand } from './MiningSystem';
import { track } from './ProgressSystem';

export function stumpAt(x: number, y: number): number {
  return MAP.objects.stumps.findIndex((p) => p.x === x && p.y === y);
}

export function refreshWood(s: GameState): boolean {
  const day = dayKeyOf(s);
  if (s.woods && s.woods.day === day) return false;
  const nodes: Record<string, number> = {};
  MAP.objects.stumps.forEach((_, i) => (nodes[i] = HOUSE.wood.hp));
  s.woods = { day, nodes };
  return true;
}

export type ChopResult = { ok: false; msg: string } | { ok: true; hp: number; broke: boolean; drop?: number; msg: string };

export function chop(s: GameState, x: number, y: number, rand: Rand): ChopResult {
  const i = stumpAt(x, y);
  const hp = i >= 0 ? s.woods?.nodes[i] : undefined;
  if (hp === undefined) return { ok: false, msg: i >= 0 ? 'Tunggul ini sudah habis. Tumbuh lagi besok.' : '' };
  const w = HOUSE.wood;
  const cost = toolEnergy(s, 'axe', w.energy);
  if (s.energy < cost) return { ok: false, msg: 'Terlalu lelah... pulang dan tidur dulu.' };
  // kapak yang lebih baik memotong lebih banyak sekaligus
  const power = axePower(s);
  if (hp <= power) {
    const qty = w.drop[0] + Math.floor(rand() * (w.drop[1] - w.drop[0] + 1));
    if (!canFit(s, 'wood', qty)) return { ok: false, msg: 'Tas penuh!' };
    s.energy -= cost;
    addItem(s, 'wood', qty);
    delete s.woods!.nodes[i];
    track(s, 'chop', 1);
    return { ok: true, hp: 0, broke: true, drop: qty, msg: `+${qty} Kayu` };
  }
  s.energy -= cost;
  s.woods!.nodes[i] = hp - power;
  return { ok: true, hp: hp - power, broke: false, msg: '' };
}
