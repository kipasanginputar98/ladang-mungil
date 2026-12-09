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

  /** Pecahan menit berjalan (0..1), untuk animasi yang halus di antara menit game. */
  get fraction(): number {
    return Math.min(1, this.acc / BALANCE.realMsPerGameMinute);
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

// Titik kunci warna langit (jam, warna overlay, alpha). Di antaranya diinterpolasi halus.
const SKY: [number, number, number][] = [
  [0, 0x10143a, 0.62],
  [5.5, 0x1a1f4a, 0.5],
  [6, 0x4a3a7a, 0.32],
  [7, 0xffb070, 0.06],
  [8, 0xffffff, 0],
  [16, 0xffffff, 0],
  [17.5, 0xff8a40, 0.14],
  [19, 0xc0506a, 0.26],
  [20.5, 0x2a2560, 0.46],
  [22, 0x10143a, 0.58],
  [26, 0x10143a, 0.62],
];

function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

/** Warna dan kegelapan overlay berdasarkan jam (menit boleh pecahan, hasil kontinu). */
export function daylight(minute: number): { color: number; alpha: number } {
  const h = Math.max(0, Math.min(26, minute / 60));
  for (let i = 0; i < SKY.length - 1; i++) {
    const [h0, c0, a0] = SKY[i];
    const [h1, c1, a1] = SKY[i + 1];
    if (h >= h0 && h <= h1) {
      const t = (h - h0) / (h1 - h0);
      const e = t * t * (3 - 2 * t); // smoothstep
      // warna "putih" ber-alpha 0 jangan ikut dicampur, supaya tidak ada kilatan pucat
      const c = a0 === 0 ? c1 : a1 === 0 ? c0 : lerpColor(c0, c1, e);
      return { color: c, alpha: a0 + (a1 - a0) * e };
    }
  }
  return { color: 0x10143a, alpha: 0.62 };
}
