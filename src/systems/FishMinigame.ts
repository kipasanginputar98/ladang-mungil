// Simulasi minigame memancing (murni, tanpa Phaser): bilah tangkap naik saat ditahan, turun saat dilepas.
// Ikan bergerak sesuai kesulitan & gayanya. Progres naik saat ikan di dalam bilah, turun saat di luar.
import { FISHING } from '../data';
import type { FishInfo } from './FishingSystem';

export interface Minigame {
  info: FishInfo;
  barPos: number; // posisi bawah bilah (0..1-bar)
  barVel: number;
  fishPos: number; // 0..1
  fishTarget: number;
  fishTimer: number;
  progress: number;
  elapsed: number;
  done: 'won' | 'lost' | null;
}

export function newMinigame(info: FishInfo, rand: () => number): Minigame {
  return {
    info,
    barPos: 0,
    barVel: 0,
    fishPos: 0.3 + rand() * 0.4,
    fishTarget: 0.5,
    fishTimer: 0,
    progress: FISHING.minigame.start,
    elapsed: 0,
    done: null,
  };
}

/** Majukan simulasi dt detik. `hold` = tombol/layar ditahan. */
export function stepMinigame(g: Minigame, dt: number, hold: boolean, rand: () => number): void {
  if (g.done) return;
  const cfg = FISHING.minigame;
  const d = g.info.diff;
  g.elapsed += dt;
  // bilah
  g.barVel += (hold ? cfg.lift : -cfg.gravity) * dt;
  g.barVel = Math.max(-1.6, Math.min(1.6, g.barVel));
  g.barPos += g.barVel * dt;
  const maxPos = 1 - g.info.bar;
  if (g.barPos < 0) {
    g.barPos = 0;
    g.barVel = Math.max(0, g.barVel) * 0.3;
  } else if (g.barPos > maxPos) {
    g.barPos = maxPos;
    g.barVel = Math.min(0, g.barVel) * 0.3;
  }
  // ikan
  g.fishTimer -= dt;
  if (g.fishTimer <= 0) {
    const jump = 0.12 + d * 0.045;
    let t = g.fishPos + (rand() * 2 - 1) * jump;
    if (g.info.move === 'tenggelam') t -= 0.1 * rand();
    if (g.info.move === 'melesat' && rand() < 0.35) t = rand();
    g.fishTarget = Math.max(0.03, Math.min(0.97, t));
    const base = g.info.move === 'lincah' ? 0.45 : g.info.move === 'tenang' ? 1.1 : 0.8;
    g.fishTimer = base * (0.6 + rand() * 0.8) * Math.max(0.35, 1.2 - d * 0.08);
  }
  const speed = 0.3 + d * 0.11 + (g.info.move === 'melesat' ? 0.3 : 0);
  const diff = g.fishTarget - g.fishPos;
  g.fishPos += Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
  // progres
  const inside = g.fishPos >= g.barPos && g.fishPos <= g.barPos + g.info.bar;
  g.progress += (inside ? cfg.fill : -cfg.drain) * dt;
  if (g.progress >= 1) {
    g.progress = 1;
    g.done = 'won';
  } else if (g.progress <= 0) {
    g.progress = 0;
    g.done = 'lost';
  }
}
