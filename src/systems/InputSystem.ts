// Named actions: keyboard, mouse dan touch semuanya diterjemahkan ke aksi yang sama.
// Logika game hanya bertanya "apakah aksi X ditekan?", tidak peduli sumbernya.

export const SLOT_ACTIONS = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8', 'slot9'] as const;
export type Action =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'action'
  | 'bag'
  | 'menu'
  | 'next'
  | 'prev'
  | 'ride'
  | 'map'
  | (typeof SLOT_ACTIONS)[number];

const KEYMAP: Record<string, Action> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'action',
  Enter: 'action',
  KeyE: 'action',
  KeyJ: 'action',
  KeyI: 'bag',
  Tab: 'bag',
  KeyB: 'bag',
  Escape: 'menu',
  KeyP: 'menu',
  KeyQ: 'prev',
  KeyR: 'next',
  KeyV: 'ride',
  KeyM: 'map',
  Digit1: 'slot1',
  Digit2: 'slot2',
  Digit3: 'slot3',
  Digit4: 'slot4',
  Digit5: 'slot5',
  Digit6: 'slot6',
  Digit7: 'slot7',
  Digit8: 'slot8',
  Digit9: 'slot9',
};

export class InputSystem {
  private held = new Map<Action, Set<string>>();
  private pressed = new Set<Action>();
  /** Vektor analog dari joystick virtual (-1..1). */
  axis = { x: 0, y: 0 };
  /** true kalau perangkat terakhir yang dipakai adalah layar sentuh. */
  touchMode = false;
  private listeners: (() => void)[] = [];

  press(a: Action, source = 'kb'): void {
    let set = this.held.get(a);
    if (!set) this.held.set(a, (set = new Set()));
    if (set.size === 0) this.pressed.add(a);
    set.add(source);
  }

  release(a: Action, source = 'kb'): void {
    this.held.get(a)?.delete(source);
  }

  /** Tekan sekali (untuk tombol UI yang tidak ditahan). */
  tap(a: Action): void {
    this.pressed.add(a);
  }

  isDown(a: Action): boolean {
    return (this.held.get(a)?.size ?? 0) > 0;
  }

  justPressed(a: Action): boolean {
    return this.pressed.has(a);
  }

  /** Ambil penekanan dan hapus, supaya satu tekanan tidak dipakai dua sistem. */
  consume(a: Action): boolean {
    const had = this.pressed.has(a);
    this.pressed.delete(a);
    return had;
  }

  /**
   * Arah gerak. Keyboard: 4 arah (sumbu dominan menang).
   * Joystick: analog 360°, panjang vektor 0..1 = kecepatan (dengan deadzone).
   */
  move(): { x: number; y: number } {
    const x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    const y = (this.isDown('down') ? 1 : 0) - (this.isDown('up') ? 1 : 0);
    if (x !== 0 || y !== 0) {
      if (Math.abs(x) >= Math.abs(y)) return { x: Math.sign(x), y: 0 };
      return { x: 0, y: Math.sign(y) };
    }
    const len = Math.hypot(this.axis.x, this.axis.y);
    const dead = 0.18;
    if (len <= dead) return { x: 0, y: 0 };
    const mag = Math.min(1, (len - dead) / (1 - dead));
    return { x: (this.axis.x / len) * mag, y: (this.axis.y / len) * mag };
  }

  endFrame(): void {
    this.pressed.clear();
  }

  releaseAll(): void {
    this.held.clear();
    this.axis.x = this.axis.y = 0;
  }

  bindKeyboard(target: Window): void {
    const down = (e: KeyboardEvent) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      e.preventDefault();
      this.touchMode = false;
      if (!e.repeat) this.press(a, 'kb');
    };
    const up = (e: KeyboardEvent) => {
      const a = KEYMAP[e.code];
      if (a) this.release(a, 'kb');
    };
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1) return;
      this.tap(e.deltaY > 0 ? 'next' : 'prev');
    };
    const blur = () => this.releaseAll();
    const touch = () => (this.touchMode = true);
    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('wheel', wheel, { passive: true });
    target.addEventListener('blur', blur);
    target.addEventListener('touchstart', touch, { passive: true });
    this.listeners.push(() => {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('wheel', wheel);
      target.removeEventListener('blur', blur);
      target.removeEventListener('touchstart', touch);
    });
  }
}
