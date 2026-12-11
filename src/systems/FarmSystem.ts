// Siklus bertani: cangkul, tanam, siram, tumbuh, panen. Murni logika, tanpa grafis.
import { CROP_BY_ID, ITEMS, MAP } from '../data';
import { plotKey, type GameState, type Plot } from '../core/state';
import { addItem, canFit } from './InventorySystem';
import { seasonId } from './TimeSystem';
import { gainXp, track } from './ProgressSystem';
import { PROGRESS } from '../data';

export type FarmResult = { ok: true; msg?: string } | { ok: false; msg: string };

export function isField(x: number, y: number): boolean {
  return MAP.ground[y]?.[x] === 'D';
}

export function getPlot(s: GameState, x: number, y: number): Plot | undefined {
  return s.plots[plotKey(x, y)];
}

export function till(s: GameState, x: number, y: number): FarmResult {
  if (!isField(x, y)) return { ok: false, msg: 'Tanah ini tidak bisa dicangkul.' };
  const p = getPlot(s, x, y);
  if (p?.crop?.withered) {
    p.crop = null;
    return { ok: true, msg: 'Tanaman layu dibersihkan.' };
  }
  if (p) return { ok: false, msg: '' };
  s.plots[plotKey(x, y)] = { watered: false, crop: null };
  return { ok: true };
}

export function water(s: GameState, x: number, y: number): FarmResult {
  const p = getPlot(s, x, y);
  if (!p) return { ok: false, msg: 'Cangkul dulu tanahnya.' };
  if (s.water <= 0) return { ok: false, msg: 'Penyiram kosong. Isi di kolam.' };
  if (p.watered) return { ok: false, msg: '' };
  p.watered = true;
  s.water -= 1;
  return { ok: true };
}

export function plant(s: GameState, x: number, y: number, cropId: string): FarmResult {
  const p = getPlot(s, x, y);
  const def = CROP_BY_ID[cropId];
  if (!p) return { ok: false, msg: 'Cangkul dulu tanahnya.' };
  if (p.crop) return { ok: false, msg: '' };
  if (!def.seasons.includes(seasonId(s))) return { ok: false, msg: `${def.name} tidak tumbuh di musim ini.` };
  p.crop = { id: cropId, stage: 0, daysInStage: 0, withered: false };
  return { ok: true };
}

export function isRipe(s: GameState, x: number, y: number): boolean {
  const c = getPlot(s, x, y)?.crop;
  return !!c && !c.withered && c.stage >= 4;
}

/** Panen satu petak. Mengembalikan id item hasil panen kalau berhasil. */
export function harvest(s: GameState, x: number, y: number): FarmResult & { item?: string } {
  const p = getPlot(s, x, y);
  const c = p?.crop;
  if (!p || !c || c.withered || c.stage < 4) return { ok: false, msg: '' };
  const item = `crop_${c.id}`;
  // mode online: tanaman matang menyimpan sisa hasil (left); offline selalu 1
  const qty = Math.max(1, c.left ?? 1);
  if (!canFit(s, item, qty)) return { ok: false, msg: 'Tas penuh!' };
  addItem(s, item, qty);
  s.stats.harvested += qty;
  gainXp(s, 'bertani', PROGRESS.xp.harvest * qty);
  track(s, 'harvest', qty);
  const def = CROP_BY_ID[c.id];
  if (def.regrowDays > 0) {
    c.stage = 3;
    c.daysInStage = Math.max(0, def.growDays[3] - def.regrowDays);
    delete c.left;
    delete c.ripeAt;
    delete c.ripeDays;
  } else {
    p.crop = null;
  }
  return { ok: true, item, msg: `+${qty} ${ITEMS[item].name}` };
}

/** Proses malam: tanaman yang disiram tumbuh, yang salah musim layu, tanah mengering. */
export function overnight(s: GameState): string[] {
  const changed: string[] = [];
  const season = seasonId(s);
  for (const [key, p] of Object.entries(s.plots)) {
    const c = p.crop;
    if (c && !c.withered) {
      const def = CROP_BY_ID[c.id];
      if (!def || !def.seasons.includes(season)) {
        c.withered = true;
        changed.push(key);
      } else if (p.watered && c.stage < 4) {
        c.daysInStage += 1;
        if (c.daysInStage >= def.growDays[c.stage]) {
          c.stage += 1;
          c.daysInStage = 0;
          changed.push(key);
        }
      }
    }
    // tanah kosong yang tidak disiram kadang kembali jadi tanah biasa
    if (!c && !p.watered && hash(key, s.day + s.season * 100) < 0.25) delete s.plots[key];
    else p.watered = false;
  }
  return changed;
}

function hash(key: string, n: number): number {
  let h = 2166136261 ^ n;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
