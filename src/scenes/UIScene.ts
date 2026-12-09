// Scene UI di atas dunia: HUD, hotbar, kontrol sentuh, toast, overlay malam, dan jendela modal.
import Phaser from 'phaser';
import { ctx, type ModalName } from '../core/ctx';
import { bus, EV } from '../core/events';
import { NPC } from '../data';
import { DialogRunner } from '../systems/DialogSystem';
import { daylight } from '../systems/TimeSystem';
import type { DaySummary } from '../systems/DaySystem';
import { Hud } from '../ui/Hud';
import { Hotbar } from '../ui/Hotbar';
import { TouchControls } from '../ui/TouchControls';
import { DialogBox, type DialogContent } from '../ui/DialogBox';
import { ShopPanel } from '../ui/ShopPanel';
import { BagPanel } from '../ui/BagPanel';
import { PauseMenu } from '../ui/PauseMenu';
import type { Area, Modal } from '../ui/Modal';
import { isTouchDevice, safeArea, uiScale } from '../ui/layout';
import { button, text } from '../ui/widgets';

export class UIScene extends Phaser.Scene {
  private s = 2;
  private overlay!: Phaser.GameObjects.Rectangle;
  private hud?: Hud;
  private hotbar?: Hotbar;
  private touch?: TouchControls;
  private modal: Modal | null = null;
  private toastY = 0;
  private toasts: Phaser.GameObjects.Text[] = [];
  private area!: Area;
  private cleanup: (() => void)[] = [];
  private fixed: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('UI');
  }

  create(): void {
    this.input.addPointer(2);
    this.cleanup = [];
    this.overlay = this.add.rectangle(0, 0, 10, 10, 0x000000, 0).setOrigin(0).setDepth(-10);
    this.build();
    this.scale.on('resize', this.build, this);
    this.cleanup.push(() => this.scale.off('resize', this.build, this));

    const on = (ev: string, fn: (...a: never[]) => void) => {
      bus.on(ev, fn, this);
      this.cleanup.push(() => bus.off(ev, fn, this));
    };
    on(EV.STATE_CHANGED, () => this.hud?.refresh());
    on(EV.INVENTORY_CHANGED, () => {
      this.hotbar?.refresh();
      this.touch?.refresh();
    });
    on(EV.TOAST, (msg: string) => this.toast(msg));
    on(EV.OPEN_DIALOG, () => this.openNpcDialog());
    on(EV.OPEN_SHOP, () => this.open('shop', new ShopPanel(this, this.area, () => this.close())));
    on(EV.OPEN_BAG, () => this.open('bag', new BagPanel(this, this.area, () => this.close())));
    on(EV.OPEN_PAUSE, () => this.open('pause', new PauseMenu(this, this.area, () => this.close())));
    on(EV.OPEN_SLEEP, () => this.openSleep());
    on(EV.NEW_DAY, (sum: DaySummary) => this.onNewDay(sum));

    // klik mouse / tap di dunia (bukan di tombol UI)
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || ctx.modal || ctx.busy) return;
      if (p.wasTouch && this.touch?.claims(p)) return;
      if (!p.wasTouch && p.button !== 0) return;
      bus.emit(EV.WORLD_CLICK, p.x, p.y);
    });

    this.events.once('shutdown', () => {
      this.closeModalSilently();
      this.touch?.destroy();
      this.touch = undefined;
      this.cleanup.forEach((f) => f());
      this.input.removeAllListeners();
    });
  }

  // ---------- layout ----------
  private build(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const touch = isTouchDevice();
    const s = (this.s = uiScale(w, h, touch));
    const ins = safeArea();
    const m = 4 * s;
    const L = ins.left + m;
    const R = w - ins.right - m;
    const Tp = ins.top + m;
    const B = h - ins.bottom - m;

    this.closeModalSilently();
    this.fixed.forEach((o) => o.destroy());
    this.fixed = [];
    this.hud?.container.destroy(true);
    this.hotbar?.container.destroy(true);
    this.touch?.destroy();
    this.touch = undefined;

    this.overlay.setSize(w, h);
    this.area = { x: L, y: Tp, w: R - L, h: B - Tp, s };

    this.hud = new Hud(this, L, Tp, s);

    // tombol kanan atas (menu & tas) — berguna di desktop dan HP
    const bs = 16 * s;
    const menuBtn = button(this, R - bs, Tp, bs, bs, '≡', s, () => ctx.input.tap('menu'));
    this.fixed.push(menuBtn.container);
    if (!touch) {
      const bagBtn = button(this, R - bs * 2 - 2 * s, Tp, bs, bs, 'I', s, () => ctx.input.tap('bag'));
      this.fixed.push(bagBtn.container);
    }

    const hbW = Hotbar.width(s);
    const hbH = Hotbar.height(s);
    let hbX = (w - hbW) / 2;
    let hbY = B - hbH;

    if (touch) {
      const joyR = 24 * s;
      const actR = 19 * s;
      const bagR = 11 * s;
      const sideW = joyR * 2 + m * 2;
      let ctrlY: number;
      if (w - ins.left - ins.right - sideW * 2 >= hbW) {
        ctrlY = B - joyR; // landscape: kontrol di sudut, hotbar di tengah bawah
      } else {
        ctrlY = hbY - m * 2 - joyR; // portrait: kontrol di atas hotbar
      }
      hbX = Math.max(L, hbX);
      const joy = { x: L + joyR + m, y: ctrlY, r: joyR };
      const act = { x: R - actR - m, y: ctrlY + joyR - actR, r: actR };
      const bag = { x: act.x - actR - bagR - 2 * m, y: act.y - actR - bagR + 4 * s, r: bagR };
      const zone = { x: 0, y: h * 0.35, w: w * 0.5, h: h * 0.65 };
      this.touch = new TouchControls(this, s, { joy, act, bag, zone });
    }
    this.hotbar = new Hotbar(this, hbX, hbY, s);
    this.toastY = Tp + this.hud.height + 4 * s;
  }

  // ---------- modal ----------
  private open(name: Exclude<ModalName, null>, m: Modal): void {
    this.closeModalSilently();
    ctx.modal = name;
    this.modal = m;
    ctx.input.releaseAll();
    this.touch?.setVisible(false);
    ctx.audio.play('click');
  }

  private close(): void {
    this.closeModalSilently();
    bus.emit(EV.MODAL_CLOSED);
  }

  private closeModalSilently(): void {
    if (this.modal) {
      this.modal.destroy();
      this.modal = null;
    }
    if (ctx.modal) {
      ctx.modal = null;
      this.touch?.setVisible(true);
      this.hotbar?.refresh();
    }
  }

  private openNpcDialog(): void {
    const runner = new DialogRunner(NPC, ctx.state);
    const toContent = (): DialogContent | null => {
      if (!runner.node) return null;
      return {
        name: NPC.name,
        text: runner.text(),
        choices: runner.choices().map((c) => ({
          label: c.text,
          onSelect: () => {
            runner.choose(c);
            const next = toContent();
            if (next) box.show(next);
            else this.close();
          },
        })),
      };
    };
    runner.start();
    const first = toContent();
    if (!first) return;
    const box = new DialogBox(this, this.area, first, () => this.close());
    this.open('dialog', box);
  }

  private openSleep(): void {
    const box = new DialogBox(
      this,
      this.area,
      {
        text: 'Tidur sekarang dan akhiri hari ini?',
        choices: [
          {
            label: 'Tidur',
            onSelect: () => {
              this.close();
              bus.emit(EV.REQUEST_SLEEP);
            },
          },
          { label: 'Belum', onSelect: () => this.close() },
        ],
      },
      () => this.close(),
    );
    this.open('sleep', box);
  }

  private onNewDay(sum: DaySummary): void {
    this.hud?.refresh();
    this.hotbar?.refresh();
    const parts = [sum.title];
    if (sum.seasonChanged) parts.push('Musim berganti!');
    if (sum.produced > 0) parts.push(`${sum.produced} produk ternak siap diambil`);
    if (sum.hungry > 0) parts.push(`${sum.hungry} hewan kelaparan!`);
    if (sum.earned > 0) {
      parts.push(`Penjualan: +${sum.earned}G`);
      ctx.audio.play('coin');
    }
    this.time.delayedCall(900, () => this.toast(parts.join(' · '), 3200));
  }

  // ---------- toast ----------
  private toast(msg: string, ms = 2000): void {
    const s = this.s;
    const t = text(this, this.scale.width / 2, this.toastY, msg, s, {
      wrap: Math.min(this.scale.width - 24, 220 * s),
      align: 'center',
    })
      .setOrigin(0.5, 0)
      .setDepth(200);
    this.toasts.push(t);
    this.layoutToasts();
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: ms,
      duration: 400,
      onComplete: () => {
        t.destroy();
        this.toasts = this.toasts.filter((x) => x !== t);
        this.layoutToasts();
      },
    });
    while (this.toasts.length > 3) this.toasts.shift()?.destroy();
  }

  private layoutToasts(): void {
    let y = this.toastY;
    for (const t of this.toasts) {
      t.setY(y);
      y += t.height + 2 * this.s;
    }
  }

  update(): void {
    const d = daylight(ctx.state.minute + (ctx.modal || ctx.busy ? 0 : ctx.time.fraction));
    this.overlay.setFillStyle(d.color, d.alpha);
    this.hud?.update();
    if (this.modal) this.modal.update();
  }
}
