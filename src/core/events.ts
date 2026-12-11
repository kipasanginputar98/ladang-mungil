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
  OPEN_VEHICLE: 'open-vehicle', // panel kendaraan (naik, cat, bak gerobak)
  OPEN_QUEST: 'open-quest', // (atBoard:boolean) panel quest/skill
  OPEN_LEADERBOARD: 'open-leaderboard', // papan peringkat room (online)
  OPEN_TRAVEL: 'open-travel', // ({x,y} tile pemain) panel pos perjalanan cepat
  RIDE: 'ride', // (id kendaraan | null untuk turun)
  TRAVEL_TO: 'travel-to', // (tx, ty, nama pos)
  OPEN_CHAT: 'open-chat', // (pid penerima bisikan | null)
  ANIMALS_CHANGED: 'animals-changed',
  // ---- mode online (dikirim oleh net/NetSession) ----
  NET_PLAYER_JOIN: 'net-player-join', // (RemoteInfo)
  NET_PLAYER_LEAVE: 'net-player-leave', // (sid)
  NET_SNAP: 'net-snap', // (list [sid,x,y,facing,asleep][])
  NET_FX: 'net-fx', // (sid, tx, ty, outcome) aksi pemain lain
  NET_PLOTS: 'net-plots', // (keys: string[]) petak berubah
  NET_CORRECT: 'net-correct', // (x, y) server menolak posisi
  NET_WELCOME: 'net-welcome', // keadaan penuh diterima (awal / setelah reconnect)
  NET_NEWDAY: 'net-newday', // (pos, summary)
  NET_SLEEPERS: 'net-sleepers', // (asleep, total)
  NET_CHAT: 'net-chat', // (ChatMsg) chat / bisikan
  NET_NOTE: 'net-note', // (NoteMsg) notifikasi non-chat
  NET_EMOTE: 'net-emote', // (sid, emoteId)
  NET_TRADE: 'net-trade', // keadaan tukar barang berubah
  TRADE_INVITE: 'trade-invite', // ({pid,name}) ajakan tukar barang masuk
  OPEN_MAP: 'open-map', // peta dunia
  OPEN_PET: 'open-pet', // panel hewan peliharaan
  OPEN_TRADE: 'open-trade', // panel tukar barang
  NET_STATUS: 'net-status', // ('drop' | 'ok' | 'lost', pesan?)
  NET_WILD: 'net-wild', // batu urat / tanaman liar berubah
  FISH_GAME: 'fish-game', // (Minigame | null) tampilkan/sembunyikan minigame memancing
  OPEN_FISHBOOK: 'open-fishbook',
  NET_HOUSES: 'net-houses', // tingkat rumah / dekorasi halaman berubah
  OPEN_HOUSE: 'open-house', // (region) buka panel rumah
  NET_FAIL: 'net-fail', // (outcome) server menolak aksi yang sudah diprediksi berhasil
} as const;
