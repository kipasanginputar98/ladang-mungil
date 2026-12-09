import type Phaser from 'phaser';

/** Jendela modal (dialog, toko, tas, menu). Hanya satu yang aktif dalam satu waktu. */
export interface Modal {
  update(): void;
  destroy(): void;
}

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
  s: number;
}

export type Scene = Phaser.Scene;
