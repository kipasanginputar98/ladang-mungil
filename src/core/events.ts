// Emitter kecil tanpa Phaser, supaya sistem logika bisa dipakai juga di server (Node).
type Fn = (...args: never[]) => void;
class Emitter {
  private map = new Map<string, { fn: Fn; ctx?: unknown }[]>();
  on(ev: string, fn: Fn, ctx?: unknown): this {
    const list = this.map.get(ev) ?? [];
    list.push({ fn, ctx });
    this.map.set(ev, list);
    return this;
  }
  off(ev: string, fn: Fn, ctx?: unknown): this {
    const list = this.map.get(ev);
    if (list) this.map.set(ev, list.filter((l) => !(l.fn === fn && (ctx === undefined || l.ctx === ctx))));
    return this;
  }
  emit(ev: string, ...args: unknown[]): boolean {
    const list = this.map.get(ev);
    if (!list?.length) return false;
    for (const l of list.slice()) (l.fn as (...a: unknown[]) => void).apply(l.ctx, args);
    return true;
  }
}

/** Bus event global: sistem memberi tahu UI/scene tanpa saling bergantung langsung. */
export const bus = new Emitter();

export const EV = {
  STATE_CHANGED: 'state-changed', // hud perlu redraw
  INVENTORY_CHANGED: 'inventory-changed',
  TOAST: 'toast', // (text: string)
  OPEN_DIALOG: 'open-dialog',
  OPEN_SHOP: 'open-shop',
  OPEN_BAG: 'open-bag',
  OPEN_SLEEP: 'open-sleep',
  MODAL_CLOSED: 'modal-closed',
  SLEEP: 'sleep', // (fainted: boolean)
  NEW_DAY: 'new-day', // (summary)
  CROPS_CHANGED: 'crops-changed',
  FLOAT_TEXT: 'float-text',
  WORLD_CLICK: 'world-click', // (screenX, screenY)
  REQUEST_SLEEP: 'request-sleep', // UI -> Farm setelah konfirmasi tidur
  QUIT_TO_MENU: 'quit-to-menu',
  OPEN_PAUSE: 'open-pause',
  ANIMALS_CHANGED: 'animals-changed',
} as const;
