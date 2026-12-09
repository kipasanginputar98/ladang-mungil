// Kanvas pixel sederhana: menggambar sprite pixel art lewat kode, lalu diubah jadi tekstur Phaser.

export type Color = string | null;

function hexToRgba(hex: string): [number, number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

export class PixelCanvas {
  readonly px: Color[];
  constructor(readonly w: number, readonly h: number) {
    this.px = new Array(w * h).fill(null);
  }

  set(x: number, y: number, c: Color): this {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    this.px[y * this.w + x] = c;
    return this;
  }

  get(x: number, y: number): Color {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.px[y * this.w + x];
  }

  rect(x: number, y: number, w: number, h: number, c: Color): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }

  fill(c: Color): this {
    return this.rect(0, 0, this.w, this.h, c);
  }

  disc(cx: number, cy: number, r: number, c: Color): this {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) this.set(x, y, c);
      }
    return this;
  }

  /** Gambar sprite dari array string; tiap karakter dipetakan ke warna di palette. */
  pattern(x: number, y: number, rows: string[], palette: Record<string, Color>): this {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === ' ' || ch === '.') continue;
        const c = palette[ch];
        if (c !== undefined) this.set(x + i, y + j, c);
      }
    });
    return this;
  }

  /** Tambah garis tepi gelap di sekeliling piksel yang terisi (gaya pixel art konsisten). */
  outline(c: string, diagonal = false): this {
    const copy = this.px.slice();
    const filled = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < this.w && y < this.h && copy[y * this.w + x] !== null;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (copy[y * this.w + x] !== null) continue;
        let n = filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1);
        if (!n && diagonal)
          n = filled(x - 1, y - 1) || filled(x + 1, y - 1) || filled(x - 1, y + 1) || filled(x + 1, y + 1);
        if (n) this.px[y * this.w + x] = c;
      }
    return this;
  }

  drawTo(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
    const img = ctx.createImageData(this.w, this.h);
    for (let i = 0; i < this.px.length; i++) {
      const c = this.px[i];
      if (!c) continue;
      const [r, g, b, a] = hexToRgba(c);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = a;
    }
    ctx.putImageData(img, ox, oy);
  }
}

/** RNG deterministik supaya tekstur sama setiap kali dimuat. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lembar sprite: beberapa frame berukuran sama dijajarkan dalam satu kanvas. */
export class SheetBuilder {
  readonly frames: { name: string; x: number; y: number; w: number; h: number }[] = [];
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cursorX = 0;
  private cursorY = 0;
  private rowH = 0;

  constructor(readonly width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
  }

  add(name: string, pc: PixelCanvas): void {
    if (this.cursorX + pc.w > this.width) {
      this.cursorX = 0;
      this.cursorY += this.rowH + 1;
      this.rowH = 0;
    }
    pc.drawTo(this.ctx, this.cursorX, this.cursorY);
    this.frames.push({ name, x: this.cursorX, y: this.cursorY, w: pc.w, h: pc.h });
    this.cursorX += pc.w + 1;
    this.rowH = Math.max(this.rowH, pc.h);
  }
}
