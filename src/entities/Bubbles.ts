// Gelembung chat & emote di atas kepala pemain. Satu gelembung per pemain (yang baru menggantikan
// yang lama), hanya digambar kalau pemainnya terlihat di layar, dan dibatasi jumlahnya.
import Phaser from 'phaser';
import { DEPTH } from '../config';
import { CHAT } from '../systems/ChatFilter';

const MAX_ACTIVE = 8;
const MAX_CHARS = 48;

interface Bubble {
  box: Phaser.GameObjects.Container;
  until: number;
  target: () => { x: number; y: number } | null;
}

export class Bubbles {
  private list = new Map<string, Bubble>();

  constructor(private scene: Phaser.Scene) {}

  say(key: string, msg: string, target: () => { x: number; y: number } | null, emote = false): void {
    this.remove(key);
    if (this.list.size >= MAX_ACTIVE) {
      const oldest = [...this.list.entries()].sort((a, b) => a[1].until - b[1].until)[0];
      if (oldest) this.remove(oldest[0]);
    }
    const sc = this.scene;
    const res = Math.max(2, sc.cameras.main.zoom * 2);
    const str = emote ? msg : msg.length > MAX_CHARS ? msg.slice(0, MAX_CHARS - 1) + '…' : msg;
    const t = sc.add
      .text(0, 0, str, {
        fontFamily: emote ? 'sans-serif' : 'monospace',
        fontSize: emote ? '11px' : '6px',
        fontStyle: 'bold',
        color: '#2a1f3d',
        align: 'center',
        wordWrap: { width: 72, useAdvancedWrap: true },
        resolution: res,
      })
      .setOrigin(0.5, 1);
    const w = Math.ceil(t.width) + 6;
    const h = Math.ceil(t.height) + 4;
    const g = sc.add.graphics();
    g.fillStyle(0x120c1a, 1).fillRect(-w / 2 - 1, -h - 1, w + 2, h + 2);
    g.fillStyle(0xfff6e0, 1).fillRect(-w / 2, -h, w, h);
    g.fillStyle(0xfff6e0, 1).fillTriangle(-2, 0, 2, 0, 0, 3);
    t.setPosition(0, -2);
    const box = sc.add.container(0, 0, [g, t]).setDepth(DEPTH.FX + 2);
    this.list.set(key, { box, until: sc.time.now + CHAT.bubbleMs, target });
    this.update();
  }

  remove(key: string): void {
    const b = this.list.get(key);
    if (!b) return;
    b.box.destroy(true);
    this.list.delete(key);
  }

  update(): void {
    if (!this.list.size) return;
    const now = this.scene.time.now;
    const view = this.scene.cameras.main.worldView;
    for (const [k, b] of this.list) {
      const p = b.target();
      if (!p || now > b.until) {
        this.remove(k);
        continue;
      }
      b.box.setPosition(Math.round(p.x), Math.round(p.y - 24));
      b.box.setVisible(view.contains(p.x, p.y - 10));
      // memudar di detik terakhir
      b.box.setAlpha(Math.min(1, (b.until - now) / 500));
    }
  }

  clear(): void {
    for (const k of [...this.list.keys()]) this.remove(k);
  }
}
