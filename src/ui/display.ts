// Resolusi render: canvas digambar di pixel perangkat (bukan pixel CSS) supaya pixel art
// tetap tajam di layar HP dengan devicePixelRatio 2–3. Kalau FPS turun, resolusi diturunkan otomatis.
import type Phaser from 'phaser';

export const display = {
  /** Rasio pixel perangkat yang sedang dipakai untuk render. */
  dpr: 1,
  /** Batas atas DPR (turun otomatis kalau HP kewalahan). */
  maxDpr: 3,
  fps: 60,
};

export function cssSize(): { w: number; h: number } {
  const vv = window.visualViewport;
  return { w: Math.round(vv?.width ?? window.innerWidth), h: Math.round(vv?.height ?? window.innerHeight) };
}

export function targetDpr(): number {
  return Math.max(1, Math.min(window.devicePixelRatio || 1, display.maxDpr));
}

/** Sesuaikan ukuran canvas dengan layar. Memicu event 'resize' di ScaleManager. */
export function applySize(game: Phaser.Game): void {
  const { w, h } = cssSize();
  const dpr = targetDpr();
  display.dpr = dpr;
  const gw = Math.max(1, Math.round(w * dpr));
  const gh = Math.max(1, Math.round(h * dpr));
  if (game.scale.width !== gw || game.scale.height !== gh) game.scale.resize(gw, gh);
  game.scale.setZoom(1 / dpr);
}

/**
 * Pantau FPS. Kalau rata-rata di bawah 50 selama ~4 detik, turunkan resolusi render
 * selangkah (3 → 2 → 1.5 → 1). Pixel art tetap tajam karena zoom kamera tetap bulat.
 */
export function startQualityMonitor(game: Phaser.Game, onChange: () => void): void {
  let low = 0;
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const fps = game.loop.actualFps;
    display.fps = fps;
    if (fps < 50) low++;
    else low = 0;
    if (low >= 2 && display.dpr > 1) {
      low = 0;
      const steps = [3, 2, 1.5, 1];
      display.maxDpr = steps.find((s) => s < display.dpr - 0.01) ?? 1;
      applySize(game);
      onChange();
    }
  }, 2000);
}

/** Penghitung FPS kecil (tombol F3 atau menu jeda). */
let fpsEl: HTMLDivElement | null = null;
export function toggleFps(game: Phaser.Game, on?: boolean): boolean {
  const show = on ?? !fpsEl;
  if (show && !fpsEl) {
    fpsEl = document.createElement('div');
    fpsEl.style.cssText =
      'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 4px);transform:translateX(-50%);' +
      'font:bold 12px monospace;color:#cfe8c0;background:#120c1acc;padding:2px 6px;border-radius:3px;pointer-events:none;z-index:10';
    document.body.appendChild(fpsEl);
    const tick = () => {
      if (!fpsEl) return;
      fpsEl.textContent = `${Math.round(game.loop.actualFps)} FPS · ${game.scale.width}×${game.scale.height} @${display.dpr}x`;
      window.setTimeout(tick, 500);
    };
    tick();
  } else if (!show && fpsEl) {
    fpsEl.remove();
    fpsEl = null;
  }
  return show;
}
export const fpsVisible = () => !!fpsEl;
