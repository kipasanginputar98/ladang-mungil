// Komponen UI kecil yang dipakai berulang.
import Phaser from 'phaser';
import { hex, P } from '../art/palette';

export const FONT = '"Courier New", ui-monospace, monospace';

export function text(
  scene: Phaser.Scene,
  x: number,
  y: number,
  str: string,
  s: number,
  opts: { size?: number; color?: string; wrap?: number; align?: string; bold?: boolean } = {},
): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, str, {
    fontFamily: FONT,
    fontSize: `${Math.round(6 * s * (opts.size ?? 1)) + 2}px`,
    fontStyle: opts.bold === false ? 'normal' : 'bold',
    color: opts.color ?? P.uiEdge,
    align: opts.align ?? 'left',
    wordWrap: opts.wrap ? { width: opts.wrap, useAdvancedWrap: true } : undefined,
    stroke: '#120c1a',
    strokeThickness: Math.max(2, s),
  });
  return t;
}

/** Panel bergaya pixel: tepi gelap, garis krem, isi ungu tua. */
export function panel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  s: number,
  alpha = 0.94,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(0x120c1a, alpha).fillRect(x, y, w, h);
  g.fillStyle(hex(P.uiEdge), 1).fillRect(x + s, y + s, w - 2 * s, h - 2 * s);
  g.fillStyle(hex(P.ui), alpha).fillRect(x + 2 * s, y + 2 * s, w - 4 * s, h - 4 * s);
  g.fillStyle(hex(P.uiLight), alpha).fillRect(x + 2 * s, y + 2 * s, w - 4 * s, s);
  return g;
}

export interface Button {
  container: Phaser.GameObjects.Container;
  setLabel(t: string): void;
  setEnabled(b: boolean): void;
  setColor(c: number): void;
}

export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  s: number,
  onClick: () => void,
  opts: { size?: number; color?: number } = {},
): Button {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  let color = opts.color ?? hex(P.uiLight);
  let enabled = true;
  const draw = (down: boolean) => {
    g.clear();
    g.fillStyle(0x120c1a, 1).fillRect(0, 0, w, h);
    g.fillStyle(enabled ? (down ? 0x2a2238 : color) : 0x3a3446, 1).fillRect(s, s, w - 2 * s, h - 2 * s);
    if (!down) g.fillStyle(0xffffff, 0.15).fillRect(s, s, w - 2 * s, s);
  };
  draw(false);
  const t = text(scene, w / 2, h / 2, label, s, { size: opts.size ?? 1 }).setOrigin(0.5);
  const zone = scene.add.zone(0, 0, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
  zone.on('pointerdown', () => enabled && draw(true));
  zone.on('pointerout', () => draw(false));
  zone.on('pointerup', () => {
    draw(false);
    if (enabled) onClick();
  });
  c.add([g, t, zone]);
  return {
    container: c,
    setLabel: (l) => t.setText(l),
    setEnabled: (b) => {
      enabled = b;
      t.setAlpha(b ? 1 : 0.5);
      draw(false);
    },
    setColor: (col) => {
      color = col;
      draw(false);
    },
  };
}
