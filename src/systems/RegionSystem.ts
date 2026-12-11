// Kavling: siapa pemilik petak ladang / kandang. Dipakai offline (hanya 'main') dan oleh server online.
import { REGIONS, REGION_BY_ID, type RegionDef } from '../data';
import type { GameState } from '../core/state';

type Rect = { x: number; y: number; w: number; h: number };
const inside = (r: Rect, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

/** Kavling yang ladangnya memuat petak ini (null = bukan ladang kavling). */
export function regionAtField(x: number, y: number): RegionDef | null {
  return REGIONS.find((r) => inside(r.field, x, y)) ?? null;
}

/** Kavling yang kandangnya memuat petak ini. */
export function regionAtPen(x: number, y: number): RegionDef | null {
  return REGIONS.find((r) => inside(r.pen, x, y)) ?? null;
}

export function myRegionId(s: GameState): string {
  return s.region ?? 'main';
}

export function myRegion(s: GameState): RegionDef {
  return REGION_BY_ID[myRegionId(s)] ?? REGIONS[0];
}

export function ownerName(s: GameState, regionId: string): string | null {
  return s.owners?.[regionId] ?? null;
}

/** null = boleh dikerjakan; selain itu pesan penolakan. */
export function fieldDenied(s: GameState, x: number, y: number): string | null {
  const r = regionAtField(x, y);
  if (!r || r.id === myRegionId(s)) return null;
  const who = ownerName(s, r.id);
  return who ? `Ini kebun ${who}.` : 'Kavling ini belum ada pemiliknya.';
}

/** Semua petak ladang di kavling tertentu. */
export function regionTiles(r: RegionDef): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = r.field.y; y < r.field.y + r.field.h; y++) for (let x = r.field.x; x < r.field.x + r.field.w; x++) out.push({ x, y });
  return out;
}

/** Kavling yang rumahnya memuat petak ini. */
export function regionAtHouse(x: number, y: number): RegionDef | null {
  return REGIONS.find((r) => inside(r.house, x, y)) ?? null;
}

/** Kavling yang kotak kirimnya ada di petak ini. */
export function regionAtBin(x: number, y: number): RegionDef | null {
  return REGIONS.find((r) => r.bin.x === x && r.bin.y === y) ?? null;
}

/** Petak di depan pintu rumah kavling (tempat bangun tidur). */
export function doorTile(regionId: string): { x: number; y: number } {
  const d = (REGION_BY_ID[regionId] ?? REGIONS[0]).house.door;
  return { x: d.x, y: d.y + 1 };
}

/** Berdiri di dalam atau tepat di sekitar rumah kavling ini? */
export function nearHouse(regionId: string, x: number, y: number): boolean {
  const h = (REGION_BY_ID[regionId] ?? REGIONS[0]).house;
  return x >= h.x - 1 && x <= h.x + h.w && y >= h.y - 1 && y <= h.y + h.h + 1;
}
