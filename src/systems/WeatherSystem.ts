// Cuaca harian. Dihitung dari benih + tanggal (deterministik), jadi client dan server selalu sepakat.
import { BALANCE, SEASONS, type TimeSlot, type Weather } from '../data';
import type { GameState } from '../core/state';

const W = BALANCE.weather as unknown as Record<string, { hujan: number; badai: number }>;

function hash(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function weatherFor(seed: number, year: number, season: number, day: number): Weather {
  if (year === 1 && season === 0 && day === 1) return 'cerah'; // hari pertama selalu cerah
  const p = W[SEASONS[season]?.id] ?? { hujan: 0.2, badai: 0.05 };
  const r = hash((seed | 0) ^ (year * 7919 + season * 131 + day * 17));
  if (r < p.badai) return 'badai';
  if (r < p.badai + p.hujan) return 'hujan';
  return 'cerah';
}

export function weatherOf(s: GameState): Weather {
  return weatherFor(s.seed ?? 0, s.year, s.season, s.day);
}

export const WEATHER_NAME: Record<Weather, string> = { cerah: 'Cerah', hujan: 'Hujan', badai: 'Badai' };

/** Bagian hari dari menit game. */
export function timeSlot(minute: number): TimeSlot {
  const h = Math.floor(minute / 60) % 24;
  if (h >= 6 && h < 11) return 'pagi';
  if (h >= 11 && h < 17) return 'siang';
  if (h >= 17 && h < 20) return 'sore';
  return 'malam';
}

/** Hujan/badai menyiram semua petak yang sudah dicangkul (dipanggil di awal hari). */
export function rainWater(s: GameState): boolean {
  if (weatherOf(s) === 'cerah') return false;
  for (const p of Object.values(s.plots)) p.watered = true;
  return true;
}
