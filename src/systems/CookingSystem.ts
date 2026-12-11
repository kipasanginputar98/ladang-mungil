// Memasak di dapur rumah (butuh Rumah Kayu). Bahan "_any" memakai bahan termurah yang ada di tas.
import { ITEMS, RECIPES, type RecipeDef } from '../data';
import type { GameState } from '../core/state';
import { addItem, canFit, countItem } from './InventorySystem';

const ANY: Record<string, (id: string) => boolean> = {
  fish_any: (id) => id.startsWith('fish_'),
  crop_any: (id) => id.startsWith('crop_'),
  forage_any: (id) => id.startsWith('wild_'),
};
export const ANY_NAME: Record<string, string> = { fish_any: 'ikan apa saja', crop_any: 'hasil panen apa saja', forage_any: 'tanaman liar apa saja' };

function have(s: GameState, key: string): number {
  const m = ANY[key];
  if (!m) return countItem(s, key);
  return s.inventory.reduce((a, sl) => a + (sl && m(sl.id) ? sl.qty : 0), 0);
}

export function needText(r: RecipeDef): string {
  return Object.entries(r.need)
    .map(([k, n]) => `${n} ${ANY_NAME[k] ?? ITEMS[k]?.name ?? k}`)
    .join(' + ');
}

export function canCook(s: GameState, r: RecipeDef): boolean {
  return Object.entries(r.need).every(([k, n]) => have(s, k) >= n);
}

export function cook(s: GameState, recipeId: string): string | null {
  const r = RECIPES.cooking.find((x) => x.id === recipeId);
  if (!r) return 'Resep tidak dikenal.';
  if (!canCook(s, r)) return `Butuh ${needText(r)}.`;
  const out = `food_${r.id}`;
  if (!canFit(s, out, 1)) return 'Tas penuh!';
  for (const [k, n] of Object.entries(r.need)) {
    let left = n;
    const m = ANY[k] ?? ((id: string) => id === k);
    // bahan termurah dulu supaya ikan/hasil langka tidak terpakai
    const slots = s.inventory
      .map((sl, i) => ({ sl, i }))
      .filter((x) => x.sl && m(x.sl.id))
      .sort((a, b) => (ITEMS[a.sl!.id]?.sellPrice ?? 0) - (ITEMS[b.sl!.id]?.sellPrice ?? 0));
    for (const { sl, i } of slots) {
      if (left <= 0) break;
      const take = Math.min(left, sl!.qty);
      sl!.qty -= take;
      left -= take;
      if (sl!.qty <= 0) s.inventory[i] = null;
    }
  }
  addItem(s, out, 1);
  return null;
}
