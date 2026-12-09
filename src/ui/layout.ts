// Ukuran responsif, skala UI, dan safe area (notch).
// Semua ukuran di sini dalam pixel PERANGKAT (canvas), lihat ui/display.ts.
import { display } from './display';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function safeArea(): Insets {
  const el = document.getElementById('safe-area-probe');
  if (!el) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = getComputedStyle(el);
  const v = (p: string) => parseFloat(cs.getPropertyValue(p)) || 0;
  const d = display.dpr;
  return { top: v('padding-top') * d, right: v('padding-right') * d, bottom: v('padding-bottom') * d, left: v('padding-left') * d };
}

export function isTouchDevice(): boolean {
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
}

/** Zoom kamera dunia: kelipatan bulat supaya pixel art tetap tajam. */
export function worldZoom(w: number, h: number): number {
  return Math.max(1, Math.round(Math.min(w, h) / (16 * 12)));
}

/** Skala UI (kelipatan bulat). Di HP dibuat lebih besar supaya mudah disentuh. */
export function uiScale(w: number, h: number, touch: boolean): number {
  const d = display.dpr;
  const min = Math.min(w, h) / d; // dalam pixel CSS
  let css = Math.max(2, Math.floor(min / 190));
  css = Math.min(css, touch ? 4 : 3);
  let s = Math.max(1, Math.round(css * d));
  // hotbar 9 slot harus muat di lebar layar
  while (s > 1 && 9 * 20 * s + 8 * s + 6 * d > w) s--;
  return s;
}
