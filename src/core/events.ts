import Phaser from 'phaser';

/** Bus event global: sistem memberi tahu UI/scene tanpa saling bergantung langsung. */
export const bus = new Phaser.Events.EventEmitter();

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
