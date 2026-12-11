// Festival musiman & event harian dunia (deterministik dari benih + tanggal: client & server sepakat).
import { EVENTS, SEASONS, type WorldEventDef } from '../data';
import type { GameState } from '../core/state';

function hash(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

export function eventFor(seed: number, year: number, season: number, day: number): (WorldEventDef & { festival?: boolean }) | null {
  if (day === EVENTS.festivalDay) {
    const f = EVENTS.festivals[SEASONS[season]?.id];
    if (f) return { ...f, festival: true };
  }
  if (year === 1 && season === 0 && day <= 2) return null;
  const r = hash((seed | 0) ^ (year * 4057 + season * 211 + day * 29 + 7));
  if (r >= EVENTS.eventChance) return null;
  return EVENTS.events[Math.floor((r / EVENTS.eventChance) * EVENTS.events.length) % EVENTS.events.length];
}

export const todayEvent = (s: GameState) => eventFor(s.seed ?? 0, s.year, s.season, s.day);

export function eventSellMult(s: GameState, kind: string): number {
  return todayEvent(s)?.sell?.[kind] ?? 1;
}

export function eventXpMult(s: GameState, skill: string): number {
  const e = todayEvent(s)?.xp;
  return (e?.[skill] ?? 1) * (e?.all ?? 1);
}

/** Hari festival berikutnya dalam musim ini (untuk info). */
export function nextFestival(s: GameState): { name: string; inDays: number } | null {
  const f = EVENTS.festivals[SEASONS[s.season]?.id];
  if (!f || s.day > EVENTS.festivalDay) return null;
  return { name: f.name, inDays: EVENTS.festivalDay - s.day };
}
