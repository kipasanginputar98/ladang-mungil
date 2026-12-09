// Jam dalam game, siklus siang-malam, hari dan musim.
import { BALANCE, SEASONS, type SeasonId } from '../data';
import type { GameState } from '../core/state';

export class TimeSystem {
  private acc = 0;

  /** Majukan waktu. Mengembalikan true kalau sudah lewat jam batas (pemain pingsan). */
  update(s: GameState, dtMs: number): boolean {
    this.acc += dtMs;
    while (this.acc >= BALANCE.realMsPerGameMinute) {
      this.acc -= BALANCE.realMsPerGameMinute;
      s.minute += 1;
    }
    return s.minute >= BALANCE.dayEndMinute;
  }

  reset(): void {
    this.acc = 0;
  }
}

export function seasonId(s: GameState): SeasonId {
  return SEASONS[s.season].id;
}

export function seasonName(s: GameState): string {
  return SEASONS[s.season].name;
}

export function clockText(s: GameState): string {
  const m = Math.floor(s.minute / 10) * 10; // tampil per 10 menit, seperti jam game klasik
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Majukan ke hari berikutnya. Mengembalikan true kalau musim berganti. */
export function advanceDay(s: GameState): boolean {
  s.day += 1;
  s.minute = BALANCE.dayStartMinute;
  if (s.day > BALANCE.daysPerSeason) {
    s.day = 1;
    s.season += 1;
    if (s.season >= SEASONS.length) {
      s.season = 0;
      s.year += 1;
    }
    return true;
  }
  return false;
}

/** Warna dan kegelapan overlay malam berdasarkan jam. */
export function daylight(minute: number): { color: number; alpha: number } {
  const h = minute / 60;
  // 06-17 terang, 17-20 senja, 20+ malam
  if (h < 6.5) return { color: 0x1a1f4a, alpha: 0.35 * (1 - (h - 6) / 0.5) };
  if (h < 17) return { color: 0x000000, alpha: 0 };
  if (h < 19) return { color: 0xff7a3a, alpha: ((h - 17) / 2) * 0.22 };
  if (h < 21) {
    const t = (h - 19) / 2;
    return { color: t < 0.5 ? 0x7a3a6a : 0x1a1f4a, alpha: 0.22 + t * 0.3 };
  }
  return { color: 0x10143a, alpha: Math.min(0.62, 0.52 + (h - 21) * 0.02) };
}
