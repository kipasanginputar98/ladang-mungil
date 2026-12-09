// Kotak dialog bawah layar dengan efek mesin ketik dan pilihan jawaban.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { panel, text } from './widgets';

export interface DialogContent {
  name?: string;
  text: string;
  choices: ListItem[];
}

export class DialogBox implements Modal {
  private container: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Text;
  private menu?: ListMenu;
  private full = '';
  private shown = 0;
  private acc = 0;
  private content!: DialogContent;
  private blocker: Phaser.GameObjects.Rectangle;

  constructor(
    private scene: Phaser.Scene,
    private A: Area,
    content: DialogContent,
    private onClose: () => void,
  ) {
    // lapisan transparan: menahan tap ke dunia, tap = lanjut
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.15).setOrigin(0).setDepth(90);
    this.blocker.setInteractive();
    this.blocker.on('pointerup', () => this.advance());
    this.container = scene.add.container(0, 0).setDepth(100);
    this.show(content);
  }

  show(c: DialogContent): void {
    this.content = c;
    this.container.removeAll(true);
    this.menu?.destroy();
    this.menu = undefined;
    const { s } = this.A;
    const w = Math.min(this.A.w, 260 * s);
    const x = this.A.x + (this.A.w - w) / 2;
    this.boxX = x;
    this.boxW = w;
    const pad = 6 * s;
    const textW = w - pad * 2;
    // hitung tinggi teks dulu
    const measure = text(this.scene, 0, 0, c.text, s, { wrap: textW });
    const textH = measure.height;
    measure.destroy();
    const choicesH = c.choices.length * 14 * s;
    const nameH = c.name ? 12 * s : 0;
    const h = pad * 2 + nameH + textH + (c.choices.length ? 4 * s + choicesH : 10 * s);
    const y = this.A.y + this.A.h - h;
    this.container.add(panel(this.scene, x, y, w, h, s));
    if (c.name) this.container.add(text(this.scene, x + pad, y + pad, c.name, s, { color: '#f7c948' }));
    this.body = text(this.scene, x + pad, y + pad + nameH, '', s, { wrap: textW, bold: false });
    this.container.add(this.body);
    this.full = c.text;
    this.shown = 0;
    this.acc = 0;
    this.menuY = y + pad + nameH + textH + 4 * s;
    this.hint = text(this.scene, x + w - pad, y + h - pad, '▼', s, { size: 0.9 }).setOrigin(1, 1).setVisible(false);
    this.container.add(this.hint);
  }

  private menuY = 0;
  private boxX = 0;
  private boxW = 0;
  private hint!: Phaser.GameObjects.Text;

  private finishTyping(): void {
    this.shown = this.full.length;
    this.body.setText(this.full);
    if (this.content.choices.length) {
      const s = this.A.s;
      const x = this.boxX;
      const w = this.boxW;
      this.menu = new ListMenu(this.scene, x + 4 * s, this.menuY, w - 8 * s, this.content.choices, s);
      this.menu.container.setDepth(101);
    } else this.hint.setVisible(true);
  }

  private advance(): void {
    if (this.shown < this.full.length) this.finishTyping();
    else if (!this.content.choices.length) this.onClose();
  }

  update(): void {
    if (this.shown < this.full.length) {
      this.acc += this.scene.game.loop.delta;
      const per = 15;
      let n = 0;
      while (this.acc >= per && this.shown < this.full.length) {
        this.acc -= per;
        this.shown++;
        n++;
      }
      if (n) {
        this.body.setText(this.full.slice(0, this.shown));
        if (this.shown % 3 === 0) ctx.audio.play('talk');
      }
      if (this.shown >= this.full.length) this.finishTyping();
      if (ctx.input.consume('action')) this.finishTyping();
      return;
    }
    if (this.menu) this.menu.update();
    else if (ctx.input.consume('action') || ctx.input.consume('menu')) this.onClose();
  }

  destroy(): void {
    this.menu?.destroy();
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
