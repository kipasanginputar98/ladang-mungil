// Tanaman liar di luar ladang: muncul tiap pagi sesuai musim, maksimal beberapa per area.
// Online: satu daftar untuk seluruh room (siapa cepat dia dapat), diatur server.
import { FORAGE, ITEMS, MAP, type ForageDef } from '../data';
import { addBuff } from './CraftSystem';
import { CRAFT, RECIPES } from '../data';
import type { ForageState, GameState } from '../core/state';
import { addItem, canFit, removeAt, selectedSlot } from './InventorySystem';
import { dayKeyOf, type Rand } from './MiningSystem';
import { seasonId } from './TimeSystem';

const WALKABLE = new Set(['.', ',', '"', ':']);
const RESERVED = new Set([...MAP.objects.stumps, ...MAP.objects.posts].map((p) => `${p.x},${p.y}`));

/** Petak rumput di tiap area tanaman liar (dihitung sekali). */
const CANDIDATES: { x: number; y: number }[][] = MAP.objects.forage.map((a) => {
  const out: { x: number; y: number }[] = [];
  for (const r of a.rects)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) if (WALKABLE.has(MAP.ground[y]?.[x] ?? '') && !RESERVED.has(`${x},${y}`)) out.push({ x, y });
  return out;
});

export function forageInSeason(s: GameState): ForageDef[] {
  const season = seasonId(s);
  return FORAGE.items.filter((f) => f.seasons.includes(season));
}

/** Buat tanaman liar baru kalau hari sudah berganti. Mengembalikan state baru atau yang lama. */
export function refreshForage(s: GameState, f: ForageState | undefined, rand: Rand): ForageState {
  const day = dayKeyOf(s);
  if (f && f.day === day) return f;
  const kinds = forageInSeason(s);
  const items: Record<string, string> = {};
  if (kinds.length)
    for (const cand of CANDIDATES) {
      const pool = cand.slice();
      for (let n = 0; n < FORAGE.perArea && pool.length; n++) {
        const [p] = pool.splice(Math.floor(rand() * pool.length), 1);
        items[`${p.x},${p.y}`] = kinds[Math.floor(rand() * kinds.length)].id;
      }
    }
  return { day, items };
}

export function forageAt(s: GameState, x: number, y: number): string | null {
  return s.forage?.items[`${x},${y}`] ?? null;
}

export type ForageResult = { ok: false; msg: string } | { ok: true; item: string; msg: string };

/** Ambil tanaman liar di petak ini. */
export function pickForage(s: GameState, x: number, y: number): ForageResult {
  const id = forageAt(s, x, y);
  if (!id) return { ok: false, msg: 'Sudah diambil orang lain.' };
  const item = `wild_${id}`;
  if (!canFit(s, item, 1)) return { ok: false, msg: 'Tas penuh!' };
  addItem(s, item, 1);
  delete s.forage!.items[`${x},${y}`];
  return { ok: true, item, msg: `+1 ${ITEMS[item].name}` };
}

/** Makan tanaman liar yang dipilih (kalau memberi energi). */
export function eatSelected(s: GameState): ForageResult | null {
  const sl = selectedSlot(s);
  const def = sl ? ITEMS[sl.id] : null;
  if (!def?.eatEnergy) return null;
  const hasBuffFood = def.id.startsWith('food_') && RECIPES.cooking.some((r) => `food_${r.id}` === def.id && r.buff);
  if (s.energy >= s.maxEnergy && !hasBuffFood) return { ok: false, msg: 'Energimu masih penuh.' };
  removeAt(s, s.selected, 1);
  const before = s.energy;
  s.energy = Math.min(s.maxEnergy, s.energy + def.eatEnergy);
  // masakan tertentu memberi efek sementara
  const rec = def.id.startsWith('food_') ? RECIPES.cooking.find((r) => `food_${r.id}` === def.id) : undefined;
  if (rec?.buff) {
    addBuff(s, rec.buff.id, rec.buff.minutes);
    return { ok: true, item: def.id, msg: `+${s.energy - before} energi, ${CRAFT.buffs[rec.buff.id].name}: ${CRAFT.buffs[rec.buff.id].desc.toLowerCase()}` };
  }
  return { ok: true, item: def.id, msg: `+${s.energy - before} energi` };
}
